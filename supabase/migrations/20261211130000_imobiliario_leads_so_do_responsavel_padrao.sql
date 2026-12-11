-- Samuel pediu (11/12/26): em TODO CRM imobiliário, cada corretor só vê os leads
-- em que ele é o responsável; só o admin vê os de todos. Isso é o padrão do
-- imobiliário. A regra em si já existia (orgs.leads_so_do_responsavel + as
-- policies de RLS de leads/interações/reuniões...), mas só estava ligada na SAAB.
--
-- 1) liga em todas as empresas imobiliárias que já existem
update public.orgs
   set leads_so_do_responsavel = true
 where publico = 'imobiliario'
   and leads_so_do_responsavel = false;

-- 2) toda empresa imobiliária nova (ou que passe a ser imobiliária) já nasce com
--    a trava ligada. Só no cadastro / na troca do público: depois disso o super
--    admin ainda pode abrir uma exceção desligando a coluna de uma empresa.
create or replace function private.imobiliario_trava_leads_padrao()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.publico = 'imobiliario' then
    new.leads_so_do_responsavel := true;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_imobiliario_trava_leads_padrao_ins on public.orgs;
create trigger trg_imobiliario_trava_leads_padrao_ins
  before insert on public.orgs
  for each row execute function private.imobiliario_trava_leads_padrao();

drop trigger if exists trg_imobiliario_trava_leads_padrao_upd on public.orgs;
create trigger trg_imobiliario_trava_leads_padrao_upd
  before update of publico on public.orgs
  for each row
  when (new.publico is distinct from old.publico)
  execute function private.imobiliario_trava_leads_padrao();
