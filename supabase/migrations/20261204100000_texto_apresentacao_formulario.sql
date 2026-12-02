-- Texto que aparece embaixo do título na página pública do formulário (Samuel, 04/12/26).
-- Nulo = usa o texto padrão do sistema. Hoje só o formulário BIO da Ketlyn usa.
alter table public.iscas add column if not exists texto_apresentacao text;

update public.iscas
set texto_apresentacao = 'Preencha seu nome e WhatsApp para fazer seu cadastro. Vou entrar em contato com você já já.'
where id = '1d49d5fa-3402-45b4-86eb-5eb9e3f3e6ec';
