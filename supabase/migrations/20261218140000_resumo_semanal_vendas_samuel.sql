-- Samuel (18/12/26): toda sexta, 20h (Brasília), um resumo da semana no WhatsApp dele com SÓ três
-- números: quantidade de vendas, faturamento e receita. Mesma conta do "Resumo do dia — comercial"
-- (enviar_resumo_comercial_samuel), só que da segunda-feira até o momento do envio:
--   vendas       = vendas feitas na semana (venda principal + vendas extras de cliente antigo)
--   faturamento  = soma do valor dessas vendas
--   receita      = dinheiro que entrou na semana (pagamentos recebidos), de qualquer venda
-- pg_cron roda em UTC: sexta 23h UTC = sexta 20h em Brasília.

create or replace function private.montar_resumo_semanal_vendas_samuel()
returns text
language plpgsql
security definer
set search_path to 'public', 'private'
as $function$
declare
  v_org constant uuid := 'a26cfaff-8e96-4300-87c2-8fc527ef755c';
  v_ini timestamptz := date_trunc('week', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  v_fim timestamptz := now();
  v_de text := to_char(date_trunc('week', now() at time zone 'America/Sao_Paulo'), 'DD/MM');
  v_ate text := to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM');
  v_vendas int;
  v_fat numeric;
  v_extras int;
  v_fat_extras numeric;
  v_rec numeric;
  fmt_moeda constant text := 'FM999,999,990.00';
begin
  select count(*), coalesce(sum(valor_venda), 0) into v_vendas, v_fat
  from leads
  where org_id = v_org and arquivado_em is null and status = 'vendido'
    and vendido_em >= v_ini and vendido_em <= v_fim;

  select count(*), coalesce(sum(e.valor_venda), 0) into v_extras, v_fat_extras
  from lead_vendas_extras e join leads l on l.id = e.lead_id
  where e.org_id = v_org and e.excluido_em is null and l.arquivado_em is null and l.status = 'vendido'
    and e.vendido_em >= v_ini and e.vendido_em <= v_fim;

  select coalesce(sum(r.valor), 0) into v_rec
  from venda_recebimentos r join leads l on l.id = r.lead_id
  where r.org_id = v_org and r.excluido_em is null and l.arquivado_em is null and l.status = 'vendido'
    and r.recebido_em >= v_ini and r.recebido_em <= v_fim;

  return '📊 *RESUMO DA SEMANA — VENDAS*' || E'\n' ||
         '🗓️ ' || v_de || ' a ' || v_ate || E'\n\n' ||
         '💰 Vendas: ' || (v_vendas + v_extras) || E'\n' ||
         '💵 Faturamento: R$ ' || translate(to_char(v_fat + v_fat_extras, fmt_moeda), ',.', '.,') || E'\n' ||
         '🧾 Receita: R$ ' || translate(to_char(v_rec, fmt_moeda), ',.', '.,');
end;
$function$;

create or replace function private.enviar_resumo_semanal_vendas_samuel()
returns void
language plpgsql
security definer
set search_path to 'public', 'private'
as $function$
begin
  perform private.chamar_enviar_whatsapp(
    '31f5b5d4-b3f0-4de3-82c1-2473800613bc'::uuid,
    private.montar_resumo_semanal_vendas_samuel()
  );
end;
$function$;

-- Fica na área privada (ninguém de fora do banco consegue disparar a mensagem).
revoke all on function private.montar_resumo_semanal_vendas_samuel() from public, anon, authenticated;
revoke all on function private.enviar_resumo_semanal_vendas_samuel() from public, anon, authenticated;

select cron.schedule('resumo-semanal-vendas-samuel', '0 23 * * 5', $cmd$select private.enviar_resumo_semanal_vendas_samuel()$cmd$);
