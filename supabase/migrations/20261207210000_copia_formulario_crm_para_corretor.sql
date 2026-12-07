-- Samuel (07/12/26): cópia do formulário "CRM para corretor(a)", mas SEM a origem
-- "Embaixadora Ketlyn": os leads entram com a origem do próprio formulário
-- ("Formulário: CRM para corretor(a) - cópia"). Link: /crm-para-corretor-copia
insert into public.iscas (
  org_id, usuario_id, nome, slug, ativo, formulario_simples, perguntas,
  mensagem_agradecimento, texto_apresentacao, texto_botao, cor_destaque,
  formulario_em_etapas, qualificacao_por_resposta, whatsapp_contato_e164,
  whatsapp_mensagem, instagram_url, frase_em_destaque, origem_personalizada
)
select
  org_id, usuario_id, 'CRM para corretor(a) - cópia', 'crm-para-corretor-copia', true, formulario_simples, perguntas,
  mensagem_agradecimento, texto_apresentacao, texto_botao, cor_destaque,
  formulario_em_etapas, qualificacao_por_resposta, whatsapp_contato_e164,
  whatsapp_mensagem, instagram_url, frase_em_destaque,
  null
from public.iscas
where slug = 'crm-para-corretor' and org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c'
  and not exists (select 1 from public.iscas where slug = 'crm-para-corretor-copia');
