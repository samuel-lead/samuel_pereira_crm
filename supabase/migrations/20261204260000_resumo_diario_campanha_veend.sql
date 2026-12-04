-- Samuel (04/12/26): todo dia às 20h (Brasília) ele recebe no WhatsApp o resumo da
-- campanha de tráfego da Veend (formulário "campanha-veend"): quantos leads
-- chegaram, quantos super qualificados / qualificados / desqualificados —
-- primeiro o total do dia, depois o total desde o início da campanha.
-- Só números, sem nomes. Brasília não tem horário de verão: 20h = 23h UTC.

create or replace function private.resumo_diario_campanha_veend()
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  c_samuel constant uuid := '31f5b5d4-b3f0-4de3-82c1-2473800613bc';
  c_org_veend constant uuid := '1cc080fd-055d-4f8b-950c-7537cf4f0064';
  v_isca uuid;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_inicio date;
  h_total int; h_super int; h_qual int; h_desq int;
  t_total int; t_super int; t_qual int; t_desq int;
  v_msg text;
begin
  select id into v_isca from public.iscas where slug = 'campanha-veend' and org_id = c_org_veend limit 1;
  if v_isca is null then
    return;
  end if;

  select
    count(*),
    count(*) filter (where qualificacao_formulario = 'super_qualificado'),
    count(*) filter (where qualificacao_formulario = 'qualificado'),
    count(*) filter (where qualificacao_formulario = 'desqualificado'),
    min((created_at at time zone 'America/Sao_Paulo')::date)
  into t_total, t_super, t_qual, t_desq, v_inicio
  from public.leads
  where isca_id = v_isca;

  select
    count(*),
    count(*) filter (where qualificacao_formulario = 'super_qualificado'),
    count(*) filter (where qualificacao_formulario = 'qualificado'),
    count(*) filter (where qualificacao_formulario = 'desqualificado')
  into h_total, h_super, h_qual, h_desq
  from public.leads
  where isca_id = v_isca
    and (created_at at time zone 'America/Sao_Paulo')::date = v_hoje;

  v_msg :=
    E'📊 *RESUMO DA CAMPANHA VEEND*\n\n'
    || E'📅 *Hoje (' || to_char(v_hoje, 'DD/MM') || E')*\n'
    || E'👥 Leads que chegaram: *' || h_total || E'*\n'
    || E'🟣 Super qualificados: *' || h_super || E'*\n'
    || E'🟢 Qualificados: *' || h_qual || E'*\n'
    || E'⚪ Desqualificados: *' || h_desq || E'*\n\n'
    || E'📈 *Total desde o início' || coalesce(' (' || to_char(v_inicio, 'DD/MM') || ')', '') || E'*\n'
    || E'👥 Leads que chegaram: *' || t_total || E'*\n'
    || E'🟣 Super qualificados: *' || t_super || E'*\n'
    || E'🟢 Qualificados: *' || t_qual || E'*\n'
    || E'⚪ Desqualificados: *' || t_desq || '*';

  perform private.chamar_enviar_whatsapp(c_samuel, v_msg);
end;
$$;

revoke all on function private.resumo_diario_campanha_veend() from public, anon, authenticated;

select cron.schedule(
  'resumo-diario-campanha-veend',
  '0 23 * * *',
  $job$ select private.resumo_diario_campanha_veend(); $job$
);
