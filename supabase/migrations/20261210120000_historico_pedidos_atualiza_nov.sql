-- Samuel (10/12/26): atualiza o histórico de vendas da Inove Gôndolas com a planilha
-- "PLANILHA PEDIDOS COMERCIAL FECHADOS NOVO (1).xlsx" (aba PEDIDOS 2026):
--  * novembro inteiro (95 pedidos, R$ 2.484.451,48) entra pela primeira vez;
--  * outubro estava incompleto (parava em 20/10): entram os pedidos que faltavam e
--    6 pedidos que mudaram de valor na planilha são corrigidos;
--  * 1 pedido de junho tem o valor corrigido e 5 pedidos de mar/jul/ago/set que
--    estavam faltando entram;
--  * 8 pedidos que SAÍRAM da planilha são guardados em historico_pedidos_removidos
--    (nada se perde) e depois tirados do histórico.

create table if not exists public.historico_pedidos_removidos (
  like public.historico_pedidos including defaults,
  removido_em timestamptz not null default now(),
  motivo text
);
alter table public.historico_pedidos_removidos enable row level security;
create policy historico_pedidos_removidos_select_admin on public.historico_pedidos_removidos for select
  using (org_id = (select private.current_org_id()) and (select private.eh_admin()));
revoke all on public.historico_pedidos_removidos from anon;
grant select on public.historico_pedidos_removidos to authenticated;

insert into public.historico_pedidos_removidos
select h.*, now(), 'saiu da planilha (atualização de 10/12/26)'
from public.historico_pedidos h where h.id in (8024,8142,8590,8593,8714,8755,8765,8780);
delete from public.historico_pedidos where id in (8024,8142,8590,8593,8714,8755,8765,8780);

update public.historico_pedidos set receita = 4300.00 where id = 8444;
update public.historico_pedidos set receita = 2700.00 where id = 8740;
update public.historico_pedidos set receita = 409.00 where id = 8754;
update public.historico_pedidos set receita = 2360.00 where id = 8778;
update public.historico_pedidos set receita = 4299.99 where id = 8789;
update public.historico_pedidos set receita = 1695.00 where id = 8790;
update public.historico_pedidos set receita = 1010.00 where id = 8795;

-- Os 140 pedidos novos (novembro, outubro e 5 de mar/jul/ago/set) foram inseridos
-- direto no banco a partir da planilha; os dados de clientes e valores não ficam no
-- repositório (mesmo padrão da importação de 28/10/26).
