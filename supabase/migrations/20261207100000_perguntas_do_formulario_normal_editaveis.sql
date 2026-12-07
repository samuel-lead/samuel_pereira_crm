-- Samuel (07/12/26): as perguntas do formulário "normal" (mentoria: Aula, CRM, BIO...)
-- passam a ser editáveis no painel (texto de cada pergunta e das opções), sem ele
-- precisar pedir. Fica numa coluna própria (iscas.perguntas_qualificacao); vazia =
-- perguntas padrão de sempre.
--
-- A qualificação (super qualificado / qualificado / desqualificado) continua igual,
-- mas agora vale pela POSIÇÃO da opção, não pelo texto exato:
--   * tempo no mercado: 3ª e 4ª opções = tempo alto
--   * disponibilidade financeira: 1ª opção = pode investir
-- Assim ele troca as palavras e a classificação não quebra.

alter table public.iscas
  add column if not exists perguntas_qualificacao jsonb;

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
    $a$v_tempo_alto := p_tempo_mercado in ('Mais de 1 ano', 'Mais de 2 anos');$a$,
    $b$v_tempo_alto := coalesce(
    p_tempo_mercado in ('Mais de 1 ano', 'Mais de 2 anos')
    or (v_isca.perguntas_qualificacao is not null
        and p_tempo_mercado in (
          v_isca.perguntas_qualificacao->'tempoMercado'->'opcoes'->>2,
          v_isca.perguntas_qualificacao->'tempoMercado'->'opcoes'->>3)),
    false);$b$
  );
  if v_novo = v_def then
    raise exception 'não achei a linha do tempo no mercado';
  end if;

  v_def := v_novo;
  v_novo := replace(
    v_def,
    $a$v_pode_investir := p_disponibilidade_financeira = 'Sim, posso investir';$a$,
    $b$v_pode_investir := coalesce(
    p_disponibilidade_financeira = 'Sim, posso investir'
    or (v_isca.perguntas_qualificacao is not null
        and p_disponibilidade_financeira = v_isca.perguntas_qualificacao->'disponibilidadeFinanceira'->'opcoes'->>0),
    false);$b$
  );
  if v_novo = v_def then
    raise exception 'não achei a linha da disponibilidade financeira';
  end if;

  execute v_novo;
end $$;
