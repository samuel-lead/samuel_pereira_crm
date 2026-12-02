-- Visão geral rápida (Samuel, 02/12/26): os números de cada usuário (SDR/corretor/admin)
-- saem de UMA consulta no banco, em vez de ~14 consultas por pessoa (com 12 usuários
-- eram mais de 150 por abertura da tela — a SAAB chegava a 20 segundos).
-- É a mesma lógica de calcularMetricas() em painel/lib/metricas.ts, filtro por filtro:
-- se mudar uma regra lá, mude aqui também (e vice-versa).
-- SECURITY INVOKER (padrão): as regras de visibilidade (RLS) continuam valendo — o
-- corretor da SAAB só "enxerga" os próprios leads, então só vê os próprios números.
create or replace function public.metricas_por_usuario(
  p_org uuid,
  p_inicio timestamptz,
  p_fim timestamptz,
  p_limite_devidas timestamptz,
  p_apenas_declarados boolean,
  p_usuarios uuid[]
)
returns table (
  usuario_id uuid,
  leads_declarados int,
  leads_trabalhados int,
  ligacoes int,
  ligacoes_atendidas int,
  reunioes_marcadas int,
  reunioes_marcadas_lead_novo int,
  reunioes_reagendadas int,
  reunioes_realizadas int,
  reunioes_devidas int,
  reunioes_com_pitch int,
  propostas int,
  no_show int,
  vendas int,
  faturamento numeric,
  receita numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  with u as (
    select unnest(p_usuarios) as id
  ),
  -- Leads que a pessoa "declarou" no período (responsável atual; fora Farming e funis especiais).
  decl as (
    select l.responsavel_id as uid, l.id as lead_id
    from leads l
    where l.org_id = p_org
      and l.responsavel_id = any (p_usuarios)
      and l.arquivado_em is null
      and (l.nivel_ordem <> 9 or l.motivo_base <> 'farming')
      and l.funil is null
      and l.declarado_em >= p_inicio and l.declarado_em < p_fim
  ),
  -- Leads dela com reunião marcada OU com a call dentro do período (carry-forward).
  reu_leads as (
    select l.responsavel_id as uid, r.lead_id
    from reunioes r
    join leads l on l.id = r.lead_id
    where r.org_id = p_org
      and l.responsavel_id = any (p_usuarios)
      and l.arquivado_em is null
      and ((r.marcada_em >= p_inicio and r.marcada_em < p_fim)
        or (r.agendada_para >= p_inicio and r.agendada_para < p_fim))
  ),
  trab as (
    select uid, lead_id from decl
    union
    select uid, lead_id from reu_leads where not p_apenas_declarados
  ),
  trab_n as (select uid, count(*)::int as n from trab group by uid),
  decl_n as (select uid, count(*)::int as n from decl group by uid),
  -- Ligações (quem discou), só de lead não arquivado.
  lig as (
    select i.usuario_id as uid,
           count(*)::int as ligacoes,
           (count(*) filter (where i.atendida = true))::int as atendidas
    from interacoes i
    join leads l on l.id = i.lead_id
    where i.org_id = p_org
      and i.usuario_id = any (p_usuarios)
      and i.tipo = 'ligacao'
      and i.excluido_em is null
      and l.arquivado_em is null
      and i.ocorreu_em >= p_inicio and i.ocorreu_em < p_fim
    group by i.usuario_id
  ),
  -- Reuniões de quem MARCOU (reunioes.usuario_id), de lead não arquivado.
  reu as (
    select r.usuario_id as uid,
      (count(*) filter (where r.reagendada = false
                          and r.marcada_em >= p_inicio and r.marcada_em < p_fim))::int as marcadas,
      (count(*) filter (where r.reagendada = false
                          and r.marcada_em >= p_inicio and r.marcada_em < p_fim
                          and l.declarado_em >= p_inicio and l.declarado_em < p_fim))::int as marcadas_novo,
      (count(*) filter (where r.reagendada = true
                          and r.marcada_em >= p_inicio and r.marcada_em < p_fim))::int as reagendadas,
      (count(*) filter (where r.status = 'realizada'
                          and r.agendada_para >= p_inicio and r.agendada_para < p_fim))::int as realizadas,
      (count(*) filter (where r.status <> 'cancelada'
                          and r.agendada_para >= p_inicio and r.agendada_para < p_limite_devidas))::int as devidas,
      (count(*) filter (where r.status = 'realizada'
                          and (l.proposta_valor is not null or l.status = 'vendido')
                          and r.agendada_para >= p_inicio and r.agendada_para < p_fim))::int as com_pitch,
      (count(*) filter (where r.status = 'nao_compareceu'
                          and r.agendada_para >= p_inicio and r.agendada_para < p_limite_devidas))::int as no_show
    from reunioes r
    join leads l on l.id = r.lead_id
    where r.org_id = p_org
      and r.usuario_id = any (p_usuarios)
      and l.arquivado_em is null
    group by r.usuario_id
  ),
  -- Propostas enviadas no período (lead hoje em Follow/Oportunidades, sem ser Repescagem futura).
  prop as (
    select l.responsavel_id as uid, count(*)::int as n
    from leads l
    where l.org_id = p_org
      and l.responsavel_id = any (p_usuarios)
      and l.arquivado_em is null
      and l.nivel_ordem in (7, 8)
      and l.oportunidade_futura = false
      and l.proposta_enviada_em is not null
      and l.proposta_enviada_em >= p_inicio and l.proposta_enviada_em < p_fim
    group by l.responsavel_id
  ),
  -- Vendas: reunião (de quem marcou) que virou venda dentro do período.
  vend as (
    select r.usuario_id as uid,
           count(*)::int as vendas,
           coalesce(sum(coalesce(l.valor_venda, 0)), 0) as faturamento
    from reunioes r
    join leads l on l.id = r.lead_id
    where r.org_id = p_org
      and r.usuario_id = any (p_usuarios)
      and r.resultado = 'vendeu'
      and l.status = 'vendido'
      and l.arquivado_em is null
      and l.vendido_em >= p_inicio and l.vendido_em < p_fim
    group by r.usuario_id
  ),
  -- Receita: dinheiro recebido no período das vendas que a pessoa fechou (qualquer data da venda).
  vend_leads as (
    select distinct r.usuario_id as uid, r.lead_id
    from reunioes r
    join leads l on l.id = r.lead_id
    where r.org_id = p_org
      and r.usuario_id = any (p_usuarios)
      and r.resultado = 'vendeu'
      and l.status = 'vendido'
      and l.arquivado_em is null
  ),
  rec as (
    select vl.uid, coalesce(sum(vr.valor), 0) as receita
    from vend_leads vl
    join venda_recebimentos vr on vr.lead_id = vl.lead_id
    where vr.excluido_em is null
      and vr.venda_extra_id is null
      and vr.recebido_em >= p_inicio and vr.recebido_em < p_fim
    group by vl.uid
  )
  select
    u.id,
    coalesce(decl_n.n, 0),
    coalesce(trab_n.n, 0),
    coalesce(lig.ligacoes, 0),
    coalesce(lig.atendidas, 0),
    coalesce(reu.marcadas, 0),
    coalesce(reu.marcadas_novo, 0),
    coalesce(reu.reagendadas, 0),
    coalesce(reu.realizadas, 0),
    coalesce(reu.devidas, 0),
    coalesce(reu.com_pitch, 0),
    coalesce(prop.n, 0),
    coalesce(reu.no_show, 0),
    coalesce(vend.vendas, 0),
    coalesce(vend.faturamento, 0),
    coalesce(rec.receita, 0)
  from u
  left join decl_n on decl_n.uid = u.id
  left join trab_n on trab_n.uid = u.id
  left join lig on lig.uid = u.id
  left join reu on reu.uid = u.id
  left join prop on prop.uid = u.id
  left join vend on vend.uid = u.id
  left join rec on rec.uid = u.id
$$;

grant execute on function public.metricas_por_usuario(uuid, timestamptz, timestamptz, timestamptz, boolean, uuid[])
  to authenticated;
