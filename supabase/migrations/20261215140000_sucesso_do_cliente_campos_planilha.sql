-- Sucesso do Cliente (Samuel, 15/12/26): campos da planilha de entregas (CS - SUCESSO DO CLIENTE),
-- adaptados. O que o sistema já sabe fica automático (cliente, data de entrada = vendido_em,
-- produto, tempo de casa, mês atual, dias restantes, onboarding = coluna do quadro); o resto vira
-- campo no card do cliente.
alter table public.leads add column if not exists sucesso_prazo_final date;
alter table public.leads add column if not exists sucesso_encontros_feitos integer not null default 0;
alter table public.leads add column if not exists sucesso_encontros_total integer;
alter table public.leads add column if not exists sucesso_status text;
alter table public.leads add column if not exists sucesso_engajamento text;
alter table public.leads add column if not exists sucesso_link_pasta text;
alter table public.leads add column if not exists sucesso_depoimento boolean not null default false;
alter table public.leads add column if not exists sucesso_indicacao boolean not null default false;
alter table public.leads add column if not exists sucesso_renovacao text;
alter table public.leads add column if not exists sucesso_observacao text;

alter table public.leads drop constraint if exists leads_sucesso_status_check;
alter table public.leads add constraint leads_sucesso_status_check
  check (sucesso_status is null or sucesso_status in ('ok','atencao','risco'));
alter table public.leads drop constraint if exists leads_sucesso_engajamento_check;
alter table public.leads add constraint leads_sucesso_engajamento_check
  check (sucesso_engajamento is null or sucesso_engajamento in ('alto','medio','baixo'));
alter table public.leads drop constraint if exists leads_sucesso_renovacao_check;
alter table public.leads add constraint leads_sucesso_renovacao_check
  check (sucesso_renovacao is null or sucesso_renovacao in ('nao_iniciada','em_conversa','renovou','nao_renovou'));
alter table public.leads drop constraint if exists leads_sucesso_encontros_check;
alter table public.leads add constraint leads_sucesso_encontros_check
  check (sucesso_encontros_feitos >= 0 and (sucesso_encontros_total is null or sucesso_encontros_total >= 0));
