-- Sucesso do Cliente (Samuel, 15/12/26): avisos no WhatsApp do Samuel (só dele) sobre os clientes
-- da aba: reunião marcada, cliente movido pra Renovação, engajamento alto e cliente em risco.
-- Formato: emoji + *negrito* + linhas separadas. Erro de WhatsApp nunca trava a ação do usuário.

create or replace function private.sucesso_avisar_samuel(p_mensagem text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform private.chamar_enviar_whatsapp('31f5b5d4-b3f0-4de3-82c1-2473800613bc', p_mensagem);
  exception when others then
    null;
  end;
end;
$$;

create or replace function private.sucesso_msg_renovacao(p_nome text, p_produto text, p_prazo date)
returns text
language sql
stable
set search_path = public
as $$
  select '🔄 *CLIENTE PERTO DE RENOVAR*' || E'\n\n' ||
         '👤 *' || p_nome || '*' || E'\n' ||
         '📦 ' || coalesce(p_produto, '—') ||
         case when p_prazo is not null then
           E'\n⏳ Prazo final: *' || to_char(p_prazo, 'DD/MM/YYYY') || '* (' ||
           case
             when p_prazo - (now() at time zone 'America/Sao_Paulo')::date < 0 then 'venceu há ' || abs(p_prazo - (now() at time zone 'America/Sao_Paulo')::date) || ' dias'
             when p_prazo - (now() at time zone 'America/Sao_Paulo')::date = 0 then 'vence hoje'
             when p_prazo - (now() at time zone 'America/Sao_Paulo')::date = 1 then 'falta 1 dia'
             else 'faltam ' || (p_prazo - (now() at time zone 'America/Sao_Paulo')::date) || ' dias'
           end || ')'
         else '' end
$$;

create or replace function private.sucesso_avisos_cliente()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if new.org_id <> 'a26cfaff-8e96-4300-87c2-8fc527ef755c' or new.status is distinct from 'vendido' or new.arquivado_em is not null then
    return new;
  end if;
  -- A ida automática pra Renovação (cron) manda um aviso só, agrupado; aqui fica quieto nesse caso.
  if coalesce(current_setting('app.sucesso_silencioso', true), '') = '1' then
    return new;
  end if;

  if new.sucesso_etapa = 'renovacao' and old.sucesso_etapa is distinct from 'renovacao' then
    perform private.sucesso_avisar_samuel(private.sucesso_msg_renovacao(new.nome, new.produto, new.sucesso_prazo_final));
  end if;

  if new.sucesso_engajamento = 'alto' and old.sucesso_engajamento is distinct from 'alto' then
    perform private.sucesso_avisar_samuel(
      '🚀 *CLIENTE COM ENGAJAMENTO ALTO*' || E'\n\n' ||
      '👤 *' || new.nome || '*' || E'\n' ||
      '📦 ' || coalesce(new.produto, '—')
    );
  end if;

  if new.sucesso_status = 'risco' and old.sucesso_status is distinct from 'risco' then
    perform private.sucesso_avisar_samuel(
      '⚠️ *CLIENTE EM RISCO*' || E'\n\n' ||
      '👤 *' || new.nome || '*' || E'\n' ||
      '📦 ' || coalesce(new.produto, '—') ||
      case when nullif(trim(new.sucesso_observacao), '') is not null then E'\n📝 ' || left(trim(new.sucesso_observacao), 300) else '' end
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sucesso_avisos_cliente on public.leads;
create trigger trg_sucesso_avisos_cliente
  after update of sucesso_etapa, sucesso_engajamento, sucesso_status on public.leads
  for each row
  when (new.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c')
  execute function private.sucesso_avisos_cliente();

create or replace function private.sucesso_aviso_reuniao()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  l record;
  v_quem text;
begin
  if new.status is distinct from 'marcada' then
    return new;
  end if;

  select nome, produto, status, org_id into l from public.leads where id = new.lead_id;
  if l.org_id is distinct from 'a26cfaff-8e96-4300-87c2-8fc527ef755c' or l.status is distinct from 'vendido' then
    return new;
  end if;

  select nome into v_quem from public.usuarios where id = new.usuario_id;

  perform private.sucesso_avisar_samuel(
    '📅 *REUNIÃO MARCADA COM CLIENTE*' || E'\n\n' ||
    '👤 *' || l.nome || '*' || E'\n' ||
    '📦 ' || coalesce(l.produto, '—') || E'\n' ||
    '🗓️ *' || to_char(new.agendada_para at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '* às *' ||
      to_char(new.agendada_para at time zone 'America/Sao_Paulo', 'HH24:MI') || '*' ||
    case when v_quem is not null then E'\n🙋 Marcada por ' || v_quem else '' end
  );
  return new;
end;
$$;

drop trigger if exists trg_sucesso_aviso_reuniao on public.reunioes;
create trigger trg_sucesso_aviso_reuniao
  after insert on public.reunioes
  for each row
  when (new.org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c')
  execute function private.sucesso_aviso_reuniao();

create or replace function private.sucesso_mover_para_renovacao()
returns integer
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_qtd integer;
  v_lista text;
  v_nome text;
  v_produto text;
  v_prazo date;
begin
  perform set_config('app.sucesso_silencioso', '1', true);

  with mov as (
    update public.leads
    set sucesso_etapa = 'renovacao', sucesso_renovacao_auto_em = now(), sucesso_etapa_em = now(),
        sucesso_tambem_em = array_remove(sucesso_tambem_em, 'renovacao')
    where org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c'
      and status = 'vendido'
      and arquivado_em is null
      and coalesce(sucesso_etapa, 'onboarding') in ('onboarding', 'acompanhamento')
      and sucesso_renovacao_auto_em is null
      and sucesso_prazo_final is not null
      and sucesso_prazo_final <= ((now() at time zone 'America/Sao_Paulo')::date + interval '1 month')::date
    returning nome, produto, sucesso_prazo_final
  )
  select count(*),
         string_agg('• *' || nome || '* — ' || coalesce(produto, '—') || ' (prazo ' || to_char(sucesso_prazo_final, 'DD/MM/YYYY') || ')',
                    E'\n' order by sucesso_prazo_final),
         max(nome), max(produto), max(sucesso_prazo_final)
  into v_qtd, v_lista, v_nome, v_produto, v_prazo
  from mov;

  perform set_config('app.sucesso_silencioso', '0', true);

  if v_qtd = 1 then
    perform private.sucesso_avisar_samuel(private.sucesso_msg_renovacao(v_nome, v_produto, v_prazo));
  elsif v_qtd > 1 then
    perform private.sucesso_avisar_samuel(
      '🔄 *' || v_qtd || ' CLIENTES PERTO DE RENOVAR*' || E'\n\n' || v_lista
    );
  end if;

  return v_qtd;
end;
$$;

revoke all on function private.sucesso_mover_para_renovacao() from public, anon, authenticated;
revoke all on function private.sucesso_avisar_samuel(text) from public, anon, authenticated;
