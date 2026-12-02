-- Texto do botão por formulário (nulo = "Quero me cadastrar") e ajuste de redação
-- do formulário de campanha da Veend (Samuel, 04/12/26).
alter table public.iscas add column if not exists texto_botao text;
grant select (texto_botao) on public.iscas to anon;

update public.iscas
set texto_botao = 'Quero iniciar meu acompanhamento',
    perguntas = jsonb_set(perguntas, '{0,rotulo}', to_jsonb('Não trabalhamos com mentoria nem curso, fazemos o acompanhamento individual e personalizado para cada corretor por 3 meses. O investimento único é de R$ 3.000. Esse investimento hoje está dentro da sua realidade?'::text))
where slug = 'campanha-veend';
