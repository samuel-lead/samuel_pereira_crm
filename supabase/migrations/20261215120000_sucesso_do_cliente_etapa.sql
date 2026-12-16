-- Sucesso do Cliente (Samuel, 15/12/26): quadro com 4 etapas pros clientes (leads vendidos):
-- Onboarding, Acompanhamento, Renovação e Fidelização. Cliente sem etapa (null) aparece em
-- Onboarding. Só o CRM do Samuel usa por enquanto (o menu e a página conferem a empresa).
alter table public.leads add column if not exists sucesso_etapa text;
alter table public.leads add column if not exists sucesso_etapa_em timestamptz;
alter table public.leads drop constraint if exists leads_sucesso_etapa_check;
alter table public.leads add constraint leads_sucesso_etapa_check
  check (sucesso_etapa is null or sucesso_etapa in ('onboarding','acompanhamento','renovacao','fidelizacao'));
