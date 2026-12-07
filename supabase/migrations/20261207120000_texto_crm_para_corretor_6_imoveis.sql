-- Samuel (07/12/26): texto do formulário "CRM para corretor" passa a falar em 6 imóveis.
update public.iscas
   set texto_apresentacao = 'Se cadastre para saber mais informações do CRM que me ajuda a vender mais de 6 imóveis no mês.',
       updated_at = now()
 where slug = 'crm-para-corretor' and org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c';
