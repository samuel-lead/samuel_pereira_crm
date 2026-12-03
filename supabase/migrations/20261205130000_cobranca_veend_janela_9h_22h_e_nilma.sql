-- Samuel (03/12/26): a cobrança de 2 em 2 minutos pra Elizabeth só vale entre 9h e 22h (Brasília).
-- Lead que chega das 22h às 9h não entra na cobrança, e nenhum aviso de cobrança sai de madrugada.
-- Exceção pedida por ele: a Nilma (chegou 22:05 do dia 02/12) entra, começando às 9h.

create or replace function private.distribuir_lead_novo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ativa boolean;
  v_escolhido uuid;
  v_fixo uuid;
  v_rapido boolean;
begin
  if new.responsavel_id is null and new.isca_id is not null then
    select responsavel_fixo_id, lembretes_responsavel into v_fixo, v_rapido
      from public.iscas where id = new.isca_id;
    if v_fixo is not null then
      new.responsavel_id := v_fixo;
      -- Cobrança de 2 em 2 min só vale pra lead que chega entre 9h e 22h (Brasília).
      new.atendimento_rapido := coalesce(v_rapido, false)
        and extract(hour from (now() at time zone 'America/Sao_Paulo')) between 9 and 21;
      return new;
    end if;
  end if;

  if new.responsavel_id is not null or new.isca_id is null then
    return new;
  end if;

  select o.distribuicao_automatica_leads into v_ativa from public.orgs o where o.id = new.org_id;
  if not coalesce(v_ativa, false) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('distribuir_lead:' || new.org_id::text));

  select u.id into v_escolhido
  from public.usuarios u
  where u.org_id = new.org_id
    and u.papel <> 'admin'
    and coalesce(u.super_admin, false) = false
    and not exists (select 1 from public.equipes eq where eq.gerente_id = u.id and eq.arquivado_em is null)
  order by u.ultimo_lead_distribuido_em nulls first, u.created_at, u.id
  limit 1;

  if v_escolhido is null then
    return new;
  end if;

  update public.usuarios set ultimo_lead_distribuido_em = clock_timestamp() where id = v_escolhido;
  new.responsavel_id := v_escolhido;
  new.distribuido_em := clock_timestamp();
  return new;
end;
$$;

create or replace function private.processar_avisos_agendados(p_lead_chegada uuid default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_nome text;
  v_resp text;
  v_zap text;
  v_msg text;
  v_minutos int;
  v_qualif text;
begin
  if p_lead_chegada is null and not pg_try_advisory_xact_lock(hashtext('processar_avisos_agendados')) then
    return;
  end if;

  -- "Lead novo" (chegada).
  for r in
    select a.id, a.usuario_id, a.enviar_em,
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
      '🆕', 'Lead novo', r.nome, r.origem, r.declarado_em, r.telefone_e164,
      case when v_resp is not null then '🧑‍💼 Responsável: ' || v_resp end,
      r.qualificacao_formulario);
    update public.avisos_lead_agendados set enviado_em = now() where id = r.id;
    perform private.chamar_enviar_whatsapp(r.usuario_id, v_msg);
  end loop;

  if p_lead_chegada is not null then
    return;
  end if;

  -- Cobrança só é enviada entre 9h e 22h (Brasília); de madrugada fica quieta.
  if extract(hour from (now() at time zone 'America/Sao_Paulo')) not between 9 and 21 then
    return;
  end if;

  -- Cobrança: a cada 2 minutos, até o responsável confirmar o atendimento.
  -- Para sozinha quando: ele clica no botão, registra ligação/anotação, o lead sai
  -- de "novo", é arquivado/passado pra outro — ou depois de 30 avisos (1 hora).
  for r in
    select l.id as lead_id, l.org_id, l.nome, l.telefone_e164, l.declarado_em,
           l.qualificacao_formulario, l.responsavel_id, c.enviados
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
       and c.enviados < 30
       and now() >= coalesce(c.ultimo, l.created_at) + interval '1 minute 50 seconds'
       and not exists (
         select 1 from public.interacoes it
          where it.lead_id = l.id and it.excluido_em is null
            and it.ocorreu_em >= l.created_at
            and it.conteudo not like 'Respostas do formulário%')
  loop
    select initcap(split_part(trim(u.nome), ' ', 1)) into v_nome from public.usuarios u where u.id = r.responsavel_id;
    v_zap := regexp_replace(coalesce(r.telefone_e164, ''), '\D', '', 'g');
    v_minutos := greatest(1, floor(extract(epoch from (now() - r.declarado_em)) / 60)::int);
    v_qualif := case r.qualificacao_formulario
      when 'super_qualificado' then E'\n⭐ Super qualificado'
      when 'qualificado' then E'\n✅ Qualificado'
      when 'desqualificado' then E'\n❌ Desqualificado'
      else '' end;
    v_msg := '⏰ *ATENDA ESSE LEAD AGORA*' || E'\n\n' ||
             v_nome || ', o lead chegou há ' || v_minutos || ' min e ainda ninguém falou com ele.' || E'\n\n' ||
             '👤 ' || r.nome || E'\n' ||
             '📱 ' || coalesce(r.telefone_e164, '') || v_qualif || E'\n\n' ||
             '👉 Abra o lead e clique em *"Vou falar com o lead agora"*:' || E'\n' ||
             'https://sousamuelpereira.com.br/leads/' || r.lead_id || E'\n\n' ||
             '💬 Falar no WhatsApp: https://wa.me/' || v_zap;
    insert into public.avisos_lead_agendados (org_id, usuario_id, lead_id, tipo, enviar_em, enviado_em)
    values (r.org_id, r.responsavel_id, r.lead_id, 'cobranca', now(), now());
    perform private.chamar_enviar_whatsapp(r.responsavel_id, v_msg);
  end loop;
end;
$$;

update public.leads set atendimento_rapido = true
 where id = '36a7c625-7068-40d5-a79c-6fcca87bc13f' and primeiro_contato_em is null;

update public.iscas set lembretes_desde = '2026-12-02 22:00:00-03'::timestamptz where slug = 'campanha-veend';
