-- Samuel (03/12/26): na SAAB (distribuição automática de leads, troca a cada 20 min)
-- nenhum aviso de WhatsApp pode levar o link do WhatsApp do cliente (wa.me) nem o
-- telefone dele. Antes, o corretor que perdia o lead na troca continuava com o link
-- na conversa e ainda conseguia falar com o cliente. Agora o aviso é só um lembrete
-- e o corretor abre o lead pelo CRM — e, depois da troca, o CRM (RLS) já não mostra
-- mais o lead pra ele.

-- Devolve o telefone só pras empresas SEM distribuição automática; nas que têm,
-- devolve null (o aviso sai sem link).
create or replace function private.telefone_no_aviso(p_org_id uuid, p_telefone text)
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select case
    when exists (select 1 from public.orgs o where o.id = p_org_id and o.distribuicao_automatica_leads)
      then null
    else p_telefone
  end
$$;

-- Aviso sem telefone: em vez do link do WhatsApp, manda abrir o lead no CRM.
create or replace function private.formatar_lembrete_lead(
  p_emoji text, p_titulo text, p_nome text, p_origem text,
  p_entrou_em timestamp with time zone, p_telefone text, p_extra text default null, p_qualificacao text default null
)
returns text
language sql
immutable
as $$
  select
    p_emoji || ' *' || upper(p_titulo) || '*' || E'\n\n' ||
    '👤 ' || p_nome || E'\n' ||
    '📍 Origem: ' || coalesce(p_origem, 'não informada') ||
    coalesce(
      E'\n' || (
        case p_qualificacao
          when 'super_qualificado' then '⭐ Super qualificado'
          when 'qualificado' then '✅ Qualificado'
          when 'desqualificado' then '❌ Desqualificado'
          else null
        end
      ),
      ''
    ) || E'\n' ||
    '🕐 Entrou: ' || to_char(p_entrou_em at time zone 'America/Sao_Paulo', 'DD/MM às HH24:MI') ||
    coalesce(E'\n' || p_extra, '') || E'\n\n' ||
    case
      when nullif(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'), '') is null
        then '👉 Abra o lead no CRM pra falar com ele.'
      else '💬 Falar no WhatsApp: https://wa.me/' || regexp_replace(p_telefone, '\D', '', 'g')
    end
$$;

-- "Lead novo" pro corretor que recebeu o lead.
create or replace function public.notificar_lead_atribuido()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_linhas int;
  v_qualificacao text;
  v_recentes int;
  v_aviso_proprio boolean;
begin
  if new.responsavel_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.responsavel_id is not distinct from new.responsavel_id then
    return new;
  end if;

  if new.responsavel_id = auth.uid() then
    return new;
  end if;

  select count(*) into v_recentes
  from push_notificacoes_enviadas
  where usuario_id = new.responsavel_id
    and tipo = 'lead_novo'
    and enviado_em > now() - interval '2 minutes';

  if v_recentes >= 5 then
    return new;
  end if;

  insert into push_notificacoes_enviadas (org_id, usuario_id, lead_id, tipo, chave)
  values (new.org_id, new.responsavel_id, new.id, 'lead_novo', '')
  on conflict do nothing;

  get diagnostics v_linhas = row_count;

  if v_linhas > 0 then
    select nivel_qualificacao into v_qualificacao
    from isca_respostas
    where lead_id = new.id
    order by created_at desc
    limit 1;

    select exists (
      select 1 from iscas
       where id = new.isca_id and coalesce(array_length(avisar_ao_chegar, 1), 0) > 0
    ) into v_aviso_proprio;

    perform private.chamar_enviar_push(
      new.responsavel_id,
      'Lead novo',
      new.nome || ' acabou de ser atribuído a você. Origem: ' || coalesce(new.origem, 'não informada'),
      '/leads/' || new.id
    );
    if not coalesce(v_aviso_proprio, false) then
      perform private.chamar_enviar_whatsapp(
        new.responsavel_id,
        private.formatar_lembrete_lead('🆕', 'Lead novo', new.nome, new.origem, new.declarado_em,
          private.telefone_no_aviso(new.org_id, new.telefone_e164), null, v_qualificacao)
      );
    end if;
  end if;

  return new;
end;
$$;

-- "Novo lead sem responsável" (vai pra todos da empresa).
create or replace function public.notificar_lead_sem_responsavel()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_usuario record;
  v_linhas int;
  v_qualificacao text;
  v_titulo text;
  v_recentes int;
begin
  if new.responsavel_id is not null or new.nivel_ordem <> 0 or new.funil is not null then
    return new;
  end if;

  -- Trava contra importação em massa: se já saíram avisos de 5 leads dessa
  -- empresa nos últimos 2 minutos, é uma importação (ou cadastro em lote) e
  -- NÃO manda aviso individual por lead. Antes, importar 3.408 leads mandou
  -- ~3.400 mensagens no WhatsApp da cliente.
  select count(distinct lead_id) into v_recentes
  from push_notificacoes_enviadas
  where org_id = new.org_id
    and tipo = 'lead_sem_responsavel'
    and enviado_em > now() - interval '2 minutes';

  if v_recentes >= 5 then
    return new;
  end if;

  select nivel_qualificacao into v_qualificacao
  from isca_respostas
  where lead_id = new.id
  order by created_at desc
  limit 1;

  v_titulo := 'Novo lead: ' || coalesce(
    case
      when new.origem like 'Isca: %' then 'Isca ' || substring(new.origem from 7)
      else new.origem
    end,
    'sem origem'
  );

  for v_usuario in
    select id from usuarios where org_id = new.org_id
  loop
    insert into push_notificacoes_enviadas (org_id, usuario_id, lead_id, tipo, chave)
    values (new.org_id, v_usuario.id, new.id, 'lead_sem_responsavel', '')
    on conflict do nothing;

    get diagnostics v_linhas = row_count;

    if v_linhas > 0 then
      perform private.chamar_enviar_push(
        v_usuario.id,
        'Novo lead sem responsável',
        new.nome || ' caiu em "Novos Leads" sem responsável. Origem: ' || coalesce(new.origem, 'não informada'),
        '/leads/' || new.id
      );
      perform private.chamar_enviar_whatsapp(
        v_usuario.id,
        private.formatar_lembrete_lead('🆕', v_titulo, new.nome, new.origem, new.declarado_em,
          private.telefone_no_aviso(new.org_id, new.telefone_e164), null, v_qualificacao)
      );
    end if;
  end loop;

  return new;
end;
$$;

-- "Lead novo" agendado (iscas com avisar_ao_chegar) + cobrança da Veend.
create or replace function private.processar_avisos_agendados(p_lead_chegada uuid default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_resp text;
  v_msg text;
begin
  if p_lead_chegada is null and not pg_try_advisory_xact_lock(hashtext('processar_avisos_agendados')) then
    return;
  end if;

  for r in
    select a.id, a.usuario_id, a.enviar_em, l.org_id as lead_org_id,
           l.nome, l.origem, l.declarado_em, l.telefone_e164, l.qualificacao_formulario, l.responsavel_id
      from public.avisos_lead_agendados a
      join public.leads l on l.id = a.lead_id
     where a.enviado_em is null and a.cancelado_em is null and a.tipo = 'chegou'
       and (
         (p_lead_chegada is not null and a.lead_id = p_lead_chegada)
         or (p_lead_chegada is null and a.enviar_em <= now())
       )
     order by a.enviar_em
       for update of a skip locked
  loop
    if p_lead_chegada is null and r.enviar_em < now() - interval '1 hour' then
      update public.avisos_lead_agendados set cancelado_em = now(), motivo = 'atrasado' where id = r.id;
      continue;
    end if;
    select initcap(split_part(trim(u.nome), ' ', 1)) into v_resp from public.usuarios u where u.id = r.responsavel_id;
    v_msg := private.formatar_lembrete_lead(
      '🆕', 'Lead novo', r.nome, r.origem, r.declarado_em,
      private.telefone_no_aviso(r.lead_org_id, r.telefone_e164),
      case when v_resp is not null then '🧑‍💼 Responsável: ' || v_resp end,
      r.qualificacao_formulario);
    update public.avisos_lead_agendados set enviado_em = now() where id = r.id;
    perform private.chamar_enviar_whatsapp(r.usuario_id, v_msg);
  end loop;

  if p_lead_chegada is not null then
    return;
  end if;

  if extract(hour from (now() at time zone 'America/Sao_Paulo')) not between 9 and 21 then
    return;
  end if;

  for r in
    select l.id as lead_id, l.org_id, l.responsavel_id, c.enviados
      from public.leads l
      join public.iscas i on i.id = l.isca_id
      cross join lateral (
        select count(*)::int as enviados, max(a.enviado_em) as ultimo
          from public.avisos_lead_agendados a where a.lead_id = l.id and a.tipo = 'cobranca'
      ) c
     where i.lembretes_responsavel
       and l.atendimento_rapido
       and l.primeiro_contato_em is null
       and l.responsavel_id is not null
       and l.arquivado_em is null and l.status = 'ativo' and l.nivel_ordem = 0
       and l.created_at >= coalesce(i.lembretes_desde, 'infinity'::timestamptz)
       and c.enviados < 15
       and now() >= coalesce(c.ultimo, l.created_at) + interval '1 minute 50 seconds'
       and not exists (
         select 1 from public.interacoes it
          where it.lead_id = l.id and it.excluido_em is null
            and it.ocorreu_em >= l.created_at
            and it.conteudo not like 'Respostas do formulário%')
  loop
    v_msg := private.montar_cobranca_lead(r.lead_id, r.enviados + 1);
    insert into public.avisos_lead_agendados (org_id, usuario_id, lead_id, tipo, enviar_em, enviado_em)
    values (r.org_id, r.responsavel_id, r.lead_id, 'cobranca', now(), now());
    perform private.chamar_enviar_whatsapp(r.responsavel_id, v_msg);
  end loop;
end;
$$;

-- Aviso de 10 min e troca de 20 min (SAAB): aviso sem link, só o lembrete.
create or replace function private.processar_prazos_distribuicao()
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_aviso int;
  v_troca int;
  v_proximo uuid;
  v_nome_atual text;
  v_nome_novo text;
begin
  if not pg_try_advisory_xact_lock(hashtext('processar_prazos_distribuicao')) then
    return;
  end if;

  for r in
    select d.id, d.org_id, d.usuario_id, d.lead_id, d.atribuido_em, d.avisou_em,
           l.nome as lead_nome, l.telefone_e164, l.nivel_ordem, l.status, l.arquivado_em,
           l.responsavel_id as resp_atual,
           o.distribuicao_aviso_min, o.distribuicao_troca_min, o.distribuicao_pausa_de, o.distribuicao_pausa_ate
    from public.lead_distribuicoes d
    join public.leads l on l.id = d.lead_id
    join public.orgs o on o.id = d.org_id
    where d.encerrado_em is null
    order by d.atribuido_em
  loop
    v_aviso := r.distribuicao_aviso_min;
    v_troca := r.distribuicao_troca_min;

    -- Madrugada: lead que chegou na pausa (ou prazo que estava correndo quando ela começou) não tem aviso nem troca.
    if private.hora_em_pausa(now(), r.distribuicao_pausa_de, r.distribuicao_pausa_ate)
       or private.hora_em_pausa(r.atribuido_em, r.distribuicao_pausa_de, r.distribuicao_pausa_ate) then
      update public.lead_distribuicoes set encerrado_em = now(), motivo = 'noturno' where id = r.id;
      continue;
    end if;

    if v_aviso is null and v_troca is null then
      update public.lead_distribuicoes set encerrado_em = now(), motivo = 'sem_prazo' where id = r.id;
      continue;
    end if;

    if r.arquivado_em is not null or r.status is distinct from 'ativo' or r.resp_atual is distinct from r.usuario_id then
      update public.lead_distribuicoes set encerrado_em = now(), motivo = 'mudou' where id = r.id;
      continue;
    end if;

    if r.nivel_ordem <> 0
       or exists (
         select 1 from public.interacoes i
         where i.lead_id = r.lead_id
           and i.usuario_id = r.usuario_id
           and i.excluido_em is null
           and i.ocorreu_em >= r.atribuido_em
       ) then
      update public.lead_distribuicoes set encerrado_em = now(), motivo = 'atendido' where id = r.id;
      continue;
    end if;

    select initcap(split_part(trim(u.nome), ' ', 1)) into v_nome_atual from public.usuarios u where u.id = r.usuario_id;

    if v_troca is not null and now() >= r.atribuido_em + make_interval(mins => v_troca) then
      perform pg_advisory_xact_lock(hashtext('distribuir_lead:' || r.org_id::text));

      select u.id, initcap(split_part(trim(u.nome), ' ', 1)) into v_proximo, v_nome_novo
      from public.usuarios u
      where u.org_id = r.org_id
        and u.papel <> 'admin'
        and coalesce(u.super_admin, false) = false
        and not exists (select 1 from public.equipes eq where eq.gerente_id = u.id and eq.arquivado_em is null)
        and u.id not in (select dd.usuario_id from public.lead_distribuicoes dd where dd.lead_id = r.lead_id)
      order by u.ultimo_lead_distribuido_em nulls first, u.created_at, u.id
      limit 1;

      if v_proximo is null then
        update public.lead_distribuicoes set encerrado_em = now(), motivo = 'sem_proximo' where id = r.id;
        continue;
      end if;

      update public.lead_distribuicoes set encerrado_em = now(), motivo = 'reatribuido' where id = r.id;
      update public.usuarios set ultimo_lead_distribuido_em = clock_timestamp() where id = v_proximo;
      insert into public.lead_distribuicoes (org_id, usuario_id, lead_id, atribuido_em)
      values (r.org_id, v_proximo, r.lead_id, clock_timestamp());
      update public.leads set responsavel_id = v_proximo, distribuido_em = clock_timestamp() where id = r.lead_id;

      perform private.chamar_enviar_push(
        r.usuario_id,
        'Lead passado pra outro corretor',
        r.lead_nome || ' foi passado pra outro corretor (' || v_troca || ' min sem contato).',
        '/leads'
      );
      perform private.chamar_enviar_whatsapp(
        r.usuario_id,
        '🔁 *LEAD PASSADO PARA OUTRO CORRETOR*' || E'\n\n' ||
        v_nome_atual || ', você ficou ' || v_troca || ' minutos sem falar com o lead e ele foi passado pro próximo corretor.' || E'\n\n' ||
        '👤 ' || r.lead_nome
      );
      continue;
    end if;

    if v_aviso is not null and r.avisou_em is null and now() >= r.atribuido_em + make_interval(mins => v_aviso) then
      update public.lead_distribuicoes set avisou_em = now() where id = r.id;

      perform private.chamar_enviar_push(
        r.usuario_id,
        'Fale com o lead agora',
        v_nome_atual || ', você precisa falar com ' || r.lead_nome || ' agora, senão vai perder esse lead.',
        '/leads/' || r.lead_id
      );
      -- Sem link do WhatsApp do cliente: o corretor abre o lead pelo CRM.
      perform private.chamar_enviar_whatsapp(
        r.usuario_id,
        '⏰ *ATENÇÃO, ' || upper(v_nome_atual) || '!*' || E'\n\n' ||
        v_nome_atual || ', você precisa falar com o lead agora, senão você vai perder esse lead.' || E'\n\n' ||
        '👤 ' || r.lead_nome || E'\n' ||
        '🕐 Chegou há ' || v_aviso || ' minutos' || E'\n\n' ||
        '👉 Abra o lead no CRM pra falar com ele.'
      );
    end if;
  end loop;
end;
$$;
