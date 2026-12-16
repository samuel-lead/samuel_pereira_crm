-- Sucesso do Cliente (Samuel, 15/12/26): automatismos.
-- 1) Cada produto ganha "duração em meses" (produtos.duracao_meses).
-- 2) Quando o lead vira venda (cliente), ele já entra em Sucesso do Cliente na etapa Onboarding,
--    com o prazo final = data da venda + duração do produto (se o produto tem duração).
-- 3) Todo dia de manhã, cliente a 1 mês (ou menos) do prazo final vai sozinho pra Renovação.
-- Só o CRM do Samuel (a página e o menu também conferem).

alter table public.produtos add column if not exists duracao_meses integer;
alter table public.produtos drop constraint if exists produtos_duracao_meses_check;
alter table public.produtos add constraint produtos_duracao_meses_check
  check (duracao_meses is null or (duracao_meses between 1 and 120));

-- O nome já diz a duração; os outros produtos ficam sem duração até o Samuel definir.
update public.produtos set duracao_meses = 6
where org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c' and nome = 'CRM - projeto 6 meses' and duracao_meses is null;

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

  -- Já era cliente e nada mudou no produto nem na data da venda: não mexe.
  if tg_op = 'UPDATE' and old.status = 'vendido'
     and old.produto is not distinct from new.produto
     and old.vendido_em is not distinct from new.vendido_em then
    return new;
  end if;

  -- Acabou de virar cliente: começa em Onboarding.
  if tg_op = 'INSERT' or old.status is distinct from 'vendido' then
    new.sucesso_etapa := 'onboarding';
    new.sucesso_etapa_em := now();
  end if;

  -- Prazo final automático (só se ainda não tem um preenchido).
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

drop trigger if exists trg_sucesso_novo_cliente on public.leads;
create trigger trg_sucesso_novo_cliente
  before insert or update of status, produto, vendido_em on public.leads
  for each row execute function private.sucesso_novo_cliente();

-- Clientes que já existem e cujo produto tem duração: preenche o prazo final.
update public.leads l
set sucesso_prazo_final = ((l.vendido_em at time zone 'America/Sao_Paulo')::date + make_interval(months => p.duracao_meses))::date
from public.produtos p
where l.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c'
  and p.org_id = l.org_id and p.nome = l.produto and p.duracao_meses is not null
  and l.status = 'vendido' and l.arquivado_em is null
  and l.sucesso_prazo_final is null and l.vendido_em is not null;

-- Todo dia: falta 1 mês (ou menos) pro prazo final -> vai pra Renovação. Só quem está em
-- Onboarding ou Acompanhamento (quem já está em Renovação ou Fidelização não é mexido).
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
  set sucesso_etapa = 'renovacao', sucesso_etapa_em = now()
  where org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c'
    and status = 'vendido'
    and arquivado_em is null
    and coalesce(sucesso_etapa, 'onboarding') in ('onboarding', 'acompanhamento')
    and sucesso_prazo_final is not null
    and sucesso_prazo_final <= ((now() at time zone 'America/Sao_Paulo')::date + interval '1 month')::date;
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;

revoke all on function private.sucesso_mover_para_renovacao() from public, anon, authenticated;

select cron.schedule('sucesso-cliente-renovacao', '0 11 * * *', 'select private.sucesso_mover_para_renovacao()');

-- Define a duração de um produto (Configurações > Produtos) e já preenche o prazo final dos
-- clientes desse produto que ainda não têm prazo.
create or replace function public.definir_duracao_produto(p_produto_id uuid, p_meses integer)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_org uuid;
  v_nome text;
begin
  select org_id, nome into v_org, v_nome from public.produtos where id = p_produto_id;
  if v_org is null or v_org <> private.current_org_id() or not private.eh_admin() then
    raise exception 'Sem permissão';
  end if;
  if p_meses is not null and (p_meses < 1 or p_meses > 120) then
    raise exception 'Duração inválida';
  end if;

  update public.produtos set duracao_meses = p_meses, updated_at = now() where id = p_produto_id;

  if p_meses is not null then
    update public.leads
    set sucesso_prazo_final = ((vendido_em at time zone 'America/Sao_Paulo')::date + make_interval(months => p_meses))::date
    where org_id = v_org and status = 'vendido' and arquivado_em is null
      and produto = v_nome and sucesso_prazo_final is null and vendido_em is not null;
  end if;
end;
$$;

revoke all on function public.definir_duracao_produto(uuid, integer) from public, anon;
grant execute on function public.definir_duracao_produto(uuid, integer) to authenticated;
