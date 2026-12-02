-- Formulário público com cor própria e em etapas (Samuel, 04/12/26).
--   cor_destaque: cor em hex (#rrggbb) no lugar do verde padrão; nulo = verde.
--   formulario_em_etapas: uma pergunta por tela (nome, WhatsApp, depois as perguntas extras).
-- Hoje só o formulário de campanha da Veend usa (amarelo, em etapas).
alter table public.iscas
  add column if not exists cor_destaque text,
  add column if not exists formulario_em_etapas boolean not null default false;
alter table public.iscas drop constraint if exists iscas_cor_destaque_hex;
alter table public.iscas add constraint iscas_cor_destaque_hex check (cor_destaque is null or cor_destaque ~ '^#[0-9a-fA-F]{6}$');
grant select (cor_destaque, formulario_em_etapas) on public.iscas to anon;

update public.iscas set cor_destaque = '#facc15', formulario_em_etapas = true where slug = 'campanha-veend';
