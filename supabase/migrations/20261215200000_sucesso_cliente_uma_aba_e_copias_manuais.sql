-- Sucesso do Cliente (Samuel, 15/12/26): cada cliente fica em UMA aba (sucesso_etapa, 4 valores).
-- A ida pra Renovação a 1 mês do prazo final é um MOVIMENTO (uma vez só por cliente). Cópias em
-- outras abas só acontecem quando o Samuel marca à mão (sucesso_tambem_em).
-- (Esta migration desfaz o modelo de cópias automáticas da migration anterior, que ficou no ar
--  poucos minutos.)
alter table public.leads add column if not exists sucesso_tambem_em text[] not null default '{}';

update public.leads set sucesso_etapa = 'renovacao', sucesso_tambem_em = case when sucesso_embaixador then array['fidelizacao'] else '{}'::text[] end
  where sucesso_em_renovacao;
update public.leads set sucesso_etapa = 'fidelizacao' where sucesso_embaixador and not sucesso_em_renovacao;

alter table public.leads drop constraint if exists leads_sucesso_etapa_check;
alter table public.leads add constraint leads_sucesso_etapa_check
  check (sucesso_etapa is null or sucesso_etapa in ('onboarding','acompanhamento','renovacao','fidelizacao'));
alter table public.leads drop constraint if exists leads_sucesso_tambem_em_check;
alter table public.leads add constraint leads_sucesso_tambem_em_check
  check (sucesso_tambem_em <@ array['onboarding','acompanhamento','renovacao','fidelizacao']);

alter table public.leads drop column if exists sucesso_em_renovacao;
alter table public.leads drop column if exists sucesso_embaixador;

create or replace function private.sucesso_novo_cliente()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_meses integer;
  v_inicio date;
begin
  if new.org_id <> 'a26cfaff-8e96-4300-87c2-8fc527ef755c' or new.status is distinct from 'vendido' then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.status = 'vendido'
     and old.produto is not distinct from new.produto
     and old.vendido_em is not distinct from new.vendido_em then
    return new;
  end if;

  if tg_op = 'INSERT' or old.status is distinct from 'vendido' then
    new.sucesso_etapa := 'onboarding';
    new.sucesso_etapa_em := now();
    new.sucesso_tambem_em := '{}';
    new.sucesso_renovacao_auto_em := null;
  end if;

  if new.sucesso_prazo_final is null and new.produto is not null then
    select duracao_meses into v_meses from public.produtos
    where org_id = new.org_id and nome = new.produto;
    if v_meses is not null then
      v_inicio := (coalesce(new.vendido_em, now()) at time zone 'America/Sao_Paulo')::date;
      new.sucesso_prazo_final := (v_inicio + make_interval(months => v_meses))::date;
    end if;
  end if;

  return new;
end;
$$;

create or replace function private.sucesso_mover_para_renovacao()
returns integer
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_qtd integer;
begin
  update public.leads
  set sucesso_etapa = 'renovacao', sucesso_renovacao_auto_em = now(), sucesso_etapa_em = now(),
      sucesso_tambem_em = array_remove(sucesso_tambem_em, 'renovacao')
  where org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c'
    and status = 'vendido'
    and arquivado_em is null
    and coalesce(sucesso_etapa, 'onboarding') in ('onboarding', 'acompanhamento')
    and sucesso_renovacao_auto_em is null
    and sucesso_prazo_final is not null
    and sucesso_prazo_final <= ((now() at time zone 'America/Sao_Paulo')::date + interval '1 month')::date;
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;

revoke all on function private.sucesso_mover_para_renovacao() from public, anon, authenticated;
