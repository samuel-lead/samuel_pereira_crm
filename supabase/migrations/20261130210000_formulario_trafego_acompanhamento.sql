-- Samuel (30/11/26): formulário de captura pras campanhas de tráfego, com nome,
-- WhatsApp e uma pergunta de investimento (Sim / Parcial / Não).

-- 1) A nota do lead guardava só 200 letras da pergunta; a desse formulário é
--    um parágrafo. Mesma função de antes, só com o limite maior.
create or replace function public.registrar_respostas_formulario(
  p_slug text,
  p_lead_id uuid,
  p_respostas jsonb
) returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_isca record;
  v_texto text := '';
  v_item jsonb;
begin
  select * into v_isca from iscas
   where slug = p_slug and ativo = true and arquivado_em is null;
  if v_isca is null then
    raise exception 'Formulário não encontrado ou desativado';
  end if;

  if not exists (select 1 from leads where id = p_lead_id and org_id = v_isca.org_id) then
    raise exception 'Lead não encontrado';
  end if;

  if jsonb_typeof(p_respostas) <> 'array' or jsonb_array_length(p_respostas) = 0 then
    return;
  end if;
  if jsonb_array_length(p_respostas) > 20 then
    raise exception 'Respostas demais';
  end if;

  for v_item in select * from jsonb_array_elements(p_respostas) loop
    v_texto := v_texto || E'\n• ' || left(coalesce(v_item->>'pergunta', ''), 700)
               || ': ' || left(coalesce(v_item->>'resposta', ''), 1000);
  end loop;

  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem)
  values (
    v_isca.org_id, v_isca.usuario_id, p_lead_id, 'nota', 'manual',
    'Respostas do formulário "' || v_isca.nome || '":' || v_texto,
    now(), 'declarado'
  );
end;
$$;

-- 2) O formulário em si, no CRM do Samuel. Link: /acompanhamento
insert into public.iscas (org_id, usuario_id, nome, slug, formulario_simples, perguntas)
select 'a26cfaff-8e96-4300-87c2-8fc527ef755c', '31f5b5d4-b3f0-4de3-82c1-2473800613bc',
       'Acompanhamento comercial', 'acompanhamento', true,
       jsonb_build_array(jsonb_build_object(
         'id', 'investimento',
         'rotulo', '{nome}, aqui a gente não vende mentoria nem curso. A gente vem de um acompanhamento comercial para que você consiga conquistar a previsibilidade de vendas que você tanto procura. Os alunos que mais têm resultado com o nosso acompanhamento partem de um investimento a partir de R$ 3.000. Esse investimento hoje está dentro da sua realidade?',
         'tipo', 'opcoes',
         'opcoes', jsonb_build_array('Sim', 'Parcial', 'Não'),
         'obrigatoria', true))
where not exists (select 1 from public.iscas where slug = 'acompanhamento');
