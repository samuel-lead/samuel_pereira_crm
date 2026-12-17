-- Samuel (17/12/26): representantes da Inove — data de cadastro e de venda retroativas, ficha do lead
-- no celular (dados, etapa, anotações), edição dos dados e correção/desfazer da venda.
-- As funções antigas (5 e 3 argumentos) ficam até o código novo estar no ar; saem em migration à parte.

alter table public.leads add column if not exists representante_veio_de text;
alter table public.interacoes add column if not exists representante_id uuid references public.representantes(id);
create index if not exists interacoes_representante_idx on public.interacoes (representante_id) where representante_id is not null;

-- Confere o link e devolve o representante (ou erro).
create or replace function private.rep_autenticar(p_token text)
returns public.representantes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep public.representantes;
begin
  select * into v_rep from representantes where token = p_token and ativo and arquivado_em is null;
  if v_rep.id is null then
    raise exception 'Link inválido ou desativado';
  end if;
  return v_rep;
end;
$$;

-- Data escolhida (dia) vira o instante certo: hoje/vazio = agora; dia passado = meio-dia de Brasília.
create or replace function private.rep_data_para_ts(p_data date)
returns timestamptz
language plpgsql
stable
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_data is null or p_data = v_hoje then
    return now();
  end if;
  if p_data > v_hoje then
    raise exception 'A data não pode ser no futuro';
  end if;
  if p_data < date '2020-01-01' then
    raise exception 'Data muito antiga';
  end if;
  return ((p_data::timestamp + interval '12 hours') at time zone 'America/Sao_Paulo');
end;
$$;

-- Lead cadastrado com data antiga (histórico) não deve avisar a equipe como se fosse novo.
do $$
declare
  v_def text;
  v_novo text;
begin
  select pg_get_functiondef('public.notificar_lead_sem_responsavel()'::regprocedure) into v_def;
  v_novo := replace(
    v_def,
    E'begin\n  if new.responsavel_id is not null or new.nivel_ordem <> 0',
    E'begin\n  if coalesce(current_setting(''app.sem_aviso'', true), '''') = ''1'' then\n    return new;\n  end if;\n  if new.responsavel_id is not null or new.nivel_ordem <> 0'
  );
  if v_novo = v_def then
    raise exception 'não achei o começo da função de aviso';
  end if;
  execute v_novo;
end $$;

-- Tela inicial do representante: os leads dele, com data de cadastro, etapa e venda.
create or replace function public.representante_dados(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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
$$;

-- Ficha de um lead dele.
create or replace function public.representante_lead(p_token text, p_lead_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep public.representantes := private.rep_autenticar(p_token);
  v_lead jsonb;
  v_notas jsonb;
begin
  select jsonb_build_object(
           'id', l.id, 'nome', l.nome, 'telefone', l.telefone_e164, 'veio_de', l.representante_veio_de,
           'criado_em', l.declarado_em, 'vendido', (l.status = 'vendido'), 'valor', l.valor_venda, 'vendido_em', l.vendido_em,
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
$$;

-- Cadastrar lead (com data de cadastro opcional, inclusive retroativa).
create or replace function public.representante_cadastrar_lead(
  p_token text, p_nome text, p_telefone_e164 text, p_veio_de text, p_observacao text, p_data date
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep public.representantes := private.rep_autenticar(p_token);
  v_lead_id uuid;
  v_origem text;
  v_ts timestamptz;
  v_recentes int;
  v_veio text := nullif(trim(coalesce(p_veio_de, '')), '');
  v_obs text := nullif(trim(coalesce(p_observacao, '')), '');
  v_texto text;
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
  values (v_rep.org_id, v_rep.usuario_id, trim(p_nome), p_telefone_e164, v_origem, 0, v_rep.id,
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
$$;

-- Editar nome, WhatsApp e "de onde veio".
create or replace function public.representante_editar_lead(
  p_token text, p_lead_id uuid, p_nome text, p_telefone_e164 text, p_veio_de text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep public.representantes := private.rep_autenticar(p_token);
  v_lead record;
begin
  select * into v_lead from leads where id = p_lead_id and representante_id = v_rep.id and arquivado_em is null;
  if v_lead.id is null then
    raise exception 'Lead não encontrado';
  end if;
  if p_nome is null or length(trim(p_nome)) = 0 then
    raise exception 'Escreva o nome';
  end if;
  if p_telefone_e164 is null or length(p_telefone_e164) < 12 then
    raise exception 'WhatsApp inválido';
  end if;
  if exists (select 1 from leads where org_id = v_rep.org_id and telefone_e164 = p_telefone_e164
             and arquivado_em is null and id <> p_lead_id) then
    raise exception 'Esse WhatsApp já está em outro lead';
  end if;

  update leads
     set nome = trim(p_nome), telefone_e164 = p_telefone_e164,
         representante_veio_de = nullif(trim(coalesce(p_veio_de, '')), '')
   where id = p_lead_id;

  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem)
  values (v_rep.org_id, v_rep.usuario_id, p_lead_id, 'nota', 'manual',
          '✏️ Dados editados pelo representante ' || v_rep.nome, now(), 'declarado');

  return jsonb_build_object('ok', true);
end;
$$;

-- Anotação do representante no lead (só ele e a equipe veem).
create or replace function public.representante_adicionar_nota(p_token text, p_lead_id uuid, p_texto text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep public.representantes := private.rep_autenticar(p_token);
begin
  if p_texto is null or length(trim(p_texto)) = 0 then
    raise exception 'Escreva a anotação';
  end if;
  if not exists (select 1 from leads where id = p_lead_id and representante_id = v_rep.id and arquivado_em is null) then
    raise exception 'Lead não encontrado';
  end if;
  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem, representante_id)
  values (v_rep.org_id, v_rep.usuario_id, p_lead_id, 'nota', 'manual', left(trim(p_texto), 2000), now(), 'declarado', v_rep.id);
  return jsonb_build_object('ok', true);
end;
$$;

-- Registrar a venda (com data, inclusive retroativa) ou corrigir uma venda já registrada.
create or replace function public.representante_registrar_venda(
  p_token text, p_lead_id uuid, p_valor numeric, p_data date
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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

  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem)
  values (v_rep.org_id, v_rep.usuario_id, v_lead.id, 'nota', 'manual',
          case when v_nova then '💰 Venda registrada' else '💰 Venda corrigida' end
            || ' pelo representante ' || v_rep.nome || ': R$ ' || private.sucesso_milhar(p_valor)
            || ' em ' || to_char(v_ts at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'), now(), 'declarado');

  -- Só avisa os admins quando é venda nova e recente (histórico antigo entra em silêncio).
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
$$;

-- Desfazer uma venda registrada por engano (o lead volta a ser lead em andamento).
create or replace function public.representante_desfazer_venda(p_token text, p_lead_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep public.representantes := private.rep_autenticar(p_token);
begin
  if not exists (select 1 from leads where id = p_lead_id and representante_id = v_rep.id
                 and arquivado_em is null and status = 'vendido') then
    raise exception 'Venda não encontrada';
  end if;
  update leads set status = 'ativo', valor_venda = null, receita_venda = null, vendido_em = null where id = p_lead_id;
  update venda_recebimentos set excluido_em = now() where lead_id = p_lead_id and excluido_em is null;
  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem)
  values (v_rep.org_id, v_rep.usuario_id, p_lead_id, 'nota', 'manual',
          '↩️ Venda desfeita pelo representante ' || v_rep.nome, now(), 'declarado');
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.representante_dados(text) to anon, authenticated;
grant execute on function public.representante_lead(text, uuid) to anon, authenticated;
grant execute on function public.representante_cadastrar_lead(text, text, text, text, text, date) to anon, authenticated;
grant execute on function public.representante_editar_lead(text, uuid, text, text, text) to anon, authenticated;
grant execute on function public.representante_adicionar_nota(text, uuid, text) to anon, authenticated;
grant execute on function public.representante_registrar_venda(text, uuid, numeric, date) to anon, authenticated;
grant execute on function public.representante_desfazer_venda(text, uuid) to anon, authenticated;
revoke execute on function private.rep_autenticar(text) from public, anon, authenticated;
revoke execute on function private.rep_data_para_ts(date) from public, anon, authenticated;
