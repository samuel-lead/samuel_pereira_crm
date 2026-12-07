-- Samuel (07/12/26): tira o "- cópia" do nome do formulário copiado. A origem dos leads
-- desse link passa a ser "Formulário: CRM para corretor(a)". O link continua /crm-para-corretor-copia.
update public.iscas
   set nome = 'CRM para corretor(a)',
       updated_at = now()
 where slug = 'crm-para-corretor-copia' and org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c';
