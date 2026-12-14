-- "Aprovado" (imobiliário) ganha o texto pequeno embaixo do título na coluna,
-- igual "No-show (Marcou visita e sumiu)": o painel mostra o que está entre
-- parênteses menor, embaixo do nome (Samuel, 14/12/26).
update public.niveis n
   set nome = 'Aprovado (Clientes com documentação e crédito aprovado)',
       definicao = 'Clientes com documentação e crédito aprovado; liberados pra seguir pra visita'
  from public.orgs o
 where o.id = n.org_id and o.publico = 'imobiliario' and n.ordem = 16;
