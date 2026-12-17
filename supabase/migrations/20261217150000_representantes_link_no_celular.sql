-- Samuel (17/12/26): representantes da Inove Gôndolas usam o CRM por um LINK no celular,
-- sem login: cadastram o lead (nome, WhatsApp, de onde veio, observação) e registram a venda.
-- Cada representante tem um link próprio (token); o link é quem identifica de quem é o lead.

create table if not exists public.representantes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  usuario_id uuid not null references public.usuarios(id), -- quem cadastrou (dono dos leads dele no CRM)
  nome text not null,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  ativo boolean not null default true,
  arquivado_em timestamptz,
  created_at timestamptz not null default now()
);

alter table public.representantes enable row level security;
create policy representantes_admin_da_org on public.representantes for all
  using (org_id = (select private.current_org_id()) and (select private.eh_admin()))
  with check (org_id = (select private.current_org_id()) and (select private.eh_admin()));

alter table public.leads add column if not exists representante_id uuid references public.representantes(id);
create index if not exists leads_representante_idx on public.leads (representante_id) where representante_id is not null;

-- Dados da tela do representante: nome, empresa e a lista dos leads dele.
create or replace function public.representante_dados(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep record;
  v_leads jsonb;
begin
  select r.*, o.nome as empresa into v_rep
  from representantes r join orgs o on o.id = r.org_id
  where r.token = p_token and r.ativo and r.arquivado_em is null;
  if v_rep is null then
    return null;
  end if;

  select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) into v_leads
  from (
    select l.id, l.nome, l.telefone_e164 as telefone, l.created_at as criado_em,
           (l.status = 'vendido') as vendido, l.valor_venda as valor
    from leads l
    where l.representante_id = v_rep.id and l.arquivado_em is null
    order by l.created_at desc
    limit 300
  ) x;

  return jsonb_build_object('nome', v_rep.nome, 'empresa', v_rep.empresa, 'leads', v_leads);
end;
$$;

-- Cadastrar um lead novo (cai em "Novos Leads", igual aos formulários).
create or replace function public.representante_cadastrar_lead(
  p_token text, p_nome text, p_telefone_e164 text, p_veio_de text, p_observacao text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep record;
  v_lead_id uuid;
  v_origem text;
  v_texto text;
  v_recentes int;
begin
  select * into v_rep from representantes where token = p_token and ativo and arquivado_em is null;
  if v_rep is null then
    raise exception 'Link inválido ou desativado';
  end if;
  if p_nome is null or length(trim(p_nome)) = 0 then
    raise exception 'Escreva o nome';
  end if;
  if p_telefone_e164 is null or length(p_telefone_e164) < 12 then
    raise exception 'WhatsApp inválido';
  end if;

  select count(*) into v_recentes from leads
  where representante_id = v_rep.id and created_at > now() - interval '1 hour';
  if v_recentes >= 60 then
    raise exception 'Muitos cadastros em pouco tempo. Tente de novo daqui a pouco.';
  end if;

  v_origem := 'Representante: ' || v_rep.nome;
  v_texto := '📍 De onde veio: ' || coalesce(nullif(trim(p_veio_de), ''), 'não informado')
    || coalesce(E'\n📝 Observação: ' || nullif(trim(p_observacao), ''), '');

  select id into v_lead_id from leads
  where org_id = v_rep.org_id and telefone_e164 = p_telefone_e164 and arquivado_em is null
  limit 1;

  if v_lead_id is not null then
    insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem)
    values (v_rep.org_id, v_rep.usuario_id, v_lead_id, 'nota', 'manual',
            '🤝 O representante ' || v_rep.nome || E' cadastrou esse contato de novo.\n' || v_texto, now(), 'declarado');
    return jsonb_build_object('ok', true, 'ja_existia', true);
  end if;

  insert into leads (org_id, usuario_id, nome, telefone_e164, origem, nivel_ordem, representante_id)
  values (v_rep.org_id, v_rep.usuario_id, trim(p_nome), p_telefone_e164, v_origem, 0, v_rep.id)
  returning id into v_lead_id;

  insert into origens (org_id, nome) values (v_rep.org_id, v_origem)
  on conflict (org_id, nome) do nothing;

  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem)
  values (v_rep.org_id, v_rep.usuario_id, v_lead_id, 'nota', 'manual',
          '🤝 Cadastrado pelo representante ' || v_rep.nome || E'.\n' || v_texto, now(), 'declarado');

  return jsonb_build_object('ok', true, 'ja_existia', false);
end;
$$;

-- "Vendi": registra a venda do lead que é dele e avisa os admins no WhatsApp.
create or replace function public.representante_registrar_venda(p_token text, p_lead_id uuid, p_valor numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rep record;
  v_lead record;
  v_adm record;
begin
  select * into v_rep from representantes where token = p_token and ativo and arquivado_em is null;
  if v_rep is null then
    raise exception 'Link inválido ou desativado';
  end if;
  if p_valor is null or p_valor <= 0 then
    raise exception 'Escreva o valor da venda';
  end if;

  select * into v_lead from leads
  where id = p_lead_id and representante_id = v_rep.id and arquivado_em is null;
  if v_lead is null then
    raise exception 'Lead não encontrado';
  end if;
  if v_lead.status = 'vendido' then
    raise exception 'Esse lead já está como vendido';
  end if;

  update leads
     set status = 'vendido', valor_venda = p_valor, receita_venda = p_valor,
         produto = coalesce(produto, 'Gôndolas'), vendido_em = now()
   where id = v_lead.id;

  insert into venda_recebimentos (org_id, usuario_id, lead_id, valor, recebido_em)
  values (v_rep.org_id, v_rep.usuario_id, v_lead.id, p_valor, now());

  insert into interacoes (org_id, usuario_id, lead_id, tipo, canal, conteudo, ocorreu_em, origem)
  values (v_rep.org_id, v_rep.usuario_id, v_lead.id, 'nota', 'manual',
          '💰 Venda registrada pelo representante ' || v_rep.nome || ': R$ ' || private.sucesso_milhar(p_valor), now(), 'declarado');

  for v_adm in select id from usuarios where org_id = v_rep.org_id and papel = 'admin' loop
    perform private.chamar_enviar_whatsapp(
      v_adm.id,
      E'🎉 *VENDA DO REPRESENTANTE*\n\n👤 ' || v_lead.nome
        || E'\n🤝 ' || v_rep.nome
        || E'\n💰 R$ ' || private.sucesso_milhar(p_valor)
    );
  end loop;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.representante_dados(text) to anon, authenticated;
grant execute on function public.representante_cadastrar_lead(text, text, text, text, text) to anon, authenticated;
grant execute on function public.representante_registrar_venda(text, uuid, numeric) to anon, authenticated;
