-- 1) Mensagem de agradecimento do formulário (Samuel, 02/12/26): texto que aparece
--    depois que a pessoa preenche, quando o formulário não tem botão de WhatsApp.
alter table public.iscas add column if not exists mensagem_agradecimento text;

-- 2) Distribuição automática em rodízio (SAAB, 02/12/26): lead que entra por
--    formulário e não tem dono vai pro próximo corretor da fila, um de cada vez.
--    Só vale pras empresas com o interruptor ligado (orgs.distribuicao_automatica_leads).
--    Entram na roda os usuários que NÃO são admin (dono e gerente ficam de fora).
--    Quem recebeu há mais tempo fica por último; quem nunca recebeu vem primeiro.
alter table public.orgs
  add column if not exists distribuicao_automatica_leads boolean not null default false;
alter table public.usuarios
  add column if not exists ultimo_lead_distribuido_em timestamptz;

create or replace function private.distribuir_lead_novo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ativa boolean;
  v_escolhido uuid;
begin
  -- Só lead de formulário (isca) e que ainda não tem dono.
  if new.responsavel_id is not null or new.isca_id is null then
    return new;
  end if;

  select o.distribuicao_automatica_leads into v_ativa from public.orgs o where o.id = new.org_id;
  if not coalesce(v_ativa, false) then
    return new;
  end if;

  -- Fila de uma vez só por empresa: dois leads ao mesmo tempo não pegam o mesmo corretor.
  perform pg_advisory_xact_lock(hashtext('distribuir_lead:' || new.org_id::text));

  select u.id into v_escolhido
  from public.usuarios u
  where u.org_id = new.org_id
    and u.papel <> 'admin'
    and coalesce(u.super_admin, false) = false
  order by u.ultimo_lead_distribuido_em nulls first, u.created_at, u.id
  limit 1;

  if v_escolhido is null then
    return new; -- ninguém na roda: o lead fica sem dono, como antes
  end if;

  update public.usuarios set ultimo_lead_distribuido_em = clock_timestamp() where id = v_escolhido;
  new.responsavel_id := v_escolhido;
  return new;
end;
$$;

-- "trg_distribuir..." roda antes de "trg_registrar_sdr_abordagem" (ordem alfabética).
drop trigger if exists trg_distribuir_lead_novo on public.leads;
create trigger trg_distribuir_lead_novo
  before insert on public.leads
  for each row execute function private.distribuir_lead_novo();

-- Liga na SAAB.
update public.orgs set distribuicao_automatica_leads = true
where id = 'aa433ced-4767-4b7a-8c87-b5df5228a513';
