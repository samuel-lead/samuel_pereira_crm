-- Samuel (04/12/26): todo lead do formulário da Veend tem como responsável a
-- Elizabeth. Quando chega:
--   * Elizabeth, Danilo e Samuel recebem "lead novo" no WhatsApp (o Samuel é de
--     outra empresa, mas o envio é por usuário, então funciona do mesmo jeito);
--   * 5 min depois, a Elizabeth recebe "ligue agora";
--   * 15 min depois, se ela não atualizou nada no lead, recebe o terceiro aviso.

alter table public.iscas
  add column if not exists responsavel_fixo_id uuid references public.usuarios(id),
  add column if not exists avisar_ao_chegar uuid[],
  add column if not exists lembretes_responsavel boolean not null default false;

create table if not exists public.avisos_lead_agendados (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  usuario_id uuid not null references public.usuarios(id),
  lead_id uuid not null references public.leads(id),
  tipo text not null check (tipo in ('chegou', 'ligar', 'sem_atualizacao')),
  enviar_em timestamptz not null,
  enviado_em timestamptz,
  cancelado_em timestamptz,
  motivo text,
  created_at timestamptz not null default now(),
  unique (lead_id, usuario_id, tipo)
);
alter table public.avisos_lead_agendados enable row level security;
create index if not exists avisos_lead_agendados_pendentes_idx
  on public.avisos_lead_agendados (enviar_em) where enviado_em is null and cancelado_em is null;

-- 1) Responsável fixo do formulário (antes do rodízio).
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
begin
  if new.responsavel_id is null and new.isca_id is not null then
    select responsavel_fixo_id into v_fixo from public.iscas where id = new.isca_id;
    if v_fixo is not null then
      new.responsavel_id := v_fixo;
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

-- 2) O aviso genérico de "lead atribuído" não manda WhatsApp pros leads desses
--    formulários (o aviso próprio, abaixo, já cobre — senão a Elizabeth recebia duas).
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
        private.formatar_lembrete_lead('🆕', 'Lead novo', new.nome, new.origem, new.declarado_em, new.telefone_e164, null, v_qualificacao)
      );
    end if;
  end if;

  return new;
end;
$$;

-- 3) Ao entrar o lead, agenda os avisos.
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
  select avisar_ao_chegar, lembretes_responsavel into v_isca from public.iscas where id = new.isca_id;
  if coalesce(array_length(v_isca.avisar_ao_chegar, 1), 0) = 0 then
    return new;
  end if;

  -- "Lead novo": sai assim que as respostas são gravadas (ver
  -- registrar_respostas_formulario); se isso não acontecer, sai em 2 minutos.
  foreach v_dest in array v_isca.avisar_ao_chegar loop
    insert into public.avisos_lead_agendados (org_id, usuario_id, lead_id, tipo, enviar_em)
    values (new.org_id, v_dest, new.id, 'chegou', now() + interval '2 minutes')
    on conflict do nothing;
  end loop;

  if v_isca.lembretes_responsavel and new.responsavel_id is not null then
    insert into public.avisos_lead_agendados (org_id, usuario_id, lead_id, tipo, enviar_em)
    values (new.org_id, new.responsavel_id, new.id, 'ligar', now() + interval '5 minutes'),
           (new.org_id, new.responsavel_id, new.id, 'sem_atualizacao', now() + interval '15 minutes')
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_agendar_avisos_lead_isca on public.leads;
create trigger trg_agendar_avisos_lead_isca
  after insert on public.leads
  for each row execute function private.agendar_avisos_lead_isca();

-- 4) Manda os avisos que venceram (a cada minuto) — ou, com p_lead_chegada, o
--    "lead novo" desse lead agora.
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
begin
  if p_lead_chegada is null and not pg_try_advisory_xact_lock(hashtext('processar_avisos_agendados')) then
    return;
  end if;

  for r in
    select a.id, a.usuario_id, a.tipo, a.enviar_em, a.created_at,
           l.id as lead_id, l.nome, l.origem, l.declarado_em, l.telefone_e164, l.nivel_ordem,
           l.qualificacao_formulario, l.responsavel_id, l.arquivado_em, l.status
      from public.avisos_lead_agendados a
      join public.leads l on l.id = a.lead_id
     where a.enviado_em is null and a.cancelado_em is null
       and (
         (p_lead_chegada is not null and a.lead_id = p_lead_chegada and a.tipo = 'chegou')
         or (p_lead_chegada is null and a.enviar_em <= now())
       )
     order by a.enviar_em
       for update of a skip locked
  loop
    -- Aviso muito atrasado (cron parado): descarta em vez de mandar fora de hora.
    if p_lead_chegada is null and r.enviar_em < now() - interval '1 hour' then
      update public.avisos_lead_agendados set cancelado_em = now(), motivo = 'atrasado' where id = r.id;
      continue;
    end if;

    select initcap(split_part(trim(u.nome), ' ', 1)) into v_nome from public.usuarios u where u.id = r.usuario_id;
    v_zap := regexp_replace(coalesce(r.telefone_e164, ''), '\D', '', 'g');

    if r.tipo = 'chegou' then
      select initcap(split_part(trim(u.nome), ' ', 1)) into v_resp from public.usuarios u where u.id = r.responsavel_id;
      v_msg := private.formatar_lembrete_lead(
        '🆕', 'Lead novo', r.nome, r.origem, r.declarado_em, r.telefone_e164,
        case when v_resp is not null then '🧑‍💼 Responsável: ' || v_resp end,
        r.qualificacao_formulario);

    elsif r.tipo = 'ligar' then
      if r.arquivado_em is not null or r.status is distinct from 'ativo' or r.responsavel_id is distinct from r.usuario_id then
        update public.avisos_lead_agendados set cancelado_em = now(), motivo = 'mudou' where id = r.id;
        continue;
      end if;
      v_msg := '📞 *LIGUE AGORA*' || E'\n\n' ||
               v_nome || ', o lead chegou há 5 minutos. Ligue pra ele imediatamente.' || E'\n\n' ||
               '👤 ' || r.nome || E'\n' ||
               '📱 ' || coalesce(r.telefone_e164, '') || E'\n\n' ||
               '💬 Falar no WhatsApp: https://wa.me/' || v_zap;

    else -- sem_atualizacao
      if r.arquivado_em is not null or r.status is distinct from 'ativo' or r.responsavel_id is distinct from r.usuario_id
         or r.nivel_ordem <> 0
         or exists (select 1 from public.interacoes i
                     where i.lead_id = r.lead_id and i.excluido_em is null
                       and i.ocorreu_em >= r.created_at
                       and i.conteudo not like 'Respostas do formulário%')
         or exists (select 1 from public.nivel_historico h
                     where h.lead_id = r.lead_id and h.ocorreu_em >= r.created_at)
         or exists (select 1 from public.reunioes re
                     where re.lead_id = r.lead_id and re.marcada_em >= r.created_at) then
        update public.avisos_lead_agendados set cancelado_em = now(), motivo = 'atualizado' where id = r.id;
        continue;
      end if;
      v_msg := '⚠️ *LEAD SEM ATUALIZAÇÃO*' || E'\n\n' ||
               v_nome || ', já faz 15 minutos que o lead chegou e você ainda não atualizou nada nele. Ligue e registre no CRM.' || E'\n\n' ||
               '👤 ' || r.nome || E'\n' ||
               '📱 ' || coalesce(r.telefone_e164, '') || E'\n\n' ||
               '💬 Falar no WhatsApp: https://wa.me/' || v_zap;
    end if;

    update public.avisos_lead_agendados set enviado_em = now() where id = r.id;
    perform private.chamar_enviar_whatsapp(r.usuario_id, v_msg);
  end loop;
end;
$$;

select cron.schedule('avisos-leads-formulario', '* * * * *', 'select private.processar_avisos_agendados()');

-- 5) As respostas gravadas → o lead já está classificado → manda o "lead novo".
do $$
declare
  v_def text;
  v_novo text;
begin
  select pg_get_functiondef('public.registrar_respostas_formulario(text,uuid,jsonb)'::regprocedure) into v_def;
  v_novo := replace(v_def,
    E'   where id = p_lead_id;\nend;',
    E'   where id = p_lead_id;\n\n  perform private.processar_avisos_agendados(p_lead_id);\nend;');
  if v_novo = v_def then
    raise exception 'não consegui ajustar registrar_respostas_formulario';
  end if;
  execute v_novo;
end $$;

-- 6) Formulário da Veend.
update public.iscas
   set responsavel_fixo_id = 'f16889e6-871f-4011-a246-d4760190c828',          -- Elizabeth Sariedine
       avisar_ao_chegar = array[
         'f16889e6-871f-4011-a246-d4760190c828',                              -- Elizabeth
         '97425a0d-4bcc-4509-9b62-c0fe421b4a1b',                              -- Danilo
         '31f5b5d4-b3f0-4de3-82c1-2473800613bc']::uuid[],                     -- Samuel
       lembretes_responsavel = true
 where slug = 'campanha-veend';
