-- Sucesso do Cliente (Samuel, 16/12/26): separar "data prevista pelo modelo" de "data combinada
-- com o cliente". Só a data combinada gera alerta (encontro atrasado, agenda do dia, resumo semanal)
-- e aparece pro cliente como "seu próximo encontro". Evita alarme falso nos clientes antigos, cujas
-- datas vieram do modelo e não de um compromisso de verdade.
alter table public.sucesso_jornada_itens add column if not exists confirmado boolean not null default false;

-- Item feito sempre conta como confirmado.
create or replace function private.sucesso_item_feito_confirmado()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'feito' then
    new.confirmado := true;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_sucesso_item_feito_confirmado on public.sucesso_jornada_itens;
create trigger trg_sucesso_item_feito_confirmado
  before insert or update of status on public.sucesso_jornada_itens
  for each row execute function private.sucesso_item_feito_confirmado();

update public.sucesso_jornada_itens set confirmado = true where status = 'feito';

-- Encontros que o modelo previu pra uma data que já passou e que ninguém marcou como feito:
-- ficam "a agendar" (sem data), em vez de aparecerem como atrasados.
update public.sucesso_jornada_itens
set data_prevista = null
where tipo = 'encontro' and status = 'pendente' and not confirmado
  and data_prevista < (now() at time zone 'America/Sao_Paulo')::date;

-- Número no formato brasileiro (5.000).
create or replace function private.sucesso_milhar(p_valor numeric)
returns text
language sql
immutable
as $$
  select replace(to_char(round(coalesce(p_valor, 0)), 'FM999,999,990'), ',', '.');
$$;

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
           'hora', to_char(i.hora, 'HH24:MI'), 'feito', i.status = 'feito', 'confirmado', i.confirmado,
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

create or replace function private.sucesso_avisar_renovacoes()
returns integer
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_qtd integer;
  v_lista text;
  v_ids uuid[];
begin
  with base as (
    select l.id, l.nome, l.produto, l.valor_venda, l.sucesso_prazo_final as prazo,
           l.sucesso_aviso_renov_marco as marco,
           (l.sucesso_prazo_final - v_hoje) as dias
    from public.leads l
    where l.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c'
      and l.status = 'vendido'
      and l.arquivado_em is null
      and l.sucesso_prazo_final is not null
      and coalesce(l.sucesso_renovacao, 'nao_iniciada') not in ('renovou', 'nao_renovou')
  ),
  alvo as (
    select *, case when dias > 60 and dias <= 90 then 90 when dias > 30 and dias <= 60 then 60 end as faixa
    from base
  ),
  pend as (
    select * from alvo where faixa is not null and (marco is null or faixa < marco)
  )
  select count(*),
         string_agg(
           '• *' || nome || '* — vence ' || to_char(prazo, 'DD/MM/YYYY') || ' (' || dias || ' dias)' ||
           case when valor_venda is not null then ' · R$ ' || private.sucesso_milhar(valor_venda) else '' end,
           E'\n' order by prazo
         ),
         array_agg(id)
  into v_qtd, v_lista, v_ids
  from pend;

  if v_qtd is null or v_qtd = 0 then
    return 0;
  end if;

  perform private.sucesso_avisar_samuel(
    '🗓️ *RENOVAÇÃO SE APROXIMANDO*' || E'\n\n' ||
    '📊 *' || v_qtd || '* ' || case when v_qtd = 1 then 'cliente vence' else 'clientes vencem' end ||
    ' em até 90 dias:' || E'\n\n' || v_lista ||
    E'\n\n❓ ' || case when v_qtd = 1 then 'Quando você começa a conversa de renovação com ele?' else 'Com quem você começa a conversa de renovação?' end
  );

  update public.leads l
  set sucesso_aviso_renov_marco = case when (l.sucesso_prazo_final - v_hoje) > 60 then 90 else 60 end
  where l.id = any (v_ids);
  return v_qtd;
end;
$$;
revoke all on function private.sucesso_avisar_renovacoes() from public, anon, authenticated;

create or replace function private.sucesso_avisar_agenda_do_dia()
returns integer
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_qc integer;
  v_lc text;
  v_qe integer;
  v_le text;
  v_msg text := '';
begin
  select count(*),
         string_agg(
           '• *' || l.nome || '* — ' || coalesce(l.sucesso_proximo_passo, 'Falar com o cliente') ||
           case when l.sucesso_proximo_contato < v_hoje
                then ' (atrasado ' || (v_hoje - l.sucesso_proximo_contato) || ' ' ||
                     case when v_hoje - l.sucesso_proximo_contato = 1 then 'dia' else 'dias' end || ')'
                else '' end,
           E'\n' order by l.sucesso_proximo_contato
         )
  into v_qc, v_lc
  from (
    select * from public.leads
    where org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c' and status = 'vendido' and arquivado_em is null
      and sucesso_proximo_contato is not null and sucesso_proximo_contato <= v_hoje
    order by sucesso_proximo_contato limit 12
  ) l;

  select count(*),
         string_agg('• *' || l.nome || '* — ' || i.titulo ||
                    case when i.hora is not null then ' às ' || to_char(i.hora, 'HH24:MI') else '' end, E'\n' order by i.hora nulls last, l.nome)
  into v_qe, v_le
  from public.sucesso_jornada_itens i
  join public.leads l on l.id = i.lead_id and l.status = 'vendido' and l.arquivado_em is null
  where i.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c' and i.excluido_em is null
    and i.tipo = 'encontro' and i.status = 'pendente' and i.confirmado and i.data_prevista = v_hoje;

  if coalesce(v_qc, 0) = 0 and coalesce(v_qe, 0) = 0 then
    return 0;
  end if;

  v_msg := '☀️ *CLIENTES — AGENDA DE HOJE*';
  if coalesce(v_qe, 0) > 0 then
    v_msg := v_msg || E'\n\n📅 *Encontros marcados para hoje:*' || E'\n' || v_le;
  end if;
  if coalesce(v_qc, 0) > 0 then
    v_msg := v_msg || E'\n\n📞 *Contatos para fazer:*' || E'\n' || v_lc;
  end if;
  v_msg := v_msg || E'\n\n❓ Por qual você começa?';
  perform private.sucesso_avisar_samuel(v_msg);
  return coalesce(v_qc, 0) + coalesce(v_qe, 0);
end;
$$;
revoke all on function private.sucesso_avisar_agenda_do_dia() from public, anon, authenticated;

create or replace function private.sucesso_resumo_semanal()
returns integer
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ativos integer;
  v_onb integer;
  v_acomp integer;
  v_renov integer;
  v_emb integer;
  v_v90 integer;
  v_v90_valor numeric;
  v_risco integer;
  v_risco_valor numeric;
  v_enc_semana integer;
  v_enc_atras integer;
  v_nps_media numeric;
  v_nps_qtd integer;
  v_sem_dep integer;
  v_sem_ind integer;
  v_perdidos integer;
  v_renovados integer;
begin
  select count(*),
         count(*) filter (where coalesce(sucesso_etapa, 'onboarding') = 'onboarding'),
         count(*) filter (where sucesso_etapa = 'acompanhamento'),
         count(*) filter (where sucesso_etapa = 'renovacao'),
         count(*) filter (where sucesso_etapa = 'fidelizacao'),
         count(*) filter (where sucesso_prazo_final between v_hoje and v_hoje + 90
                          and coalesce(sucesso_renovacao, 'nao_iniciada') not in ('renovou', 'nao_renovou')),
         coalesce(sum(valor_venda) filter (where sucesso_prazo_final between v_hoje and v_hoje + 90
                          and coalesce(sucesso_renovacao, 'nao_iniciada') not in ('renovou', 'nao_renovou')), 0),
         count(*) filter (where sucesso_status = 'risco'),
         coalesce(sum(valor_venda) filter (where sucesso_status = 'risco'), 0),
         count(*) filter (where not coalesce(sucesso_depoimento, false)),
         count(*) filter (where not coalesce(sucesso_indicacao, false)),
         count(*) filter (where sucesso_renovacao = 'nao_renovou'),
         count(*) filter (where sucesso_renovacao = 'renovou')
  into v_ativos, v_onb, v_acomp, v_renov, v_emb, v_v90, v_v90_valor, v_risco, v_risco_valor, v_sem_dep, v_sem_ind,
       v_perdidos, v_renovados
  from public.leads
  where org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c' and status = 'vendido' and arquivado_em is null;

  if coalesce(v_ativos, 0) = 0 then
    return 0;
  end if;

  select count(*) filter (where i.data_prevista between v_hoje and v_hoje + 6),
         count(*) filter (where i.data_prevista < v_hoje and j.fim >= v_hoje)
  into v_enc_semana, v_enc_atras
  from public.sucesso_jornada_itens i
  join public.sucesso_jornadas j on j.lead_id = i.lead_id
  join public.leads l on l.id = i.lead_id and l.status = 'vendido' and l.arquivado_em is null
  where i.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c' and i.excluido_em is null
    and i.tipo = 'encontro' and i.status = 'pendente' and i.confirmado;

  select round(avg(nota), 1), count(*) into v_nps_media, v_nps_qtd
  from public.sucesso_nps
  where org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c' and criado_em > now() - interval '90 days';

  perform private.sucesso_avisar_samuel(
    '📊 *RESUMO SEMANAL DA CARTEIRA*' || E'\n\n' ||
    '👥 *Clientes ativos:* ' || v_ativos || E'\n' ||
    '🚀 *Onboarding:* ' || v_onb || ' · *Acompanhamento:* ' || v_acomp || E'\n' ||
    '🔄 *Renovação:* ' || v_renov || ' · *Embaixador:* ' || v_emb || E'\n\n' ||
    '🗓️ *Vencem em 90 dias:* ' || v_v90 || ' (R$ ' || private.sucesso_milhar(v_v90_valor) || ')' || E'\n' ||
    '⚠️ *Em risco:* ' || v_risco || ' (R$ ' || private.sucesso_milhar(v_risco_valor) || ')' || E'\n' ||
    '📅 *Encontros marcados nesta semana:* ' || coalesce(v_enc_semana, 0) || E'\n' ||
    '⏳ *Encontros atrasados:* ' || coalesce(v_enc_atras, 0) || E'\n' ||
    '⭐ *Nota média (90 dias):* ' ||
      case when v_nps_qtd > 0 then replace(v_nps_media::text, '.', ',') || ' (' || v_nps_qtd || ' ' || case when v_nps_qtd = 1 then 'resposta' else 'respostas' end || ')' else 'sem respostas ainda' end || E'\n' ||
    '🎤 *Sem depoimento:* ' || v_sem_dep || ' · 🤝 *Sem indicação:* ' || v_sem_ind || E'\n' ||
    '✅ *Renovaram:* ' || v_renovados || ' · ❌ *Não renovaram:* ' || v_perdidos ||
    E'\n\n❓ Qual cliente precisa de você primeiro nesta semana?'
  );
  return v_ativos;
end;
$$;
revoke all on function private.sucesso_resumo_semanal() from public, anon, authenticated;
