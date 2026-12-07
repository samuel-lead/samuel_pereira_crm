-- Samuel (07/12/26): link "CRM para corretor" da embaixadora Ketlyn.
-- Formulário simples: nome, telefone e a pergunta do investimento (R$ 5.000 por 6 meses).
-- Quem se cadastra por ele entra com a origem "Embaixadora Ketlyn" (mesma origem do
-- formulário de grupo dela), pra Samuel saber de onde veio.
--
-- Nova coluna iscas.origem_personalizada: se preenchida, é a origem dos leads do
-- formulário (em vez de "Formulário: <nome>").

alter table public.iscas add column if not exists origem_personalizada text;

do $$
declare
  v_def text;
  v_novo text;
begin
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'criar_lead_via_isca';

  v_novo := replace(
    v_def,
    $a$v_origem := case
    when v_isca.formulario_grupo then v_isca.nome$a$,
    $b$v_origem := case
    when nullif(trim(v_isca.origem_personalizada), '') is not null then trim(v_isca.origem_personalizada)
    when v_isca.formulario_grupo then v_isca.nome$b$
  );
  if v_novo = v_def then
    raise exception 'não achei a linha da origem';
  end if;
  execute v_novo;
end $$;

update public.iscas
   set nome = 'CRM para corretor',
       formulario_simples = true,
       origem_personalizada = 'Embaixadora Ketlyn',
       texto_apresentacao = 'Se cadastre para saber mais informações do CRM que me ajudou a vender mais de 7 imóveis no mês.',
       mensagem_agradecimento = 'Obrigado por se cadastrar! Em breve entraremos em contato com você.',
       perguntas = jsonb_build_array(jsonb_build_object(
         'id', 'investimento',
         'rotulo', 'O investimento no CRM por 6 meses é de R$ 5.000. Esse investimento hoje estaria dentro da sua realidade financeira?',
         'tipo', 'opcoes',
         'opcoes', jsonb_build_array('Sim, consigo investir', 'Consigo investir parcialmente', 'Não consigo investir'),
         'obrigatoria', true)),
       qualificacao_por_resposta = jsonb_build_object('investimento', jsonb_build_object(
         'Sim, consigo investir', 'super_qualificado',
         'Consigo investir parcialmente', 'qualificado',
         'Não consigo investir', 'desqualificado')),
       updated_at = now()
 where slug = 'crm-para-corretor'
   and org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c'
   and not exists (select 1 from public.leads l where l.isca_id = public.iscas.id);

insert into public.origens (org_id, nome)
values ('a26cfaff-8e96-4300-87c2-8fc527ef755c', 'Embaixadora Ketlyn')
on conflict (org_id, nome) do nothing;
