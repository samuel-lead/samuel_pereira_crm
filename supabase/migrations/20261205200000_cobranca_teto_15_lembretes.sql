-- Samuel (03/12/26): teto de lembretes por lead cai de 30 para 15 (30 minutos), pra reduzir risco de bloqueio do chip.
create or replace function private.processar_avisos_agendados(p_lead_chegada uuid default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_resp text;
  v_msg text;
begin
  if p_lead_chegada is null and not pg_try_advisory_xact_lock(hashtext('processar_avisos_agendados')) then
    return;
  end if;

  -- "Lead novo" (chegada).
  for r in
    select a.id, a.usuario_id, a.enviar_em,
           l.nome, l.origem, l.declarado_em, l.telefone_e164, l.qualificacao_formulario, l.responsavel_id
      from public.avisos_lead_agendados a
      join public.leads l on l.id = a.lead_id
     where a.enviado_em is null and a.cancelado_em is null and a.tipo = 'chegou'
       and (
         (p_lead_chegada is not null and a.lead_id = p_lead_chegada)
         or (p_lead_chegada is null and a.enviar_em <= now())
       )
     order by a.enviar_em
       for update of a skip locked
  loop
    if p_lead_chegada is null and r.enviar_em < now() - interval '1 hour' then
      update public.avisos_lead_agendados set cancelado_em = now(), motivo = 'atrasado' where id = r.id;
      continue;
    end if;
    select initcap(split_part(trim(u.nome), ' ', 1)) into v_resp from public.usuarios u where u.id = r.responsavel_id;
    v_msg := private.formatar_lembrete_lead(
      '🆕', 'Lead novo', r.nome, r.origem, r.declarado_em, r.telefone_e164,
      case when v_resp is not null then '🧑‍💼 Responsável: ' || v_resp end,
      r.qualificacao_formulario);
    update public.avisos_lead_agendados set enviado_em = now() where id = r.id;
    perform private.chamar_enviar_whatsapp(r.usuario_id, v_msg);
  end loop;

  if p_lead_chegada is not null then
    return;
  end if;

  -- Cobrança só é enviada entre 9h e 22h (Brasília); de madrugada fica quieta.
  if extract(hour from (now() at time zone 'America/Sao_Paulo')) not between 9 and 21 then
    return;
  end if;

  -- Cobrança: a cada 2 minutos, até o responsável confirmar o atendimento.
  -- Para sozinha quando: ele clica no botão, registra ligação/anotação, o lead sai
  -- de "novo", é arquivado/passado pra outro — ou depois de 30 avisos (1 hora).
  for r in
    select l.id as lead_id, l.org_id, l.nome, l.telefone_e164, l.declarado_em,
           l.qualificacao_formulario, l.responsavel_id, c.enviados
      from public.leads l
      join public.iscas i on i.id = l.isca_id
      cross join lateral (
        select count(*)::int as enviados, max(a.enviado_em) as ultimo
          from public.avisos_lead_agendados a where a.lead_id = l.id and a.tipo = 'cobranca'
      ) c
     where i.lembretes_responsavel
       and l.atendimento_rapido
       and l.primeiro_contato_em is null
       and l.responsavel_id is not null
       and l.arquivado_em is null and l.status = 'ativo' and l.nivel_ordem = 0
       and l.created_at >= coalesce(i.lembretes_desde, 'infinity'::timestamptz)
       and c.enviados < 15
       and now() >= coalesce(c.ultimo, l.created_at) + interval '1 minute 50 seconds'
       and not exists (
         select 1 from public.interacoes it
          where it.lead_id = l.id and it.excluido_em is null
            and it.ocorreu_em >= l.created_at
            and it.conteudo not like 'Respostas do formulário%')
  loop
    v_msg := private.montar_cobranca_lead(r.lead_id, r.enviados + 1);
    insert into public.avisos_lead_agendados (org_id, usuario_id, lead_id, tipo, enviar_em, enviado_em)
    values (r.org_id, r.responsavel_id, r.lead_id, 'cobranca', now(), now());
    perform private.chamar_enviar_whatsapp(r.responsavel_id, v_msg);
  end loop;
end;
$$;
