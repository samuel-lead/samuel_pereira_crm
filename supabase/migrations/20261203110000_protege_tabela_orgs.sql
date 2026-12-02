-- A regra antiga (orgs_por_org, ALL) deixava qualquer pessoa da empresa alterar a empresa
-- inteira, inclusive as travas (ex.: desligar o isolamento de leads da SAAB).
drop policy if exists orgs_por_org on public.orgs;

create policy orgs_select on public.orgs
  for select to authenticated
  using (id = (select private.current_org_id()) or (select private.eh_super_admin()));

create policy orgs_update on public.orgs
  for update to authenticated
  using (
    (id = (select private.current_org_id()) and (select private.eh_admin()))
    or (select private.eh_super_admin())
  )
  with check (
    (id = (select private.current_org_id()) and (select private.eh_admin()))
    or (select private.eh_super_admin())
  );

create policy orgs_insert_super on public.orgs
  for insert to authenticated
  with check ((select private.eh_super_admin()));

create policy orgs_delete_super on public.orgs
  for delete to authenticated
  using ((select private.eh_super_admin()));

-- Administrador da empresa só altera pixel do Meta, tag do Google e Instagram (tela
-- Configurações). Todo o resto (travas, plano, vocabulário...) só o dono da plataforma.
create or replace function private.proteger_colunas_org()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_liberadas text[] := array['meta_pixel_id', 'google_tag_id', 'instagram_url', 'updated_at'];
begin
  if auth.uid() is null or private.eh_super_admin() then
    return new;
  end if;

  if (to_jsonb(new) - v_liberadas) is distinct from (to_jsonb(old) - v_liberadas) then
    raise exception 'Você não tem permissão para alterar esse dado da empresa';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_proteger_colunas_org on public.orgs;
create trigger trg_proteger_colunas_org
  before update on public.orgs
  for each row execute function private.proteger_colunas_org();
