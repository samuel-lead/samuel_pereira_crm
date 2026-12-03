-- Samuel (05/12/26): "acompanhamento individualizado e personalizado" vira "individual e personalizado".
update public.iscas
   set perguntas = replace(perguntas::text, 'acompanhamento individualizado e personalizado', 'acompanhamento individual e personalizado')::jsonb
 where slug = 'campanha-veend';
