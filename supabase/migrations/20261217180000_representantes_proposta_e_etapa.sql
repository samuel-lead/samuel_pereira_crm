-- Representantes (Inove), 17/12/26 — pedido do Samuel:
--  1) o representante registra PROPOSTA e VENDA (com data retroativa), cada uma com seu valor;
--  2) lead cadastrado por representante entra em "Leads para o Elton" (ordem 3), e não em "Novos Leads"
--     (fila fria do SDR, que não deve abordar o cliente do representante);
--  3) proposta/venda ficam no histórico do representante (anotações com representante_id).

-- ───────────── cadastro: entra em "Leads para o Elton" ─────────────
create or replace function public.representante_cadastrar_lead(p_token text, p_nome text, p_telefone_e164 text, p_veio_de text, p_observacao text, p_data date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_rep public.representantes := private.rep_autenticar(p_token);
  v_lead_id uuid;
  v_origem text;
  v_ts timestamptz;
  v_recentes int;
  v_veio text := nullif(trim(coalesce(p_veio_de, '')), '');
  v_obs text := nullif(trim(coalesce(p_observacao, '')), '');
  v_texto text;
  v_nivel int;
begin
  if p_nome is null or length(trim(p_nome)) = 0 then
    raise exception 'Escreva o nome';
  end if;
  if p_telefone_e164 is null or length(p_telefone_e164) < 12 then
    raise exception 'WhatsApp inválido';
  end if;
  v_ts := private.rep_data_para_ts(p_data);

  select count(*) into v_recentes from leads
  where representante_id = v_rep.id and created_at > now() - interval '1 hour';
  if v_recentes >= 120 then
    raise exception 'Muitos cadastros em pouco tempo. Tente de novo daqui a pouco.';
  end if;

  -- "Leads para o Elton" (ordem 3); se a empresa não tiver essa etapa, cai em Novos Leads (0).
  select coalesce((select ordem from niveis where org_id = v_rep.org_id and ordem = 3), 0) into v_nivel;

  v_origem := 'Representante: ' || v_rep.nome;
  v_texto := '📍 De onde veio: ' || coalesce(v_veio, 'não informado') || coalesce(E'\n📝 Observação: ' || v_obs, '');

  select id into v_lead_id from leads
  where org_id = v_rep.org_id and telefone_e164 = p_telefone_e164 and arquivado_em is null
  limit 1;

  if v_lead_id is not null then
    insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem)
    values (v_rep.org_id, v_rep.usuario_id, v_lead_id, 'nota', 'manual',
            '🤝 O representante ' || v_rep.nome || E' cadastrou esse contato de novo.\n' || v_texto, now(), 'declarado');
    return jsonb_build_object('ok', true, 'ja_existia', true, 'lead_id', null);
  end if;

  if v_ts < now() - interval '20 hours' then
    perform set_config('app.sem_aviso', '1', true);
  end if;

  insert into leads (org_id, usuario_id, nome, telefone_e164, origem, nivel_ordem, representante_id,
                     representante_veio_de, declarado_em, created_at, entrou_nivel_em)
  values (v_rep.org_id, v_rep.usuario_id, trim(p_nome), p_telefone_e164, v_origem, v_nivel, v_rep.id,
          v_veio, v_ts, v_ts, v_ts)
  returning id into v_lead_id;

  insert into origens (org_id, nome) values (v_rep.org_id, v_origem)
  on conflict (org_id, nome) do nothing;

  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem)
  values (v_rep.org_id, v_rep.usuario_id, v_lead_id, 'nota', 'manual',
          '🤝 Cadastrado pelo representante ' || v_rep.nome || E'.\n' || v_texto, v_ts, 'declarado');

  if v_obs is not null then
    insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem, representante_id)
    values (v_rep.org_id, v_rep.usuario_id, v_lead_id, 'nota', 'manual', v_obs, v_ts, 'declarado', v_rep.id);
  end if;

  return jsonb_build_object('ok', true, 'ja_existia', false, 'lead_id', v_lead_id);
end;
$function$;

-- Os leads de representante que já estavam em "Novos Leads" (sem responsável) vão pra mesma etapa.
select set_config('app.sem_aviso', '1', true);
update leads l
   set nivel_ordem = 3
 where l.representante_id is not null and l.arquivado_em is null and l.nivel_ordem = 0
   and l.status <> 'vendido' and l.responsavel_id is null
   and exists (select 1 from niveis n where n.org_id = l.org_id and n.ordem = 3);

-- ───────────── proposta ─────────────
create or replace function public.representante_registrar_proposta(p_token text, p_lead_id uuid, p_valor numeric, p_data date, p_obs text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_rep public.representantes := private.rep_autenticar(p_token);
  v_lead record;
  v_ts timestamptz;
  v_nova boolean;
  v_nivel int;
  v_obs text := nullif(trim(coalesce(p_obs, '')), '');
  v_adm record;
begin
  if p_valor is null or p_valor <= 0 then
    raise exception 'Escreva o valor da proposta';
  end if;
  select * into v_lead from leads where id = p_lead_id and representante_id = v_rep.id and arquivado_em is null;
  if v_lead.id is null then
    raise exception 'Lead não encontrado';
  end if;
  if v_lead.status = 'vendido' then
    raise exception 'Esse lead já virou venda';
  end if;
  v_ts := private.rep_data_para_ts(p_data);
  v_nova := v_lead.proposta_enviada_em is null;

  if v_ts < now() - interval '20 hours' then
    perform set_config('app.sem_aviso', '1', true);
  end if;

  select ordem into v_nivel from niveis where org_id = v_rep.org_id and nome ilike 'Proposta%' order by ordem limit 1;

  update leads
     set proposta_valor = p_valor, proposta_enviada_em = v_ts, proposta_observacao = v_obs,
         nivel_ordem = coalesce(v_nivel, nivel_ordem),
         entrou_nivel_em = case when v_nivel is not null and nivel_ordem is distinct from v_nivel then v_ts else entrou_nivel_em end,
         declarado_em = least(declarado_em, v_ts)
   where id = v_lead.id;

  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem, representante_id)
  values (v_rep.org_id, v_rep.usuario_id, v_lead.id, 'nota', 'manual',
          case when v_nova then '📄 Proposta registrada' else '📄 Proposta corrigida' end
            || ': R$ ' || private.sucesso_milhar(p_valor)
            || ' em ' || to_char(v_ts at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')
            || coalesce(E'\n' || v_obs, ''),
          now(), 'declarado', v_rep.id);

  if v_nova and v_ts >= now() - interval '3 days' then
    for v_adm in select id from usuarios where org_id = v_rep.org_id and papel = 'admin' loop
      perform private.chamar_enviar_whatsapp(
        v_adm.id,
        E'📄 *PROPOSTA DO REPRESENTANTE*\n\n👤 ' || v_lead.nome
          || E'\n🤝 ' || v_rep.nome
          || E'\n💰 R$ ' || private.sucesso_milhar(p_valor)
          || E'\n📅 ' || to_char(v_ts at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')
      );
    end loop;
  end if;

  return jsonb_build_object('ok', true);
end;
$function$;

create or replace function public.representante_desfazer_proposta(p_token text, p_lead_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_rep public.representantes := private.rep_autenticar(p_token);
  v_volta int;
begin
  if not exists (select 1 from leads where id = p_lead_id and representante_id = v_rep.id
                 and arquivado_em is null and status <> 'vendido' and proposta_enviada_em is not null) then
    raise exception 'Proposta não encontrada';
  end if;
  select ordem into v_volta from niveis
   where org_id = v_rep.org_id and ordem = 3;
  update leads
     set proposta_valor = null, proposta_enviada_em = null, proposta_observacao = null,
         nivel_ordem = coalesce(v_volta, nivel_ordem)
   where id = p_lead_id;
  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem, representante_id)
  values (v_rep.org_id, v_rep.usuario_id, p_lead_id, 'nota', 'manual',
          '↩️ Proposta desfeita', now(), 'declarado', v_rep.id);
  return jsonb_build_object('ok', true);
end;
$function$;

-- ───────────── venda: passa a aparecer no histórico do representante ─────────────
create or replace function public.representante_registrar_venda(p_token text, p_lead_id uuid, p_valor numeric, p_data date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_rep public.representantes := private.rep_autenticar(p_token);
  v_lead record;
  v_ts timestamptz;
  v_nova boolean;
  v_adm record;
begin
  if p_valor is null or p_valor <= 0 then
    raise exception 'Escreva o valor da venda';
  end if;
  select * into v_lead from leads where id = p_lead_id and representante_id = v_rep.id and arquivado_em is null;
  if v_lead.id is null then
    raise exception 'Lead não encontrado';
  end if;
  v_ts := private.rep_data_para_ts(p_data);
  v_nova := v_lead.status <> 'vendido';

  if v_ts < now() - interval '20 hours' then
    perform set_config('app.sem_aviso', '1', true);
  end if;

  update leads
     set status = 'vendido', valor_venda = p_valor, receita_venda = p_valor,
         produto = coalesce(produto, 'Gôndolas'), vendido_em = v_ts,
         declarado_em = least(declarado_em, v_ts)
   where id = v_lead.id;

  update venda_recebimentos set excluido_em = now() where lead_id = v_lead.id and excluido_em is null;
  insert into venda_recebimentos (org_id, usuario_id, lead_id, valor, recebido_em)
  values (v_rep.org_id, v_rep.usuario_id, v_lead.id, p_valor, v_ts);

  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem, representante_id)
  values (v_rep.org_id, v_rep.usuario_id, v_lead.id, 'nota', 'manual',
          case when v_nova then '💰 Venda registrada' else '💰 Venda corrigida' end
            || ': R$ ' || private.sucesso_milhar(p_valor)
            || ' em ' || to_char(v_ts at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'),
          now(), 'declarado', v_rep.id);

  if v_nova and v_ts >= now() - interval '3 days' then
    for v_adm in select id from usuarios where org_id = v_rep.org_id and papel = 'admin' loop
      perform private.chamar_enviar_whatsapp(
        v_adm.id,
        E'🎉 *VENDA DO REPRESENTANTE*\n\n👤 ' || v_lead.nome
          || E'\n🤝 ' || v_rep.nome
          || E'\n💰 R$ ' || private.sucesso_milhar(p_valor)
          || E'\n📅 ' || to_char(v_ts at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')
      );
    end loop;
  end if;

  return jsonb_build_object('ok', true);
end;
$function$;

create or replace function public.representante_desfazer_venda(p_token text, p_lead_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_rep public.representantes := private.rep_autenticar(p_token);
begin
  if not exists (select 1 from leads where id = p_lead_id and representante_id = v_rep.id
                 and arquivado_em is null and status = 'vendido') then
    raise exception 'Venda não encontrada';
  end if;
  update leads set status = 'ativo', valor_venda = null, receita_venda = null, vendido_em = null where id = p_lead_id;
  update venda_recebimentos set excluido_em = now() where lead_id = p_lead_id and excluido_em is null;
  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem, representante_id)
  values (v_rep.org_id, v_rep.usuario_id, p_lead_id, 'nota', 'manual',
          '↩️ Venda desfeita', now(), 'declarado', v_rep.id);
  return jsonb_build_object('ok', true);
end;
$function$;

-- ───────────── leitura: lista e ficha com proposta ─────────────
create or replace function public.representante_dados(p_token text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_rep public.representantes;
  v_empresa text;
  v_leads jsonb;
begin
  begin
    v_rep := private.rep_autenticar(p_token);
  exception when others then
    return null;
  end;
  select nome into v_empresa from orgs where id = v_rep.org_id;

  select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) into v_leads
  from (
    select l.id, l.nome, l.telefone_e164 as telefone, l.declarado_em as criado_em,
           (l.status = 'vendido') as vendido, l.valor_venda as valor, l.vendido_em,
           (l.status <> 'vendido' and l.proposta_enviada_em is not null) as proposta,
           l.proposta_valor, l.proposta_enviada_em as proposta_em,
           case when l.status = 'vendido' then 'Vendido' else coalesce(n.nome, 'Novos Leads') end as etapa,
           l.representante_veio_de as veio_de
    from leads l
    left join niveis n on n.org_id = l.org_id and n.ordem = l.nivel_ordem
    where l.representante_id = v_rep.id and l.arquivado_em is null
    order by l.declarado_em desc
    limit 1000
  ) x;

  return jsonb_build_object('nome', v_rep.nome, 'empresa', v_empresa, 'leads', v_leads);
end;
$function$;

create or replace function public.representante_lead(p_token text, p_lead_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_rep public.representantes := private.rep_autenticar(p_token);
  v_lead jsonb;
  v_notas jsonb;
begin
  select jsonb_build_object(
           'id', l.id, 'nome', l.nome, 'telefone', l.telefone_e164, 'veio_de', l.representante_veio_de,
           'criado_em', l.declarado_em, 'vendido', (l.status = 'vendido'), 'valor', l.valor_venda, 'vendido_em', l.vendido_em,
           'proposta', (l.status <> 'vendido' and l.proposta_enviada_em is not null),
           'tem_proposta', (l.proposta_enviada_em is not null),
           'proposta_valor', l.proposta_valor, 'proposta_em', l.proposta_enviada_em, 'proposta_obs', l.proposta_observacao,
           'etapa', case when l.status = 'vendido' then 'Vendido' else coalesce(n.nome, 'Novos Leads') end)
    into v_lead
  from leads l
  left join niveis n on n.org_id = l.org_id and n.ordem = l.nivel_ordem
  where l.id = p_lead_id and l.representante_id = v_rep.id and l.arquivado_em is null;
  if v_lead is null then
    raise exception 'Lead não encontrado';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'texto', i.conteudo, 'em', i.ocorreu_em) order by i.ocorreu_em desc), '[]'::jsonb)
    into v_notas
  from (
    select * from interacoes
    where lead_id = p_lead_id and representante_id = v_rep.id and tipo = 'nota' and excluido_em is null
    order by ocorreu_em desc limit 100
  ) i;

  return v_lead || jsonb_build_object('notas', v_notas);
end;
$function$;

grant execute on function public.representante_registrar_proposta(text, uuid, numeric, date, text) to anon, authenticated;
grant execute on function public.representante_desfazer_proposta(text, uuid) to anon, authenticated;
