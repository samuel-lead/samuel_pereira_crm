-- Samuel (03/12/26): lembrete mostra "Ele é qualificado ⬇️" logo abaixo da frase, em vez da linha "✅ Qualificado".
create or replace function private.montar_cobranca_lead(p_lead_id uuid, p_numero int)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  l record;
  v_nome text;
  v_zap text;
  v_qualif text;
  v_chegou text;
begin
  select nome, telefone_e164, declarado_em, qualificacao_formulario, responsavel_id
    into l from public.leads where id = p_lead_id;
  select initcap(split_part(trim(u.nome), ' ', 1)) into v_nome from public.usuarios u where u.id = l.responsavel_id;
  v_zap := regexp_replace(coalesce(l.telefone_e164, ''), '\D', '', 'g');
  v_qualif := case l.qualificacao_formulario
    when 'super_qualificado' then 'Ele é *super qualificado* ⬇️'
    when 'qualificado' then 'Ele é *qualificado* ⬇️'
    when 'desqualificado' then 'Ele é *desqualificado* ⬇️'
    else '⬇️' end;
  v_chegou := case
    when (l.declarado_em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date
      then 'hoje às ' || to_char(l.declarado_em at time zone 'America/Sao_Paulo', 'HH24:MI')
    else to_char(l.declarado_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
  end;
  return '🔁 *LEMBRETE*' || E'\n\n' ||
         v_nome || ', você ainda não falou com esse lead.' || E'\n' ||
         v_qualif || E'\n\n' ||
         '👤 ' || l.nome || E'\n' ||
         '📱 ' || coalesce(l.telefone_e164, '') || E'\n' ||
         '🕐 Chegou ' || v_chegou || E'\n' ||
         '🔔 Lembrete nº ' || p_numero || E'\n' ||
         '💬 WhatsApp: https://wa.me/' || v_zap;
end;
$$;
