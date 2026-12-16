-- Sucesso do Cliente (Samuel, 16/12/26): JORNADA DO CLIENTE.
-- Cada cliente tem uma jornada apresentável: início e fim, fases (o que esperar em cada etapa),
-- encontros (objetivo, data, resumo do que foi feito) e marcos (checklist). O Samuel mostra isso
-- pro cliente por um link só dele (sem login), e o cliente também pode dar uma nota de satisfação.
--
-- Tudo é por cliente (uma cópia do modelo na hora de criar), então mexer num cliente não muda os
-- outros. Nada é apagado: item removido só fica marcado em excluido_em.

-- ---------------------------------------------------------------- modelos
create table public.sucesso_modelos (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  usuario_id uuid references public.usuarios(id),
  nome text not null,
  -- Nomes de produto que usam este modelo. O modelo "padrao" vale pra quem não tem um próprio.
  produtos text[] not null default '{}',
  padrao boolean not null default false,
  duracao_meses integer not null default 3 check (duracao_meses between 1 and 120),
  promessa text,
  -- [{titulo, texto}]
  como_funciona jsonb not null default '[]'::jsonb,
  -- [{nome, descricao, entregas:[texto], inicio_pct, fim_pct}]
  fases jsonb not null default '[]'::jsonb,
  -- [{tipo:'encontro'|'marco', titulo, objetivo, pct, auto_feito?}]
  itens jsonb not null default '[]'::jsonb,
  criado_em timestamptz not null default now(),
  excluido_em timestamptz
);
alter table public.sucesso_modelos enable row level security;
create policy sucesso_modelos_por_org on public.sucesso_modelos for all
  using (org_id = (select private.current_org_id()))
  with check (org_id = (select private.current_org_id()));

-- ---------------------------------------------------------------- jornada de cada cliente
create table public.sucesso_jornadas (
  lead_id uuid primary key references public.leads(id),
  org_id uuid not null references public.orgs(id),
  usuario_id uuid references public.usuarios(id),
  modelo_id uuid references public.sucesso_modelos(id),
  -- Código secreto do link do cliente (impossível de adivinhar). Sem login.
  token text not null unique
    default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  publicada boolean not null default true,
  inicio date not null,
  fim date not null,
  promessa text,
  como_funciona jsonb not null default '[]'::jsonb,
  fases jsonb not null default '[]'::jsonb,
  -- O que o cliente contratou pra alcançar, e o que já conquistou até agora.
  meta text,
  resultado text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.sucesso_jornadas enable row level security;
create policy sucesso_jornadas_por_org on public.sucesso_jornadas for all
  using (org_id = (select private.current_org_id()))
  with check (org_id = (select private.current_org_id()));

-- ---------------------------------------------------------------- encontros e marcos
create table public.sucesso_jornada_itens (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  usuario_id uuid references public.usuarios(id),
  lead_id uuid not null references public.leads(id),
  ordem integer not null default 0,
  tipo text not null check (tipo in ('encontro', 'marco')),
  titulo text not null check (char_length(titulo) between 1 and 200),
  objetivo text,
  data_prevista date,
  hora time,
  status text not null default 'pendente' check (status in ('pendente', 'feito')),
  concluido_em timestamptz,
  -- O que foi trabalhado e os próximos passos: o cliente vê isso na página dele.
  resumo text,
  link text,
  criado_em timestamptz not null default now(),
  excluido_em timestamptz
);
create index sucesso_jornada_itens_lead_idx on public.sucesso_jornada_itens (lead_id) where excluido_em is null;
create index sucesso_jornada_itens_data_idx on public.sucesso_jornada_itens (org_id, data_prevista)
  where excluido_em is null and status = 'pendente';
alter table public.sucesso_jornada_itens enable row level security;
create policy sucesso_jornada_itens_por_org on public.sucesso_jornada_itens for all
  using (org_id = (select private.current_org_id()))
  with check (org_id = (select private.current_org_id()));

-- ---------------------------------------------------------------- nota de satisfação
create table public.sucesso_nps (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  usuario_id uuid references public.usuarios(id),
  lead_id uuid not null references public.leads(id),
  nota integer not null check (nota between 0 and 10),
  comentario text check (comentario is null or char_length(comentario) <= 1000),
  criado_em timestamptz not null default now()
);
create index sucesso_nps_lead_idx on public.sucesso_nps (lead_id, criado_em desc);
alter table public.sucesso_nps enable row level security;
create policy sucesso_nps_por_org on public.sucesso_nps for all
  using (org_id = (select private.current_org_id()))
  with check (org_id = (select private.current_org_id()));

-- ---------------------------------------------------------------- modelos de partida
-- Texto de partida, escrito pra qualquer mentoria. O Samuel ajusta por cliente na tela.
insert into public.sucesso_modelos (org_id, nome, padrao, duracao_meses, promessa, como_funciona, fases, itens)
values (
  'a26cfaff-8e96-4300-87c2-8fc527ef755c',
  'Jornada padrão — 3 meses',
  true,
  3,
  'Estruturar a sua operação comercial e acelerar seus resultados, com acompanhamento de perto e números medidos a cada encontro.',
  jsonb_build_array(
    jsonb_build_object('titulo', 'Encontros', 'texto', 'Encontros ao vivo, com data combinada com antecedência. Cada encontro tem um objetivo claro e termina com um resumo e os próximos passos.'),
    jsonb_build_object('titulo', 'Entre um encontro e outro', 'texto', 'Você conta com o nosso suporte pelo WhatsApp para tirar dúvidas e destravar a execução sem esperar o próximo encontro.'),
    jsonb_build_object('titulo', 'O que combinamos com você', 'texto', 'Presença nos encontros, execução das tarefas combinadas e atualização dos seus números. É a sua dedicação que transforma o método em resultado.'),
    jsonb_build_object('titulo', 'Como medimos o resultado', 'texto', 'No início definimos a sua meta e os indicadores que importam. A cada encontro olhamos esses números juntos e corrigimos a rota.')
  ),
  jsonb_build_array(
    jsonb_build_object('nome', 'Boas-vindas e diagnóstico', 'inicio_pct', 0, 'fim_pct', 12,
      'descricao', 'Conhecemos o seu momento, entendemos os seus números e definimos juntos a meta da jornada.',
      'entregas', jsonb_build_array('Encontro de boas-vindas e apresentação da jornada', 'Diagnóstico da sua operação comercial', 'Meta e indicadores combinados', 'Acesso à sua pasta e aos materiais')),
    jsonb_build_object('nome', 'Implementação', 'inicio_pct', 12, 'fim_pct', 40,
      'descricao', 'Colocamos o método em prática: rotina, processo e ferramentas funcionando no seu dia a dia.',
      'entregas', jsonb_build_array('Plano de ação personalizado', 'Rotina diária de trabalho definida', 'Ferramentas e roteiros configurados', 'Primeiros resultados medidos')),
    jsonb_build_object('nome', 'Aceleração', 'inicio_pct', 40, 'fim_pct', 85,
      'descricao', 'Ajustamos o que os números mostram e aumentamos o ritmo, com treino prático das situações reais da sua rotina.',
      'entregas', jsonb_build_array('Análise dos indicadores a cada encontro', 'Correções de rota baseadas em dados', 'Treinos práticos com as suas situações reais', 'Revisão de meio de jornada')),
    jsonb_build_object('nome', 'Consolidação e resultado', 'inicio_pct', 85, 'fim_pct', 100,
      'descricao', 'Fixamos o que funcionou, apresentamos o resultado final e definimos o próximo passo.',
      'entregas', jsonb_build_array('Relatório de resultados da jornada', 'Revisão da meta inicial', 'Plano de continuidade'))
  ),
  jsonb_build_array(
    jsonb_build_object('tipo', 'marco', 'pct', 0, 'titulo', 'Contrato e acesso liberados', 'objetivo', 'Tudo pronto para começar.', 'auto_feito', true),
    jsonb_build_object('tipo', 'encontro', 'pct', 0, 'titulo', 'Boas-vindas e apresentação da jornada', 'objetivo', 'Nos conhecermos, alinhar expectativas e apresentar a jornada completa.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 8, 'titulo', 'Diagnóstico da operação', 'objetivo', 'Entender como você trabalha hoje, onde estão os gargalos e as oportunidades.'),
    jsonb_build_object('tipo', 'marco', 'pct', 10, 'titulo', 'Meta da jornada definida', 'objetivo', 'Meta e indicadores combinados por escrito.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 15, 'titulo', 'Plano de ação personalizado', 'objetivo', 'Traçar o passo a passo das próximas semanas, com prioridades claras.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 28, 'titulo', 'Acompanhamento 1 — primeiros resultados', 'objetivo', 'Olhar os primeiros números e corrigir o que não está funcionando.'),
    jsonb_build_object('tipo', 'marco', 'pct', 33, 'titulo', 'Primeiro resultado conquistado', 'objetivo', 'O primeiro resultado concreto da jornada, por volta do primeiro mês.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 42, 'titulo', 'Acompanhamento 2 — ajustes de rota', 'objetivo', 'Ajustar a estratégia com base no que os números mostraram.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 55, 'titulo', 'Revisão de meio de jornada', 'objetivo', 'Comparar onde você estava, onde está e o que falta para a meta.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 70, 'titulo', 'Acompanhamento 3 — aceleração', 'objetivo', 'Aumentar o ritmo do que já deu certo.'),
    jsonb_build_object('tipo', 'marco', 'pct', 78, 'titulo', 'Conversa sobre continuidade', 'objetivo', 'Conversar sobre os próximos passos depois da jornada.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 85, 'titulo', 'Acompanhamento 4 — consolidação', 'objetivo', 'Fixar a rotina e os processos para continuar sem depender de ninguém.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 96, 'titulo', 'Encerramento e plano de continuidade', 'objetivo', 'Apresentar o resultado final da jornada e definir o próximo passo.'),
    jsonb_build_object('tipo', 'marco', 'pct', 100, 'titulo', 'Resultado final apresentado', 'objetivo', 'Relatório com a evolução do início ao fim.')
  )
);

insert into public.sucesso_modelos (org_id, nome, produtos, padrao, duracao_meses, promessa, como_funciona, fases, itens)
values (
  'a26cfaff-8e96-4300-87c2-8fc527ef755c',
  'Jornada projeto — 6 meses',
  array['CRM - projeto 6 meses'],
  false,
  6,
  'Implantar e dominar o seu CRM comercial, com processo, rotina e acompanhamento durante seis meses.',
  jsonb_build_array(
    jsonb_build_object('titulo', 'Encontros', 'texto', 'Encontros ao vivo, com data combinada com antecedência. Cada encontro tem um objetivo claro e termina com um resumo e os próximos passos.'),
    jsonb_build_object('titulo', 'Entre um encontro e outro', 'texto', 'Você conta com o nosso suporte pelo WhatsApp para tirar dúvidas e destravar a execução sem esperar o próximo encontro.'),
    jsonb_build_object('titulo', 'O que combinamos com você', 'texto', 'Presença nos encontros, uso diário do sistema e atualização dos seus números. É o uso constante que gera o resultado.'),
    jsonb_build_object('titulo', 'Como medimos o resultado', 'texto', 'No início definimos a sua meta e os indicadores que importam. A cada encontro olhamos esses números juntos e corrigimos a rota.')
  ),
  jsonb_build_array(
    jsonb_build_object('nome', 'Boas-vindas e diagnóstico', 'inicio_pct', 0, 'fim_pct', 10,
      'descricao', 'Conhecemos a sua operação, entendemos os seus números e definimos a meta da jornada.',
      'entregas', jsonb_build_array('Encontro de boas-vindas e apresentação da jornada', 'Diagnóstico da operação comercial', 'Meta e indicadores combinados', 'Acesso ao sistema e aos materiais')),
    jsonb_build_object('nome', 'Implantação', 'inicio_pct', 10, 'fim_pct', 30,
      'descricao', 'Colocamos o sistema no ar com o seu funil, os seus dados e a sua equipe usando.',
      'entregas', jsonb_build_array('Funil e etapas configurados para o seu processo', 'Importação dos seus contatos', 'Treinamento de uso para você e sua equipe', 'Primeiros resultados medidos')),
    jsonb_build_object('nome', 'Aceleração', 'inicio_pct', 30, 'fim_pct', 85,
      'descricao', 'Usamos os números do sistema para corrigir a rota e aumentar o ritmo, com treino prático.',
      'entregas', jsonb_build_array('Análise dos indicadores a cada encontro', 'Correções de rota baseadas em dados', 'Treinos práticos com as suas situações reais', 'Revisão de meio de jornada')),
    jsonb_build_object('nome', 'Consolidação e resultado', 'inicio_pct', 85, 'fim_pct', 100,
      'descricao', 'Fixamos o que funcionou, apresentamos o resultado final e definimos o próximo passo.',
      'entregas', jsonb_build_array('Relatório de resultados da jornada', 'Revisão da meta inicial', 'Plano de continuidade'))
  ),
  jsonb_build_array(
    jsonb_build_object('tipo', 'marco', 'pct', 0, 'titulo', 'Contrato e acesso liberados', 'objetivo', 'Tudo pronto para começar.', 'auto_feito', true),
    jsonb_build_object('tipo', 'encontro', 'pct', 0, 'titulo', 'Boas-vindas e apresentação da jornada', 'objetivo', 'Nos conhecermos, alinhar expectativas e apresentar a jornada completa.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 4, 'titulo', 'Diagnóstico da operação', 'objetivo', 'Entender como você trabalha hoje, onde estão os gargalos e as oportunidades.'),
    jsonb_build_object('tipo', 'marco', 'pct', 6, 'titulo', 'Meta da jornada definida', 'objetivo', 'Meta e indicadores combinados por escrito.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 9, 'titulo', 'Plano de implantação', 'objetivo', 'Traçar o passo a passo da implantação, com prioridades claras.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 16, 'titulo', 'Implantação 1 — funil e contatos', 'objetivo', 'Funil configurado e contatos importados.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 23, 'titulo', 'Implantação 2 — equipe usando', 'objetivo', 'Treinar a equipe e começar a rotina de uso diário.'),
    jsonb_build_object('tipo', 'marco', 'pct', 17, 'titulo', 'Primeiro resultado conquistado', 'objetivo', 'O primeiro resultado concreto da jornada, por volta do primeiro mês.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 31, 'titulo', 'Acompanhamento 1 — primeiros números', 'objetivo', 'Olhar os primeiros números e corrigir o que não está funcionando.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 39, 'titulo', 'Acompanhamento 2 — ajustes de rota', 'objetivo', 'Ajustar a estratégia com base no que os números mostraram.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 47, 'titulo', 'Acompanhamento 3 — aceleração', 'objetivo', 'Aumentar o ritmo do que já deu certo.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 55, 'titulo', 'Revisão de meio de jornada', 'objetivo', 'Comparar onde você estava, onde está e o que falta para a meta.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 63, 'titulo', 'Acompanhamento 4 — treino prático', 'objetivo', 'Treinar as situações reais da sua rotina com os números na mesa.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 71, 'titulo', 'Acompanhamento 5 — consolidação de processo', 'objetivo', 'Fixar processos para continuar sem depender de ninguém.'),
    jsonb_build_object('tipo', 'marco', 'pct', 72, 'titulo', 'Conversa sobre continuidade', 'objetivo', 'Conversar sobre os próximos passos depois da jornada.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 79, 'titulo', 'Acompanhamento 6 — resultados', 'objetivo', 'Medir a evolução e planejar a reta final.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 87, 'titulo', 'Acompanhamento 7 — reta final', 'objetivo', 'Garantir que a meta seja batida e a rotina esteja sólida.'),
    jsonb_build_object('tipo', 'encontro', 'pct', 96, 'titulo', 'Encerramento e plano de continuidade', 'objetivo', 'Apresentar o resultado final da jornada e definir o próximo passo.'),
    jsonb_build_object('tipo', 'marco', 'pct', 100, 'titulo', 'Resultado final apresentado', 'objetivo', 'Relatório com a evolução do início ao fim.')
  )
);

-- ---------------------------------------------------------------- gerar a jornada de um cliente
-- Cria a jornada a partir do modelo (o do produto, ou o padrão). Não faz nada se já existe.
create or replace function private.sucesso_gerar_jornada(p_lead uuid)
returns boolean
language plpgsql
security definer
set search_path = public, private
as $$
declare
  l public.leads%rowtype;
  m public.sucesso_modelos%rowtype;
  v_inicio date;
  v_fim date;
  v_item jsonb;
  v_ordem integer := 0;
  v_enc integer := 0;
  v_feitos integer;
  v_data date;
  v_feito boolean;
begin
  select * into l from public.leads where id = p_lead and status = 'vendido';
  if not found or l.org_id <> 'a26cfaff-8e96-4300-87c2-8fc527ef755c' then
    return false;
  end if;
  if exists (select 1 from public.sucesso_jornadas where lead_id = p_lead) then
    return false;
  end if;

  select * into m from public.sucesso_modelos
  where org_id = l.org_id and excluido_em is null and l.produto = any (produtos)
  order by criado_em limit 1;
  if not found then
    select * into m from public.sucesso_modelos
    where org_id = l.org_id and excluido_em is null and padrao
    order by criado_em limit 1;
  end if;
  if not found then
    return false;
  end if;

  v_inicio := (coalesce(l.vendido_em, now()) at time zone 'America/Sao_Paulo')::date;
  v_fim := coalesce(l.sucesso_prazo_final, (v_inicio + make_interval(months => m.duracao_meses))::date);
  if v_fim <= v_inicio then
    v_fim := (v_inicio + make_interval(months => m.duracao_meses))::date;
  end if;

  insert into public.sucesso_jornadas (lead_id, org_id, usuario_id, modelo_id, inicio, fim, promessa, como_funciona, fases)
  values (l.id, l.org_id, l.responsavel_id, m.id, v_inicio, v_fim, m.promessa, m.como_funciona, m.fases);

  v_feitos := coalesce(l.sucesso_encontros_feitos, 0);
  for v_item in select value from jsonb_array_elements(m.itens) loop
    v_ordem := v_ordem + 1;
    v_data := v_inicio + round(((v_item ->> 'pct')::numeric / 100) * (v_fim - v_inicio))::integer;
    if v_item ->> 'tipo' = 'encontro' then
      v_enc := v_enc + 1;
      v_feito := v_enc <= v_feitos;
    else
      v_feito := coalesce((v_item ->> 'auto_feito')::boolean, false);
    end if;
    insert into public.sucesso_jornada_itens
      (org_id, usuario_id, lead_id, ordem, tipo, titulo, objetivo, data_prevista, status, concluido_em)
    values
      (l.org_id, l.responsavel_id, l.id, v_ordem, v_item ->> 'tipo', v_item ->> 'titulo', v_item ->> 'objetivo',
       v_data, case when v_feito then 'feito' else 'pendente' end,
       case when v_feito then v_data::timestamp at time zone 'America/Sao_Paulo' else null end);
  end loop;
  return true;
end;
$$;
revoke all on function private.sucesso_gerar_jornada(uuid) from public, anon, authenticated;

-- Cliente novo (vendido) ganha a jornada sozinho. "CRM - recorrência" é mensalidade, não jornada:
-- esse fica sem (o Samuel cria na mão se quiser).
create or replace function private.sucesso_jornada_automatica()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if new.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c'
     and new.status = 'vendido'
     and coalesce(new.produto, '') not ilike '%recorr%' then
    perform private.sucesso_gerar_jornada(new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists trg_sucesso_jornada_automatica on public.leads;
create trigger trg_sucesso_jornada_automatica
  after insert or update of status, produto on public.leads
  for each row
  when (new.status = 'vendido' and new.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c')
  execute function private.sucesso_jornada_automatica();

-- Clientes que já existem.
do $$
declare
  r record;
begin
  for r in
    select id from public.leads
    where org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c' and status = 'vendido' and arquivado_em is null
      and coalesce(produto, '') not ilike '%recorr%'
  loop
    perform private.sucesso_gerar_jornada(r.id);
  end loop;
end;
$$;

-- ---------------------------------------------------------------- página pública do cliente
-- O cliente abre /jornada/<código>. Só devolve o que ele pode ver: nada de valor, telefone,
-- status interno, observação ou engajamento.
create or replace function public.jornada_publica(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  j public.sucesso_jornadas%rowtype;
  l public.leads%rowtype;
  v_resp text;
  v_empresa text;
  v_itens jsonb;
  v_nps timestamptz;
begin
  if p_token is null or char_length(p_token) < 20 then
    return null;
  end if;
  select * into j from public.sucesso_jornadas where token = p_token and publicada;
  if not found then
    return null;
  end if;
  select * into l from public.leads where id = j.lead_id;
  select u.nome into v_resp from public.usuarios u where u.id = l.responsavel_id;
  select o.nome into v_empresa from public.orgs o where o.id = j.org_id;
  select max(n.criado_em) into v_nps from public.sucesso_nps n where n.lead_id = j.lead_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'tipo', i.tipo, 'titulo', i.titulo, 'objetivo', i.objetivo, 'data', i.data_prevista,
           'hora', to_char(i.hora, 'HH24:MI'), 'feito', i.status = 'feito',
           'resumo', i.resumo, 'link', i.link
         ) order by i.data_prevista nulls last, i.ordem), '[]'::jsonb)
  into v_itens
  from public.sucesso_jornada_itens i
  where i.lead_id = j.lead_id and i.excluido_em is null;

  return jsonb_build_object(
    'empresa', v_empresa,
    'nome', l.nome,
    'produto', l.produto,
    'responsavel', v_resp,
    'inicio', j.inicio,
    'fim', coalesce(l.sucesso_prazo_final, j.fim),
    'promessa', j.promessa,
    'meta', j.meta,
    'resultado', j.resultado,
    'como_funciona', j.como_funciona,
    'fases', j.fases,
    'itens', v_itens,
    'nps_em', v_nps
  );
end;
$$;
revoke all on function public.jornada_publica(text) from public;
grant execute on function public.jornada_publica(text) to anon, authenticated;

-- O cliente dá uma nota de 0 a 10 (e um comentário, se quiser). Uma por dia, no máximo.
-- Devolve 'ok', 'invalido' ou 'recente'. Avisa o Samuel no WhatsApp.
create or replace function public.jornada_enviar_nps(p_token text, p_nota integer, p_comentario text)
returns text
language plpgsql
security definer
set search_path = public, private
as $$
declare
  j public.sucesso_jornadas%rowtype;
  l public.leads%rowtype;
  v_coment text := nullif(btrim(coalesce(p_comentario, '')), '');
begin
  if p_token is null or char_length(p_token) < 20 or p_nota is null or p_nota < 0 or p_nota > 10 then
    return 'invalido';
  end if;
  select * into j from public.sucesso_jornadas where token = p_token and publicada;
  if not found then
    return 'invalido';
  end if;
  if exists (select 1 from public.sucesso_nps where lead_id = j.lead_id and criado_em > now() - interval '1 day') then
    return 'recente';
  end if;
  if v_coment is not null then
    v_coment := left(v_coment, 1000);
  end if;
  select * into l from public.leads where id = j.lead_id;
  insert into public.sucesso_nps (org_id, usuario_id, lead_id, nota, comentario)
  values (j.org_id, l.responsavel_id, j.lead_id, p_nota, v_coment);

  perform private.sucesso_avisar_samuel(
    case when p_nota >= 9 then '🌟 *CLIENTE DEU NOTA ALTA*'
         when p_nota >= 7 then '⭐ *CLIENTE DEU NOTA*'
         else '⚠️ *CLIENTE DEU NOTA BAIXA*' end || E'\n\n' ||
    '👤 *Cliente:* ' || l.nome || E'\n' ||
    '📊 *Nota:* ' || p_nota || ' de 10' ||
    case when v_coment is not null then E'\n💬 *Comentário:* ' || left(v_coment, 300) else '' end ||
    E'\n\n❓ ' || case when p_nota >= 9 then 'Já pediu o depoimento e a indicação?'
                      when p_nota >= 7 then 'O que falta pra ele dar 10?'
                      else 'Quer falar com ele hoje?' end
  );
  return 'ok';
end;
$$;
revoke all on function public.jornada_enviar_nps(text, integer, text) from public;
grant execute on function public.jornada_enviar_nps(text, integer, text) to anon, authenticated;
