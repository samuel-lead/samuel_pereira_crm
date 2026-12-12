-- Inove Gôndolas (Samuel, 12/12/26): a coluna "Contato feito (Ligou, mandou mensagem)" do quadro
-- de Vendas passa a se chamar só "Em conversa". Só troca o texto; o número (13) e os leads
-- que já estão nela continuam iguais.
update niveis
   set nome = 'Em conversa',
       definicao = 'O Elton já está em conversa com o lead',
       etiqueta_wpp = 'Em conversa'
 where org_id = '1820eb20-9fae-46fd-a986-2dfbe1b5702a'
   and ordem = 13;
