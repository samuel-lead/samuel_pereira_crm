-- Samuel (07/12/26): no formulário "CRM para corretor(a)" some o título e a frase de
-- apresentação vira o destaque da página (grande). Coluna nova: iscas.frase_em_destaque.
alter table public.iscas add column if not exists frase_em_destaque boolean not null default false;

update public.iscas
   set frase_em_destaque = true,
       updated_at = now()
 where slug = 'crm-para-corretor' and org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c';
