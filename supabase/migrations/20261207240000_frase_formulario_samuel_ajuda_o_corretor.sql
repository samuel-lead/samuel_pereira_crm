-- Samuel (07/12/26): no formulário DELE (/crm-para-corretor-copia) a frase vira
-- "...o CRM que ajuda o corretor a vender mais de 6 imóveis no mês." O da Ketlyn não muda.
update public.iscas
   set texto_apresentacao = 'Se cadastre para conhecer o CRM que **ajuda o corretor a vender mais de 6 imóveis no mês.**',
       updated_at = now()
 where slug = 'crm-para-corretor-copia' and org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c';
