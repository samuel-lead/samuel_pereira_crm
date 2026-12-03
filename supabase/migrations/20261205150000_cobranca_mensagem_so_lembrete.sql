-- Samuel (03/12/26): mensagem do lembrete de 2 em 2 min fica só "Lembrete", sem "não é lead novo",
-- sem instrução do botão e sem link do CRM — só o link do WhatsApp do lead. O clique em
-- "Vou falar com o lead agora" é feito dentro do CRM.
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
  v_minutos int;
  v_qualif text;
  v_chegou text;
begin
  select nome, telefone_e164, declarado_em, qualificacao_formulario, responsavel_id
    into l from public.leads where id = p_lead_id;
  select initcap(split_part(trim(u.nome), ' ', 1)) into v_nome from public.usuarios u where u.id = l.responsavel_id;
  v_zap := regexp_replace(coalesce(l.telefone_e164, ''), '\D', '', 'g');
  v_minutos := greatest(1, floor(extract(epoch from (now() - l.declarado_em)) / 60)::int);
  v_qualif := case l.qualificacao_formulario
    when 'super_qualificado' then E'⭐ Super qualificado\n'
    when 'qualificado' then E'✅ Qualificado\n'
    when 'desqualificado' then E'❌ Desqualificado\n'
    else '' end;
  v_chegou := case
    when (l.declarado_em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date
      then 'hoje às ' || to_char(l.declarado_em at time zone 'America/Sao_Paulo', 'HH24:MI')
    else to_char(l.declarado_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
  end;
  return '🔁 *LEMBRETE*' || E'\n\n' ||
         v_nome || ', você ainda não falou com esse lead.' || E'\n\n' ||
         v_qualif ||
         '👤 ' || l.nome || E'\n' ||
         '📱 ' || coalesce(l.telefone_e164, '') || E'\n' ||
         '🕐 Chegou ' || v_chegou || ' (há ' || v_minutos || ' min)' || E'\n' ||
         '🔔 Lembrete nº ' || p_numero || ' — repete a cada 2 min até você atender' || E'\n\n' ||
         '💬 Falar no WhatsApp: https://wa.me/' || v_zap;
end;
$$;
