-- Samuel (03/12/26): lead que chega de madrugada (22h–9h) NÃO fica de fora da cobrança — ele entra e os
-- lembretes de 2 em 2 min começam às 9h (a trava de horário no envio continua valendo).
create or replace function private.distribuir_lead_novo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ativa boolean;
  v_escolhido uuid;
  v_fixo uuid;
  v_rapido boolean;
begin
  if new.responsavel_id is null and new.isca_id is not null then
    select responsavel_fixo_id, lembretes_responsavel into v_fixo, v_rapido
      from public.iscas where id = new.isca_id;
    if v_fixo is not null then
      new.responsavel_id := v_fixo;
      new.atendimento_rapido := coalesce(v_rapido, false);
      return new;
    end if;
  end if;

  if new.responsavel_id is not null or new.isca_id is null then
    return new;
  end if;

  select o.distribuicao_automatica_leads into v_ativa from public.orgs o where o.id = new.org_id;
  if not coalesce(v_ativa, false) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('distribuir_lead:' || new.org_id::text));

  select u.id into v_escolhido
  from public.usuarios u
  where u.org_id = new.org_id
    and u.papel <> 'admin'
    and coalesce(u.super_admin, false) = false
    and not exists (select 1 from public.equipes eq where eq.gerente_id = u.id and eq.arquivado_em is null)
  order by u.ultimo_lead_distribuido_em nulls first, u.created_at, u.id
  limit 1;

  if v_escolhido is null then
    return new;
  end if;

  update public.usuarios set ultimo_lead_distribuido_em = clock_timestamp() where id = v_escolhido;
  new.responsavel_id := v_escolhido;
  new.distribuido_em := clock_timestamp();
  return new;
end;
$$;
