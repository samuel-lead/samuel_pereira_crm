-- Sucesso do Cliente (Samuel, 16/12/26): o que faltava pra ficar profissional.
--  * Próximo passo e data do próximo contato por cliente (+ aviso diário dos contatos do dia)
--  * Motivo de quem não renovou, e registro de renovação (novo ciclo da jornada)
--  * Aviso de renovação com 90 e 60 dias de antecedência (o de 30 dias já existe: vai pra aba Renovação)
--  * Resumo semanal da carteira no WhatsApp (segunda, 9h de Brasília)
alter table public.leads add column if not exists sucesso_proximo_passo text;
alter table public.leads add column if not exists sucesso_proximo_contato date;
alter table public.leads add column if not exists sucesso_motivo_perda text;
alter table public.leads add column if not exists sucesso_renovacoes integer not null default 0;
alter table public.leads add column if not exists sucesso_aviso_renov_marco integer;

-- Mexer em qualquer campo do card conta como movimentação (pro aviso de 5 dias parado).
drop trigger if exists trg_sucesso_registrar_atualizacao on public.leads;
create trigger trg_sucesso_registrar_atualizacao
  before update of sucesso_etapa, sucesso_tambem_em, sucesso_encontros_feitos, sucesso_encontros_total,
    sucesso_status, sucesso_engajamento, sucesso_link_pasta, sucesso_depoimento, sucesso_indicacao,
    sucesso_renovacao, sucesso_observacao, sucesso_proximo_passo, sucesso_proximo_contato, sucesso_motivo_perda
  on public.leads
  for each row
  when (new.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c')
  execute function private.sucesso_registrar_atualizacao();

-- Quando o cliente muda de aba, já sugere o próximo passo (só se não tem um contato futuro marcado).
create or replace function private.sucesso_proximo_passo_por_etapa()
returns trigger
language plpgsql
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if new.sucesso_etapa is not distinct from old.sucesso_etapa then
    return new;
  end if;
  if new.sucesso_proximo_contato is not null and new.sucesso_proximo_contato >= v_hoje then
    return new;
  end if;
  if new.sucesso_etapa = 'renovacao' then
    new.sucesso_proximo_passo := 'Conversar sobre a renovação';
    new.sucesso_proximo_contato := v_hoje + 3;
  elsif new.sucesso_etapa = 'fidelizacao' then
    new.sucesso_proximo_passo := 'Pedir depoimento e indicação';
    new.sucesso_proximo_contato := v_hoje + 7;
  elsif new.sucesso_etapa = 'acompanhamento' then
    new.sucesso_proximo_passo := 'Marcar o próximo encontro';
    new.sucesso_proximo_contato := v_hoje + 7;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sucesso_proximo_passo_por_etapa on public.leads;
create trigger trg_sucesso_proximo_passo_por_etapa
  before update of sucesso_etapa on public.leads
  for each row
  when (new.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c' and new.status = 'vendido')
  execute function private.sucesso_proximo_passo_por_etapa();

-- ---------------------------------------------------------------- registrar renovação
-- Cliente renovou: abre um NOVO CICLO da jornada (o histórico do ciclo anterior fica), muda o
-- prazo, volta pra aba Acompanhamento e zera os avisos de renovação.
create or replace function public.sucesso_registrar_renovacao(p_lead uuid, p_novo_prazo date)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  l public.leads%rowtype;
  j public.sucesso_jornadas%rowtype;
  m public.sucesso_modelos%rowtype;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_inicio date;
  v_ordem integer;
  v_item jsonb;
  v_data date;
begin
  select * into l from public.leads where id = p_lead and status = 'vendido';
  if not found or l.org_id <> private.current_org_id() or not private.eh_admin() then
    raise exception 'Sem permissão';
  end if;
  v_inicio := greatest(coalesce(l.sucesso_prazo_final, v_hoje), v_hoje - 30);
  if p_novo_prazo is null or p_novo_prazo <= v_inicio then
    raise exception 'O novo prazo precisa ser depois do prazo atual';
  end if;

  update public.leads
  set sucesso_prazo_final = p_novo_prazo,
      sucesso_etapa = 'acompanhamento',
      sucesso_etapa_em = now(),
      sucesso_tambem_em = array_remove(sucesso_tambem_em, 'acompanhamento'),
      sucesso_renovacao = 'nao_iniciada',
      sucesso_renovacoes = sucesso_renovacoes + 1,
      sucesso_renovacao_auto_em = null,
      sucesso_aviso_renov_marco = null,
      sucesso_motivo_perda = null,
      sucesso_encontros_feitos = 0,
      sucesso_encontros_total = null
  where id = p_lead;

  select * into j from public.sucesso_jornadas where lead_id = p_lead;
  if not found then
    perform private.sucesso_gerar_jornada(p_lead);
    return;
  end if;

  select * into m from public.sucesso_modelos where id = j.modelo_id;
  update public.sucesso_jornadas
  set inicio = v_inicio, fim = p_novo_prazo, atualizado_em = now(),
      fases = coalesce(m.fases, j.fases)
  where lead_id = p_lead;

  select coalesce(max(ordem), 0) into v_ordem from public.sucesso_jornada_itens where lead_id = p_lead;
  v_ordem := v_ordem + 1;
  insert into public.sucesso_jornada_itens
    (org_id, usuario_id, lead_id, ordem, tipo, titulo, objetivo, data_prevista, status, concluido_em)
  values
    (l.org_id, l.responsavel_id, l.id, v_ordem, 'marco', 'Renovação confirmada',
     'Mais um ciclo de acompanhamento começa.', v_hoje, 'feito', now());
  v_ordem := v_ordem + 1;
  insert into public.sucesso_jornada_itens
    (org_id, usuario_id, lead_id, ordem, tipo, titulo, objetivo, data_prevista, status)
  values
    (l.org_id, l.responsavel_id, l.id, v_ordem, 'encontro', 'Alinhamento do novo ciclo',
     'Rever os resultados do ciclo anterior e combinar a meta do próximo.', v_hoje + 7, 'pendente');

  if m.id is not null then
    for v_item in select value from jsonb_array_elements(m.itens) loop
      if (v_item ->> 'pct')::numeric < 15 then
        continue;
      end if;
      v_ordem := v_ordem + 1;
      v_data := v_inicio + round(((v_item ->> 'pct')::numeric / 100) * (p_novo_prazo - v_inicio))::integer;
      insert into public.sucesso_jornada_itens
        (org_id, usuario_id, lead_id, ordem, tipo, titulo, objetivo, data_prevista, status)
      values
        (l.org_id, l.responsavel_id, l.id, v_ordem, v_item ->> 'tipo', v_item ->> 'titulo', v_item ->> 'objetivo',
         greatest(v_data, v_hoje + 7), 'pendente');
    end loop;
  end if;
end;
$$;
revoke all on function public.sucesso_registrar_renovacao(uuid, date) from public, anon;
grant execute on function public.sucesso_registrar_renovacao(uuid, date) to authenticated;

-- Criar a jornada na mão (cliente que ficou sem, ex.: recorrência).
create or replace function public.sucesso_criar_jornada(p_lead uuid)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.leads where id = p_lead;
  if v_org is null or v_org <> private.current_org_id() or not private.eh_admin() then
    raise exception 'Sem permissão';
  end if;
  perform private.sucesso_gerar_jornada(p_lead);
end;
$$;
revoke all on function public.sucesso_criar_jornada(uuid) from public, anon;
grant execute on function public.sucesso_criar_jornada(uuid) to authenticated;

-- ---------------------------------------------------------------- aviso: renovação em 90 e 60 dias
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
           case when valor_venda is not null then ' · R$ ' || to_char(valor_venda, 'FM999G999G990') else '' end,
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

-- ---------------------------------------------------------------- aviso diário: contatos e encontros do dia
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
         ) filter (where true)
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
    and i.tipo = 'encontro' and i.status = 'pendente' and i.data_prevista = v_hoje;

  if coalesce(v_qc, 0) = 0 and coalesce(v_qe, 0) = 0 then
    return 0;
  end if;

  v_msg := '☀️ *CLIENTES — AGENDA DE HOJE*';
  if coalesce(v_qe, 0) > 0 then
    v_msg := v_msg || E'\n\n📅 *Encontros previstos hoje:*' || E'\n' || v_le;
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

-- ---------------------------------------------------------------- resumo semanal da carteira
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
    and i.tipo = 'encontro' and i.status = 'pendente';

  select round(avg(nota), 1), count(*) into v_nps_media, v_nps_qtd
  from public.sucesso_nps
  where org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c' and criado_em > now() - interval '90 days';

  perform private.sucesso_avisar_samuel(
    '📊 *RESUMO SEMANAL DA CARTEIRA*' || E'\n\n' ||
    '👥 *Clientes ativos:* ' || v_ativos || E'\n' ||
    '🚀 *Onboarding:* ' || v_onb || ' · *Acompanhamento:* ' || v_acomp || E'\n' ||
    '🔄 *Renovação:* ' || v_renov || ' · *Embaixador:* ' || v_emb || E'\n\n' ||
    '🗓️ *Vencem em 90 dias:* ' || v_v90 || ' (R$ ' || to_char(v_v90_valor, 'FM999G999G990') || ')' || E'\n' ||
    '⚠️ *Em risco:* ' || v_risco || ' (R$ ' || to_char(v_risco_valor, 'FM999G999G990') || ')' || E'\n' ||
    '📅 *Encontros nesta semana:* ' || coalesce(v_enc_semana, 0) || E'\n' ||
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

select cron.schedule('sucesso-cliente-agenda-do-dia', '5 12 * * 1-5', 'select private.sucesso_avisar_agenda_do_dia()');
select cron.schedule('sucesso-cliente-renovacoes-90-60', '10 12 * * 1-5', 'select private.sucesso_avisar_renovacoes()');
select cron.schedule('sucesso-cliente-resumo-semanal', '15 12 * * 1', 'select private.sucesso_resumo_semanal()');
