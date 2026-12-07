-- Samuel (07/12/26): na frase do formulário "CRM para corretor(a)", só
-- "me ajuda a vender mais de 6 imóveis no mês." fica em negrito (trecho entre **).
update public.iscas
   set texto_apresentacao = 'Se cadastre para saber mais informações do CRM que **me ajuda a vender mais de 6 imóveis no mês.**',
       updated_at = now()
 where slug = 'crm-para-corretor' and org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c';
