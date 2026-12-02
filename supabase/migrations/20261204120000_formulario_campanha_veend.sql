-- Samuel (04/12/26): formulário de campanha no CRM do Danilo (empresa Veend).
-- Nome, telefone e uma pergunta de investimento com 3 opções. Link: /campanha-veend
-- As respostas ficam numa nota no lead (mesmo padrão do formulário "acompanhamento").
insert into public.iscas (org_id, usuario_id, nome, slug, formulario_simples, perguntas, mensagem_agradecimento)
select '1cc080fd-055d-4f8b-950c-7537cf4f0064', u.id,
       'Campanha Veend', 'campanha-veend', true,
       jsonb_build_array(jsonb_build_object(
         'id', 'investimento',
         'rotulo', 'A gente não trabalha com mentoria nem curso. A gente trabalha com acompanhamento individual e diário do corretor para que ele conquiste os resultados que ele deseja. O investimento inicial é a partir de R$ 3.000. Esse investimento hoje está dentro da sua realidade?',
         'tipo', 'opcoes',
         'opcoes', jsonb_build_array('Sim, consigo investir', 'Não', 'Parcial, consigo investir apenas parte'),
         'obrigatoria', true)),
       'Obrigado por se cadastrar! Em breve entraremos em contato com você.'
from public.usuarios u
where u.org_id = '1cc080fd-055d-4f8b-950c-7537cf4f0064' and u.nome = 'Danilo Lacerda'
  and not exists (select 1 from public.iscas where slug = 'campanha-veend');
