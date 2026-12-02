-- Instagram fixo nos formularios da empresa (SAAB, 02/12/26): quando preenchido, TODO
-- formulario da empresa (de dono, gerente ou corretor) mostra esse Instagram depois do
-- cadastro, e ninguem da empresa consegue mudar ou tirar (o banco sobrescreve).
alter table public.orgs add column if not exists formulario_instagram_fixo text;

create or replace function private.fixar_instagram_formulario()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_fixo text;
begin
  select o.formulario_instagram_fixo into v_fixo from public.orgs o where o.id = new.org_id;
  if v_fixo is not null then
    new.instagram_url := v_fixo;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_fixar_instagram_formulario on public.iscas;
create trigger trg_fixar_instagram_formulario
  before insert or update on public.iscas
  for each row execute function private.fixar_instagram_formulario();

update public.orgs set formulario_instagram_fixo = 'https://instagram.com/saab.imobiliaria'
where id = 'aa433ced-4767-4b7a-8c87-b5df5228a513';

-- Dispara o gatilho nos formularios que ja existem.
update public.iscas set updated_at = now()
where org_id = 'aa433ced-4767-4b7a-8c87-b5df5228a513';
