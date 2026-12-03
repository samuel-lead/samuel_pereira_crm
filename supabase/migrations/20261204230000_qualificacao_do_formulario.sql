-- Samuel (04/12/26): lead que chega pelo formulário de tráfego da Veend já
-- nasce classificado pela resposta de investimento:
--   "Sim, consigo investir"  -> super qualificado
--   "Parcial, ..."           -> qualificado
--   "Não"                    -> desqualificado
-- E as respostas do formulário ficam guardadas DENTRO do lead (não só na
-- linha do tempo), pra aparecer no topo do perfil e no card.

alter table public.leads
  add column if not exists qualificacao_formulario text
    check (qualificacao_formulario in ('super_qualificado', 'qualificado', 'desqualificado')),
  add column if not exists respostas_formulario jsonb;

-- Regra por formulário: { "<id da pergunta>": { "<resposta>": "<qualificação>" } }.
-- Fica numa coluna própria (e não dentro de "perguntas") pra editar o
-- formulário no painel nunca apagar a regra.
alter table public.iscas
  add column if not exists qualificacao_por_resposta jsonb;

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
  v_itens jsonb := '[]'::jsonb;
  v_qualif text := null;
  v_q text;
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
    v_itens := v_itens || jsonb_build_array(jsonb_build_object(
      'pergunta', left(coalesce(v_item->>'pergunta', ''), 700),
      'resposta', left(coalesce(v_item->>'resposta', ''), 1000)));

    -- Qualificação: só se o formulário tem regra pra essa pergunta.
    if v_qualif is null and v_isca.qualificacao_por_resposta is not null then
      v_q := v_isca.qualificacao_por_resposta -> coalesce(v_item->>'id', '') ->> coalesce(v_item->>'resposta', '');
      if v_q in ('super_qualificado', 'qualificado', 'desqualificado') then
        v_qualif := v_q;
      end if;
    end if;
  end loop;

  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem)
  values (
    v_isca.org_id, v_isca.usuario_id, p_lead_id, 'nota', 'manual',
    'Respostas do formulário "' || v_isca.nome || '":' || v_texto,
    now(), 'declarado'
  );

  update leads
     set respostas_formulario = jsonb_build_object(
           'formulario', v_isca.nome,
           'respondido_em', now(),
           'itens', v_itens),
         qualificacao_formulario = v_qualif
   where id = p_lead_id;
end;
$$;

-- Regra da pergunta de investimento da Veend.
update public.iscas
   set qualificacao_por_resposta = jsonb_build_object(
         'investimento', jsonb_build_object(
           'Sim, consigo investir', 'super_qualificado',
           'Parcial, consigo investir apenas parte', 'qualificado',
           'Não', 'desqualificado'))
 where slug = 'campanha-veend'
   and jsonb_path_exists(perguntas, '$[*] ? (@.id == "investimento")');

-- Quem já tinha respondido antes desta mudança (lê da nota que já existe).
with ultimas as (
  select distinct on (i.lead_id) i.lead_id, i.conteudo, i.ocorreu_em
    from interacoes i
    join leads l on l.id = i.lead_id
    join iscas s on s.id = l.isca_id and s.slug = 'campanha-veend'
   where i.conteudo like 'Respostas do formulário "%'
   order by i.lead_id, i.ocorreu_em desc
), itens as (
  select u.lead_id, u.ocorreu_em,
         jsonb_agg(jsonb_build_object(
           'pergunta', trim(substring(linha from '^• (.*): [^:]*$')),
           'resposta', trim(substring(linha from ': ([^:]*)$')))
           order by ord) as lista
    from ultimas u,
         unnest(string_to_array(u.conteudo, E'\n')) with ordinality as t(linha, ord)
   where linha like '• %'
   group by u.lead_id, u.ocorreu_em
)
update leads l
   set respostas_formulario = jsonb_build_object(
         'formulario', 'O seu 2027 começa agora',
         'respondido_em', itens.ocorreu_em,
         'itens', itens.lista),
       qualificacao_formulario = case
         when itens.lista::text like '%Sim, consigo investir%' then 'super_qualificado'
         when itens.lista::text like '%Parcial%' then 'qualificado'
         when itens.lista -> 0 ->> 'resposta' = 'Não' then 'desqualificado'
       end
  from itens
 where itens.lead_id = l.id;
