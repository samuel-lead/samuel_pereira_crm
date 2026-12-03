-- Samuel (03/12/26): além do aviso de 10 min, a SAAB passa a ter um ÚLTIMO AVISO
-- 5 minutos antes da troca de corretor (troca aos 20 min → aviso aos 15):
-- "se você não entrar em contato com o lead nos próximos 5 minutos, vai perder o lead".
-- O momento é sempre (minutos da troca - 5), então acompanha a configuração da empresa.
-- Sem link do WhatsApp do cliente (ver 20261206100000).

alter table public.lead_distribuicoes add column if not exists avisou_final_em timestamptz;

do $mig$
declare
  d text;
  ancora text := E'  end loop;\nend;';
  novo text;
begin
  d := pg_get_functiondef('private.processar_prazos_distribuicao()'::regprocedure);
  if position(ancora in d) = 0 or position('avisou_final_em' in d) > 0 then
    raise exception 'ancora não encontrada ou função já alterada';
  end if;
  novo := $blk$
    -- Último aviso: faltam 5 minutos pra troca.
    if v_troca is not null and v_troca > 5
       and (v_aviso is null or v_aviso < v_troca - 5)
       and r.avisou_final_em is null
       and now() >= r.atribuido_em + make_interval(mins => v_troca - 5) then
      update public.lead_distribuicoes set avisou_final_em = now() where id = r.id;

      perform private.chamar_enviar_push(
        r.usuario_id,
        'Últimos 5 minutos',
        v_nome_atual || ', se você não falar com ' || r.lead_nome || ' nos próximos 5 minutos, vai perder esse lead.',
        '/leads/' || r.lead_id
      );
      perform private.chamar_enviar_whatsapp(
        r.usuario_id,
        '🚨 *ÚLTIMO AVISO, ' || upper(v_nome_atual) || '!*' || E'\n\n' ||
        v_nome_atual || ', se você não entrar em contato com o lead nos próximos 5 minutos, você vai perder esse lead.' || E'\n\n' ||
        '👤 ' || r.lead_nome || E'\n' ||
        '🕐 Chegou há ' || (v_troca - 5) || ' minutos' || E'\n\n' ||
        '👉 Abra o lead no CRM pra falar com ele.'
      );
    end if;
$blk$;
  d := replace(d, ancora, novo || ancora);
  d := replace(d, 'd.id, d.org_id, d.usuario_id, d.lead_id, d.atribuido_em, d.avisou_em,',
                  'd.id, d.org_id, d.usuario_id, d.lead_id, d.atribuido_em, d.avisou_em, d.avisou_final_em,');
  if position('d.avisou_final_em' in d) = 0 then
    raise exception 'select não ajustado';
  end if;
  execute d;
end
$mig$;
