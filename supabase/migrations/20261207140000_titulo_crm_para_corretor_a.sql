-- Samuel (07/12/26): título do formulário passa a ser "CRM para corretor(a)".
update public.iscas
   set nome = 'CRM para corretor(a)',
       updated_at = now()
 where slug = 'crm-para-corretor' and org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c';
