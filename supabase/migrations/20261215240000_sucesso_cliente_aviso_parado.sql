-- Sucesso do Cliente (Samuel, 15/12/26): aviso no WhatsApp do Samuel quando um cliente fica 5 dias
-- ou mais sem nenhuma movimentação/atualização. "Movimentação" = mudar de aba, editar qualquer
-- campo do card do cliente (status, engajamento, encontros, observação...) ou registrar uma
-- anotação/interação no lead. Avisa ao completar 5 dias e repete a cada 5 dias enquanto continuar
-- parado. Um aviso por dia (segunda a sexta, 9h de Brasília), em lista (até 15 clientes).
alter table public.leads add column if not exists sucesso_atualizado_em timestamptz;
alter table public.leads add column if not exists sucesso_aviso_parado_em timestamptz;

create or replace function private.sucesso_registrar_atualizacao()
returns trigger
language plpgsql
as $$
begin
  new.sucesso_atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists trg_sucesso_registrar_atualizacao on public.leads;
create trigger trg_sucesso_registrar_atualizacao
  before update of sucesso_etapa, sucesso_tambem_em, sucesso_encontros_feitos, sucesso_encontros_total,
    sucesso_status, sucesso_engajamento, sucesso_link_pasta, sucesso_depoimento, sucesso_indicacao,
    sucesso_renovacao, sucesso_observacao
  on public.leads
  for each row
  when (new.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c')
  execute function private.sucesso_registrar_atualizacao();

create or replace function private.sucesso_avisar_parados()
returns integer
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_qtd integer;
  v_lista text;
  v_ids uuid[];
begin
  with base as (
    select l.id, l.nome, l.sucesso_etapa, l.sucesso_aviso_parado_em,
           greatest(
             coalesce(l.sucesso_atualizado_em, '1970-01-01'::timestamptz),
             coalesce(l.sucesso_etapa_em, '1970-01-01'::timestamptz),
             coalesce((select max(i.ocorreu_em) from public.interacoes i where i.lead_id = l.id and i.excluido_em is null), '1970-01-01'::timestamptz),
             coalesce(l.vendido_em, '1970-01-01'::timestamptz)
           ) as ultima
    from public.leads l
    where l.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c'
      and l.status = 'vendido'
      and l.arquivado_em is null
  ),
  parados as (
    select * from base
    where ultima <= now() - interval '5 days'
      and (sucesso_aviso_parado_em is null
           or sucesso_aviso_parado_em < ultima
           or sucesso_aviso_parado_em <= now() - interval '5 days')
  ),
  ordenados as (
    select *, row_number() over (order by ultima) as pos from parados
  )
  select count(*),
         string_agg(
           '• *' || nome || '* — ' ||
           case coalesce(sucesso_etapa, 'onboarding')
             when 'onboarding' then 'Onboarding'
             when 'acompanhamento' then 'Acompanhamento'
             when 'renovacao' then 'Renovação'
             else 'Embaixador' end ||
           ' (' || floor(extract(epoch from (now() - ultima)) / 86400)::int || ' dias parado)',
           E'\n' order by ultima
         ) filter (where pos <= 15),
         array_agg(id)
  into v_qtd, v_lista, v_ids
  from ordenados;

  if v_qtd is null or v_qtd = 0 then
    return 0;
  end if;

  perform private.sucesso_avisar_samuel(
    '⏰ *CLIENTES SEM MOVIMENTAÇÃO*' || E'\n\n' ||
    '📊 *' || v_qtd || '* ' || case when v_qtd = 1 then 'cliente está' else 'clientes estão' end ||
    ' há 5 dias ou mais sem nenhuma atualização:' || E'\n\n' ||
    v_lista ||
    case when v_qtd > 15 then E'\n… e mais ' || (v_qtd - 15) || ' ' || case when v_qtd - 15 = 1 then 'cliente' else 'clientes' end else '' end ||
    E'\n\n❓ ' || case when v_qtd = 1 then 'O que você precisa fazer com ele?' else 'Qual deles você atualiza primeiro?' end
  );

  update public.leads set sucesso_aviso_parado_em = now() where id = any(v_ids);
  return v_qtd;
end;
$$;

revoke all on function private.sucesso_avisar_parados() from public, anon, authenticated;

select cron.schedule('sucesso-cliente-parados', '0 12 * * 1-5', 'select private.sucesso_avisar_parados()');
