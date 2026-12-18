-- Samuel (17/12/26): taxa de churn no Sucesso do Cliente, com filtro de período (mês, trimestre,
-- semestre, ano...). Pra calcular por período o sistema precisa saber QUANDO o cliente cancelou
-- (até agora só guardava "não renovou", sem data).
--
-- sucesso_churn_em = dia em que o cliente deixou de ser cliente. Preenchido sozinho com a data de
-- hoje (fuso de São Paulo) quando a renovação vira "não renovou", se a tela não mandar uma data;
-- limpo quando a renovação deixa de ser "não renovou". Os 2 clientes que já estavam como
-- "não renovou" ficam SEM data de propósito (a data real é do Samuel informar) e aparecem num
-- aviso no painel até ele preencher.
alter table public.leads
  add column if not exists sucesso_churn_em date;

create or replace function public.sucesso_churn_data()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if new.sucesso_renovacao = 'nao_renovou' then
    if new.sucesso_churn_em is null and old.sucesso_renovacao is distinct from 'nao_renovou' then
      new.sucesso_churn_em := (now() at time zone 'America/Sao_Paulo')::date;
    end if;
  else
    new.sucesso_churn_em := null;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_sucesso_churn_data on public.leads;
create trigger trg_sucesso_churn_data
  before update of sucesso_renovacao, sucesso_churn_em on public.leads
  for each row
  when (new.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c'::uuid)
  execute function public.sucesso_churn_data();
