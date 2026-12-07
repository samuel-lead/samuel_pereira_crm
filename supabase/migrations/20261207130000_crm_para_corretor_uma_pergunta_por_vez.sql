-- Samuel (07/12/26): formulário "CRM para corretor" responde uma pergunta por vez
-- (nome, depois WhatsApp, depois investimento), igual ao formulário da Veend.
update public.iscas
   set formulario_em_etapas = true,
       updated_at = now()
 where slug = 'crm-para-corretor' and org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c';
