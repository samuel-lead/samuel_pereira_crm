-- Destaques (sublinhado) na pergunta de investimento da Veend: trechos entre ** ** (Samuel, 04/12/26).
update public.iscas
set perguntas = jsonb_set(perguntas, '{0,rotulo}', to_jsonb('Não trabalhamos com mentoria nem curso, fazemos o **acompanhamento individual e personalizado** para cada corretor por 3 meses. O **investimento único** é de R$ 3.000. Esse investimento hoje está dentro da sua realidade?'::text))
where slug = 'campanha-veend';
