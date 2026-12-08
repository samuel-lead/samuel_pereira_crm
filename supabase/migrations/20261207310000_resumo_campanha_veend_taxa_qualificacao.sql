-- Samuel (07/12/26): o resumo diário da campanha Veend ganha a TAXA DE QUALIFICAÇÃO,
-- no dia e no total: (super qualificados + qualificados) ÷ leads que chegaram.
-- Mesmo padrão da mensagem de antes, só uma linha nova em cada bloco.
create or replace function private.taxa_qualificacao_texto(p_qualificados int, p_total int)
returns text
language sql
immutable
as $$
  select case
    when coalesce(p_total, 0) = 0 then '—'
    else regexp_replace(replace(round(100.0 * p_qualificados / p_total, 1)::text, '.', ','), ',0$', '') || '%'
  end;
$$;

create or replace function private.resumo_diario_campanha_veend()
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c_destinos constant uuid[] := array[
    '31f5b5d4-b3f0-4de3-82c1-2473800613bc'::uuid,  -- Samuel
    '97425a0d-4bcc-4509-9b62-c0fe421b4a1b'::uuid   -- Danilo
  ];
  c_org_veend constant uuid := '1cc080fd-055d-4f8b-950c-7537cf4f0064';
  v_destino uuid;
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
  where isca_id = v_isca
    and arquivado_em is null;

  select
    count(*),
    count(*) filter (where qualificacao_formulario = 'super_qualificado'),
    count(*) filter (where qualificacao_formulario = 'qualificado'),
    count(*) filter (where qualificacao_formulario = 'desqualificado')
  into h_total, h_super, h_qual, h_desq
  from public.leads
  where isca_id = v_isca
    and arquivado_em is null
    and (created_at at time zone 'America/Sao_Paulo')::date = v_hoje;

  v_msg :=
    E'📊 *RESUMO DA CAMPANHA VEEND*\n\n'
    || E'📅 *Hoje (' || to_char(v_hoje, 'DD/MM') || E')*\n'
    || E'👥 Leads que chegaram: *' || h_total || E'*\n'
    || E'🟣 Super qualificados: *' || h_super || E'*\n'
    || E'🟢 Qualificados: *' || h_qual || E'*\n'
    || E'⚪ Desqualificados: *' || h_desq || E'*\n'
    || E'🎯 Taxa de qualificação: *' || private.taxa_qualificacao_texto(h_super + h_qual, h_total) || E'*\n\n'
    || E'📈 *Total desde o início' || coalesce(' (' || to_char(v_inicio, 'DD/MM') || ')', '') || E'*\n'
    || E'👥 Leads que chegaram: *' || t_total || E'*\n'
    || E'🟣 Super qualificados: *' || t_super || E'*\n'
    || E'🟢 Qualificados: *' || t_qual || E'*\n'
    || E'⚪ Desqualificados: *' || t_desq || E'*\n'
    || E'🎯 Taxa de qualificação: *' || private.taxa_qualificacao_texto(t_super + t_qual, t_total) || '*';

  foreach v_destino in array c_destinos loop
    perform private.chamar_enviar_whatsapp(v_destino, v_msg);
  end loop;
end;
$function$;
