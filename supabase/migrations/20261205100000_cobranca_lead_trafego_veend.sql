-- Samuel (05/12/26): lead do formulário de tráfego da Veend tem que ser atendido o
-- mais rápido possível. A Elizabeth (responsável) recebe WhatsApp assim que o lead
-- chega e DEPOIS A CADA 2 MINUTOS, até ela clicar em "Vou falar com o lead agora"
-- no CRM (ou registrar uma ligação/anotação, ou o lead sair de "novo").
-- Isso substitui os avisos de 5 e 15 minutos que existiam antes.

alter table public.leads
  add column if not exists atendimento_rapido boolean not null default false,
  add column if not exists primeiro_contato_em timestamptz;

alter table public.iscas
  add column if not exists lembretes_desde timestamptz;

alter table public.avisos_lead_agendados drop constraint if exists avisos_lead_agendados_tipo_check;
alter table public.avisos_lead_agendados
  add constraint avisos_lead_agendados_tipo_check check (tipo in ('chegou', 'ligar', 'sem_atualizacao', 'cobranca'));
alter table public.avisos_lead_agendados drop constraint if exists avisos_lead_agendados_lead_id_usuario_id_tipo_key;
create unique index if not exists avisos_lead_agendados_unico
  on public.avisos_lead_agendados (lead_id, usuario_id, tipo) where tipo <> 'cobranca';

-- Os avisos de 5 e 15 min ainda não enviados saem de cena.
update public.avisos_lead_agendados
   set cancelado_em = now(), motivo = 'substituido'
 where tipo in ('ligar', 'sem_atualizacao') and enviado_em is null and cancelado_em is null;

-- 1) O lead já nasce marcado como "atendimento rápido" (aparece o botão no CRM).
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
      new.atendimento_rapido := coalesce(v_rapido, false);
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

-- 2) Ao entrar o lead, só agenda o "lead novo" (a cobrança de 2 em 2 min é feita pelo job).
create or replace function private.agendar_avisos_lead_isca()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_isca record;
  v_dest uuid;
begin
  if new.isca_id is null then
    return new;
  end if;
  select avisar_ao_chegar into v_isca from public.iscas where id = new.isca_id;
  if coalesce(array_length(v_isca.avisar_ao_chegar, 1), 0) = 0 then
    return new;
  end if;

  foreach v_dest in array v_isca.avisar_ao_chegar loop
    insert into public.avisos_lead_agendados (org_id, usuario_id, lead_id, tipo, enviar_em)
    values (new.org_id, v_dest, new.id, 'chegou', now() + interval '2 minutes')
    on conflict do nothing;
  end loop;
  return new;
end;
$$;

-- 3) Botão "Vou falar com o lead agora": só o responsável (ou admin da empresa).
create or replace function public.confirmar_atendimento_lead(p_lead_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_lead record;
begin
  select id, org_id, responsavel_id into v_lead from leads where id = p_lead_id;
  if v_lead.id is null then
    raise exception 'Lead não encontrado';
  end if;
  if v_lead.responsavel_id is distinct from auth.uid()
     and not (private.eh_admin() and v_lead.org_id = private.current_org_id()) then
    raise exception 'Só o responsável pelo lead pode confirmar o atendimento';
  end if;
  update leads set primeiro_contato_em = coalesce(primeiro_contato_em, now()) where id = p_lead_id;
end;
$$;
revoke all on function public.confirmar_atendimento_lead(uuid) from public;
grant execute on function public.confirmar_atendimento_lead(uuid) to authenticated;

-- 4) Job de cada minuto: "lead novo" agendado + cobrança de 2 em 2 minutos.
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

-- 5) A cobrança vale só pros leads que chegarem a partir de agora.
update public.iscas set lembretes_desde = now() where slug = 'campanha-veend';
