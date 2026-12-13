-- Samuel (13/12/26): o Farming deixa de ser um funil próprio (menu "Farming") e volta a ser
-- a coluna "Farming" dentro da Base de leads, como era antes de 16/11/26.
-- Todos os leads do funil Farming do CRM dele vão pra Base, na coluna Farming
-- (nível 9 + motivo_base 'farming'). Nada é apagado: cada lead ganha uma linha no histórico
-- com a etapa em que estava, e leads.farming_origem continua marcado.
do $$
declare
  v_org constant uuid := 'a26cfaff-8e96-4300-87c2-8fc527ef755c';
begin
  insert into public.nivel_historico (org_id, lead_id, de_ordem, para_ordem, motivo, automatico)
  select l.org_id, l.id, l.nivel_ordem, 9, 'Farming voltou para a Base de leads', true
  from public.leads l
  where l.org_id = v_org and l.funil = 'farming';

  update public.leads
     set funil = null,
         nivel_ordem = 9,
         motivo_base = 'farming',
         entrou_nivel_em = now(),
         voltar_da_base_em = null
   where org_id = v_org and funil = 'farming';

  update public.orgs set sem_farming = false where id = v_org;
end $$;
