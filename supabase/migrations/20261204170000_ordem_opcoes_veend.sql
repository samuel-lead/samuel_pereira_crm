-- Ordem das opções da pergunta de investimento da Veend: Sim, Parcial, Não (Samuel, 04/12/26).
update public.iscas
set perguntas = jsonb_set(perguntas, '{0,opcoes}', '["Sim, consigo investir","Parcial, consigo investir apenas parte","Não"]'::jsonb)
where slug = 'campanha-veend';
