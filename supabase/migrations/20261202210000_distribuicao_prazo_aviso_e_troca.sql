-- Prazo do corretor no lead distribuído (SAAB, 02/12/26):
--   lead chegou pelo rodízio -> 10 min sem o corretor falar com ele: aviso no WhatsApp;
--   20 min sem falar: o lead passa sozinho pro próximo corretor da fila.
-- "Falar com o lead" = o próprio corretor registrar uma ligação/nota no lead (ou
-- tirar o lead de "Novos Leads"). Cada corretor recebe o mesmo lead no máximo uma
-- vez: se todos já passaram por ele sem atender, o lead fica onde está.
-- Os minutos ficam em orgs.distribuicao_aviso_min / distribuicao_troca_min
-- (nulo = sem prazo). Hoje só a SAAB: 10 e 20.

alter table public.orgs
  add column if not exists distribuicao_aviso_min int,
  add column if not exists distribuicao_troca_min int;

alter table public.leads add column if not exists distribuido_em timestamptz;

create table if not exists public.lead_distribuicoes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  usuario_id uuid not null references public.usuarios(id),
  lead_id uuid not null references public.leads(id),
  atribuido_em timestamptz not null default now(),
  avisou_em timestamptz,
  encerrado_em timestamptz,
  motivo text,
  created_at timestamptz not null default now()
);
alter table public.lead_distribuicoes enable row level security;

drop policy if exists lead_distribuicoes_select_admin on public.lead_distribuicoes;
create policy lead_distribuicoes_select_admin on public.lead_distribuicoes
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.eh_admin()));

create index if not exists lead_distribuicoes_abertas_idx
  on public.lead_distribuicoes (atribuido_em) where encerrado_em is null;
create index if not exists lead_distribuicoes_lead_idx
  on public.lead_distribuicoes (lead_id);

-- 1) O rodízio marca o lead como "distribuído agora".
create or replace function private.distribuir_lead_novo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ativa boolean;
  v_escolhido uuid;
begin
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

-- 2) Depois que o lead existe, abre o prazo do corretor.
create or replace function private.abrir_prazo_distribuicao()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.distribuido_em is not null and new.responsavel_id is not null then
    insert into public.lead_distribuicoes (org_id, usuario_id, lead_id, atribuido_em)
    values (new.org_id, new.responsavel_id, new.id, new.distribuido_em);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_abrir_prazo_distribuicao on public.leads;
create trigger trg_abrir_prazo_distribuicao
  after insert on public.leads
  for each row execute function private.abrir_prazo_distribuicao();

-- 3) Roda a cada minuto: avisa aos 10 min, troca aos 20.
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
  v_zap text;
begin
  -- Nunca duas execuções ao mesmo tempo.
  if not pg_try_advisory_xact_lock(hashtext('processar_prazos_distribuicao')) then
    return;
  end if;

  for r in
    select d.id, d.org_id, d.usuario_id, d.lead_id, d.atribuido_em, d.avisou_em,
           l.nome as lead_nome, l.telefone_e164, l.nivel_ordem, l.status, l.arquivado_em,
           l.responsavel_id as resp_atual,
           o.distribuicao_aviso_min, o.distribuicao_troca_min
    from public.lead_distribuicoes d
    join public.leads l on l.id = d.lead_id
    join public.orgs o on o.id = d.org_id
    where d.encerrado_em is null
    order by d.atribuido_em
  loop
    v_aviso := r.distribuicao_aviso_min;
    v_troca := r.distribuicao_troca_min;

    -- Sem prazo configurado na empresa: não controla.
    if v_aviso is null and v_troca is null then
      update public.lead_distribuicoes set encerrado_em = now(), motivo = 'sem_prazo' where id = r.id;
      continue;
    end if;

    -- Lead saiu de cena (arquivado, vendido...) ou alguém mudou o responsável na mão.
    if r.arquivado_em is not null or r.status is distinct from 'ativo' or r.resp_atual is distinct from r.usuario_id then
      update public.lead_distribuicoes set encerrado_em = now(), motivo = 'mudou' where id = r.id;
      continue;
    end if;

    -- O corretor falou com o lead (ligação/nota dele depois que o lead chegou) ou já tirou de "Novos Leads".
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
    v_zap := regexp_replace(coalesce(r.telefone_e164, ''), '\D', '', 'g');

    -- Passou do prazo de troca: passa pro próximo corretor que ainda não teve esse lead.
    if v_troca is not null and now() >= r.atribuido_em + make_interval(mins => v_troca) then
      perform pg_advisory_xact_lock(hashtext('distribuir_lead:' || r.org_id::text));

      select u.id, initcap(split_part(trim(u.nome), ' ', 1)) into v_proximo, v_nome_novo
      from public.usuarios u
      where u.org_id = r.org_id
        and u.papel <> 'admin'
        and coalesce(u.super_admin, false) = false
        and u.id not in (select dd.usuario_id from public.lead_distribuicoes dd where dd.lead_id = r.lead_id)
      order by u.ultimo_lead_distribuido_em nulls first, u.created_at, u.id
      limit 1;

      if v_proximo is null then
        -- Todos os corretores já tiveram o lead: para por aqui.
        update public.lead_distribuicoes set encerrado_em = now(), motivo = 'sem_proximo' where id = r.id;
        continue;
      end if;

      update public.lead_distribuicoes set encerrado_em = now(), motivo = 'reatribuido' where id = r.id;
      update public.usuarios set ultimo_lead_distribuido_em = clock_timestamp() where id = v_proximo;
      insert into public.lead_distribuicoes (org_id, usuario_id, lead_id, atribuido_em)
      values (r.org_id, v_proximo, r.lead_id, clock_timestamp());
      -- O aviso "Lead novo" pro novo corretor sai sozinho (gatilho de troca de responsável).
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

    -- Passou do prazo de aviso (e ainda não avisou): lembra o corretor.
    if v_aviso is not null and r.avisou_em is null and now() >= r.atribuido_em + make_interval(mins => v_aviso) then
      update public.lead_distribuicoes set avisou_em = now() where id = r.id;

      perform private.chamar_enviar_push(
        r.usuario_id,
        'Fale com o lead agora',
        v_nome_atual || ', você precisa falar com ' || r.lead_nome || ' agora, senão vai perder esse lead.',
        '/leads/' || r.lead_id
      );
      perform private.chamar_enviar_whatsapp(
        r.usuario_id,
        '⏰ *ATENÇÃO, ' || upper(v_nome_atual) || '!*' || E'\n\n' ||
        v_nome_atual || ', você precisa falar com o lead agora, senão você vai perder esse lead.' || E'\n\n' ||
        '👤 ' || r.lead_nome || E'\n' ||
        '🕐 Chegou há ' || v_aviso || ' minutos' || E'\n\n' ||
        '💬 Falar no WhatsApp: https://wa.me/' || v_zap
      );
    end if;
  end loop;
end;
$$;

-- Liga na SAAB (10 min aviso, 20 min troca) e agenda a checagem de minuto em minuto.
update public.orgs
set distribuicao_aviso_min = 10, distribuicao_troca_min = 20
where id = 'aa433ced-4767-4b7a-8c87-b5df5228a513';

select cron.unschedule(jobid) from cron.job where jobname = 'distribuicao-prazos-leads';
select cron.schedule('distribuicao-prazos-leads', '* * * * *', 'select private.processar_prazos_distribuicao()');
