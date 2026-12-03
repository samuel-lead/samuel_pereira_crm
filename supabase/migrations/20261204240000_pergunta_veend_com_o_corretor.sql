-- Samuel (04/12/26): faltava o artigo — "com corretor" vira "com o corretor".
update public.iscas
   set perguntas = replace(perguntas::text, 'personalizado** com corretor por 3 meses', 'personalizado** com o corretor por 3 meses')::jsonb
 where slug = 'campanha-veend';
