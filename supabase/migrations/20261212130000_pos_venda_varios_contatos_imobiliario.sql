-- Samuel pediu (12/12/26): no pós-venda do CRM imobiliário, registrar MAIS DE UM
-- contato agendado por cliente ("registrei o contato X pra dia tal; agora registro
-- outro"). Antes o cliente tinha um único próximo contato (leads.pos_venda_proximo_em)
-- e registrar outro apagava o anterior.
--
-- Agora cada contato agendado é uma linha em pos_venda_contatos. leads.pos_venda_proximo_em
-- / pos_venda_motivo continuam existindo e guardam o contato PENDENTE MAIS PRÓXIMO (um
-- gatilho mantém isso), então a lista, os filtros e a aba "Sem novo contato" seguem iguais.
-- Contato concluído ou cancelado não é apagado: ganha feito_em / cancelado_em.
create table public.pos_venda_contatos (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  lead_id uuid not null references public.leads(id),
  usuario_id uuid references public.usuarios(id),
  dia date not null,
  motivo text not null check (char_length(btrim(motivo)) between 1 and 300),
  feito_em timestamptz,
  cancelado_em timestamptz,
  created_at timestamptz not null default now()
);

create index pos_venda_contatos_lead_pendentes_idx on public.pos_venda_contatos (lead_id)
  where feito_em is null and cancelado_em is null;
create index pos_venda_contatos_org_dia_pendentes_idx on public.pos_venda_contatos (org_id, dia)
  where feito_em is null and cancelado_em is null;

alter table public.pos_venda_contatos enable row level security;

-- Mesma regra do lead: só a própria empresa e só quem pode ver aquele lead.
create policy pos_venda_contatos_por_lead on public.pos_venda_contatos for all
  using (
    org_id = (select private.current_org_id())
    and exists (select 1 from public.leads l where l.id = pos_venda_contatos.lead_id)
  )
  with check (
    org_id = (select private.current_org_id())
    and exists (select 1 from public.leads l where l.id = pos_venda_contatos.lead_id and l.org_id = pos_venda_contatos.org_id)
  );

-- leads.pos_venda_proximo_em / pos_venda_motivo = contato pendente mais próximo.
create or replace function private.pos_venda_sincroniza_lead()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_lead uuid := coalesce(new.lead_id, old.lead_id);
begin
  update public.leads
     set pos_venda_proximo_em = (select c.dia from public.pos_venda_contatos c
                                  where c.lead_id = v_lead and c.feito_em is null and c.cancelado_em is null
                                  order by c.dia, c.created_at limit 1),
         pos_venda_motivo = (select c.motivo from public.pos_venda_contatos c
                              where c.lead_id = v_lead and c.feito_em is null and c.cancelado_em is null
                              order by c.dia, c.created_at limit 1)
   where id = v_lead;
  return null;
end;
$$;

create trigger trg_pos_venda_sincroniza_lead
  after insert or update of dia, motivo, feito_em, cancelado_em on public.pos_venda_contatos
  for each row execute function private.pos_venda_sincroniza_lead();

-- Quem já tinha próximo contato marcado nos CRMs imobiliários vira o primeiro contato da lista.
insert into public.pos_venda_contatos (org_id, lead_id, dia, motivo)
select l.org_id, l.id, l.pos_venda_proximo_em, coalesce(nullif(btrim(l.pos_venda_motivo), ''), 'Contato de pós-venda')
  from public.leads l
  join public.orgs o on o.id = l.org_id
 where o.publico = 'imobiliario'
   and l.pos_venda_proximo_em is not null;

-- Avisos de WhatsApp: nos CRMs imobiliários passam a valer pra CADA contato agendado
-- (cada um com seu motivo e dia). Nos outros públicos continua um contato por cliente.
create or replace function public.notificar_pos_venda()
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_hora int := extract(hour from (now() at time zone 'America/Sao_Paulo'))::int;
  g record;
  r record;
  v_emoji text;
  v_titulo text;
  v_extra text;
  v_lista text;
begin
  if v_hora < 9 or v_hora >= 20 then
    return;
  end if;

  drop table if exists _pv;
  create temp table _pv on commit drop as
  select u.id as usuario_id, x.lead_id, x.org_id, t.tipo, x.chave,
         x.nome, x.origem, x.telefone_e164, x.declarado_em, x.vendido_em, x.motivo,
         x.dia, x.responsavel_id, ur.nome as responsavel_nome
  from (
    select l.id as lead_id, l.org_id, l.pos_venda_proximo_em::text as chave, l.nome, l.origem,
           l.telefone_e164, l.declarado_em, l.vendido_em, l.pos_venda_motivo as motivo,
           l.pos_venda_proximo_em as dia, l.responsavel_id
      from leads l
      join orgs o on o.id = l.org_id
     where o.publico <> 'imobiliario'
       and l.status = 'vendido' and l.arquivado_em is null
       and l.pos_venda_proximo_em is not null
    union all
    select l.id, l.org_id, c.id::text, l.nome, l.origem,
           l.telefone_e164, l.declarado_em, l.vendido_em, c.motivo,
           c.dia, l.responsavel_id
      from pos_venda_contatos c
      join leads l on l.id = c.lead_id
     where c.feito_em is null and c.cancelado_em is null
       and l.status = 'vendido' and l.arquivado_em is null
  ) x
  cross join lateral (values
    ('pos_venda_antes',    x.dia = v_hoje + 1),
    ('pos_venda_hoje',     x.dia = v_hoje),
    ('pos_venda_atrasado', x.dia < v_hoje and x.dia >= v_hoje - 30)
  ) as t(tipo, ok)
  cross join lateral (
    select x.responsavel_id as id where x.responsavel_id is not null
    union
    select a.id from usuarios a where a.org_id = x.org_id and a.papel = 'admin'
  ) as u
  left join usuarios ur on ur.id = x.responsavel_id
  where t.ok
    and not exists (
      select 1 from push_notificacoes_enviadas p
      where p.usuario_id = u.id and p.lead_id = x.lead_id and p.tipo = t.tipo
        and p.chave in (x.chave, x.dia::text)
    );

  for g in select usuario_id, tipo, count(*) as n from _pv group by 1, 2 loop
    v_emoji := case g.tipo when 'pos_venda_antes' then '📅' when 'pos_venda_hoje' then '⏰' else '⚠️' end;
    v_titulo := case g.tipo when 'pos_venda_antes' then 'Pós-venda amanhã' when 'pos_venda_hoje' then 'Pós-venda hoje' else 'Pós-venda atrasado' end;

    if g.n > 5 then
      insert into push_notificacoes_enviadas (org_id, usuario_id, lead_id, tipo, chave)
      select org_id, usuario_id, lead_id, tipo, chave from _pv
      where usuario_id = g.usuario_id and tipo = g.tipo
      on conflict do nothing;

      select string_agg('• ' || nome || coalesce(' — ' || motivo, ''), E'\n' order by dia, nome)
        into v_lista
      from (select nome, motivo, dia from _pv where usuario_id = g.usuario_id and tipo = g.tipo order by dia, nome limit 10) x;

      perform private.chamar_enviar_whatsapp(
        g.usuario_id,
        v_emoji || ' *' || upper(v_titulo) || '*' || E'\n\n' ||
        '📋 ' || g.n || ' contatos pra fazer:' || E'\n' || v_lista ||
        case when g.n > 10 then E'\n• ... e mais ' || (g.n - 10) else '' end || E'\n\n' ||
        '💬 Veja tudo em Clientes → Pós-venda'
      );
      perform private.chamar_enviar_push(g.usuario_id, v_titulo, g.n || ' contatos pra fazer', '/leads/vendas/pos-venda');
    else
      for r in select * from _pv where usuario_id = g.usuario_id and tipo = g.tipo order by dia, nome loop
        insert into push_notificacoes_enviadas (org_id, usuario_id, lead_id, tipo, chave)
        values (r.org_id, r.usuario_id, r.lead_id, r.tipo, r.chave)
        on conflict do nothing;

        v_extra := v_emoji || ' *' || upper(v_titulo) || '*' || E'\n\n'
          || '👤 ' || r.nome || E'\n'
          || '📍 Origem: ' || coalesce(r.origem, 'não informada') || E'\n'
          || '🛒 Compra: ' || coalesce(to_char(r.vendido_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'), 'data não informada') || E'\n'
          || '📌 Motivo do contato: ' || coalesce(r.motivo, 'não informado') || E'\n'
          || '📅 Contato: ' || to_char(r.dia, 'DD/MM/YYYY')
          || case r.tipo when 'pos_venda_antes' then ' (amanhã)' when 'pos_venda_hoje' then ' (hoje)' else ' (atrasado)' end
          || case when r.responsavel_id is not null and r.responsavel_id <> r.usuario_id
                  then E'\n👤 Responsável: ' || coalesce(r.responsavel_nome, '') else '' end
          || E'\n\n💬 Falar no WhatsApp: https://wa.me/' || regexp_replace(coalesce(r.telefone_e164, ''), '\D', '', 'g');

        perform private.chamar_enviar_whatsapp(r.usuario_id, v_extra);
        perform private.chamar_enviar_push(
          r.usuario_id, v_titulo, r.nome || coalesce(' — ' || r.motivo, ''), '/leads/vendas/pos-venda'
        );
      end loop;
    end if;
  end loop;
end;
$function$;
