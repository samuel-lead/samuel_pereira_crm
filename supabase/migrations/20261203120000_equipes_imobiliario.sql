-- Equipes no CRM imobiliário (Samuel, 03/12/26): o administrador (Configurações) monta
-- equipes, escolhe o gerente e os corretores de cada uma. O gerente só enxerga os leads
-- dos corretores da equipe dele (mais os próprios e os sem dono); dono e administradores
-- continuam vendo tudo. O gerente não entra no rodízio de leads.
-- Quem pode ver o quê continua sendo decidido no banco (RLS), não na tela.

create table if not exists public.equipes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  nome text not null,
  gerente_id uuid references public.usuarios(id) on delete set null,
  arquivado_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.equipes enable row level security;

create index if not exists equipes_org_idx on public.equipes (org_id);
create index if not exists equipes_gerente_idx on public.equipes (gerente_id) where arquivado_em is null;

drop policy if exists equipes_select_org on public.equipes;
create policy equipes_select_org on public.equipes
  for select to authenticated
  using (org_id = (select private.current_org_id()));

drop policy if exists equipes_insert_admin on public.equipes;
create policy equipes_insert_admin on public.equipes
  for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.eh_admin()));

drop policy if exists equipes_update_admin on public.equipes;
create policy equipes_update_admin on public.equipes
  for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.eh_admin()))
  with check (org_id = (select private.current_org_id()) and (select private.eh_admin()));

drop policy if exists equipes_delete_admin on public.equipes;
create policy equipes_delete_admin on public.equipes
  for delete to authenticated
  using (org_id = (select private.current_org_id()) and (select private.eh_admin()));

drop trigger if exists trg_set_updated_at on public.equipes;
create trigger trg_set_updated_at before update on public.equipes
  for each row execute function set_updated_at();

-- Cada corretor está em no máximo uma equipe.
alter table public.usuarios
  add column if not exists equipe_id uuid references public.equipes(id) on delete set null;
create index if not exists usuarios_equipe_idx on public.usuarios (equipe_id) where equipe_id is not null;

-- Corretor não pode mudar a própria equipe (só administrador).
do $$
declare
  d text;
  novo text;
begin
  d := pg_get_functiondef('private.proteger_colunas_usuario()'::regprocedure);
  novo := replace(d, 'or new.dias_reposicao is distinct from old.dias_reposicao',
                  'or new.equipe_id is distinct from old.equipe_id' || E'\n     ' || 'or new.dias_reposicao is distinct from old.dias_reposicao');
  if novo = d then raise exception 'Não consegui ajustar proteger_colunas_usuario'; end if;
  execute novo;
end $$;

-- Ids dos corretores das equipes que a pessoa logada gerencia.
create or replace function private.ids_equipe_do_gerente()
returns setof uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select u.id
  from public.usuarios u
  join public.equipes e on e.id = u.equipe_id
  where e.gerente_id = auth.uid()
    and e.arquivado_em is null
$$;

-- Leads: o gerente também enxerga os leads dos corretores da equipe dele.
-- (interações, reuniões, histórico etc. seguem os leads visíveis.)
drop policy if exists leads_select_org on public.leads;
create policy leads_select_org on public.leads
  for select
  using (
    org_id = (select private.current_org_id())
    and (
      (select not private.org_restringe_leads())
      or (select private.eh_admin())
      or responsavel_id is null
      or responsavel_id = (select auth.uid())
      or responsavel_id in (select private.ids_equipe_do_gerente())
      or private.eh_closer_da_reuniao_ativa(id)
      or (usuario_id = (select auth.uid()) and (select private.org_criador_continua_vendo_lead()))
      or (status = 'vendido' and (select private.org_clientes_visiveis_para_todos()))
    )
  );

-- Gerente não recebe lead do rodízio (nem na troca por falta de contato).
do $$
declare
  nome_fn text;
  d text;
  novo text;
  alvo text := 'coalesce(u.super_admin, false) = false';
  extra text := 'coalesce(u.super_admin, false) = false' || E'\n    ' ||
    'and not exists (select 1 from public.equipes eq where eq.gerente_id = u.id and eq.arquivado_em is null)';
begin
  foreach nome_fn in array array['private.distribuir_lead_novo()', 'private.processar_prazos_distribuicao()'] loop
    d := pg_get_functiondef(nome_fn::regprocedure);
    novo := replace(d, alvo, extra);
    if novo = d then
      raise exception 'Não consegui ajustar % (texto da função mudou)', nome_fn;
    end if;
    execute novo;
  end loop;
end $$;
