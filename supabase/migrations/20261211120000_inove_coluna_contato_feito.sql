-- Inove Gôndolas (Samuel, 11/12/26): nova coluna "Contato feito" no quadro de
-- Vendas, ao lado de "Leads para o Elton" (ligou ou mandou mensagem pro lead).
-- Número 13 no banco (livre na Inove desde que o Dia 4 saiu); a POSIÇÃO no funil
-- (logo depois do nível 3) e a ordem das colunas ficam no código, em
-- painel/lib/niveis.ts. Só a Inove ganha essa linha. Nenhum lead é movido.
-- O texto entre parênteses vira a explicação que aparece na coluna.

insert into niveis (org_id, ordem, nome, definicao, etiqueta_wpp, numerado, destacado)
values (
  '1820eb20-9fae-46fd-a986-2dfbe1b5702a',
  13,
  'Contato feito (Ligou, mandou mensagem)',
  'O Elton já entrou em contato com o lead: ligou ou mandou mensagem',
  'Contato feito',
  false,
  false
)
on conflict (org_id, ordem) do nothing;
