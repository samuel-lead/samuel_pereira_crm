-- Nova redação da pergunta do formulário de campanha da Veend (Samuel, 04/12/26).
update public.iscas
set perguntas = jsonb_set(perguntas, '{0,rotulo}', to_jsonb('Não vendemos curso. Fazemos um **acompanhamento individualizado e personalizado** com corretor por 3 meses. O **investimento único** é de R$ 3.000. Esse investimento hoje está dentro da sua realidade?'::text))
where slug = 'campanha-veend';
