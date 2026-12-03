-- Samuel (03/12/26): nova redação da pergunta de investimento da campanha Veend.
update public.iscas
   set perguntas = jsonb_set(perguntas, '{0,rotulo}', to_jsonb('Não vendemos curso. Fazemos um **acompanhamento individual e personalizado** por 3 meses com o corretor. O **investimento único** é de R$ 3.000. Esse investimento está dentro da sua realidade hoje?'::text))
 where slug = 'campanha-veend' and perguntas->0->>'id' = 'investimento';
