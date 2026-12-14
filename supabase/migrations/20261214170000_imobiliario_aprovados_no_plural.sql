-- "Aprovado" vira "Aprovados" (plural), como as outras colunas do funil
-- (Samuel, 14/12/26).
update public.niveis n
   set nome = 'Aprovados (Clientes com documentação e crédito aprovado)',
       etiqueta_wpp = 'Aprovados'
  from public.orgs o
 where o.id = n.org_id and o.publico = 'imobiliario' and n.ordem = 16;
