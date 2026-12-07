-- Samuel (07/12/26): o formulário da Ketlyn leva o nome dela no final: "CRM para corretor(a) Ketlyn".
-- A origem dos leads continua "Embaixadora Ketlyn" (origem_personalizada) e o link não muda.
update public.iscas
   set nome = 'CRM para corretor(a) Ketlyn',
       updated_at = now()
 where slug = 'crm-para-corretor' and org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c';
