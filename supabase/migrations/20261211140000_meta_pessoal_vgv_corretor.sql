-- Samuel pediu (11/12/26): cada corretor do CRM imobiliário define a SUA meta
-- pessoal de VGV do mês (além da meta da empresa, que só o admin define).
-- Uma linha por corretor por mês. O corretor só enxerga e só mexe na própria;
-- o administrador enxerga a de todos; o gerente enxerga a dos corretores da
-- equipe dele. Ninguém apaga (não existe policy de delete).
create table public.metas_pessoais_vgv (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  usuario_id uuid not null references public.usuarios(id),
  ano integer not null,
  mes integer not null check (mes between 1 and 12),
  meta_vgv numeric(14,2) not null check (meta_vgv > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (usuario_id, ano, mes)
);

create index metas_pessoais_vgv_org_idx on public.metas_pessoais_vgv (org_id);

alter table public.metas_pessoais_vgv enable row level security;

create trigger trg_set_updated_at before update on public.metas_pessoais_vgv
  for each row execute function public.set_updated_at();

create policy metas_pessoais_vgv_select on public.metas_pessoais_vgv for select
  using (
    org_id = (select private.current_org_id())
    and (
      usuario_id = (select auth.uid())
      or (select private.eh_admin())
      or usuario_id in (select private.ids_equipe_do_gerente())
    )
  );

create policy metas_pessoais_vgv_insert on public.metas_pessoais_vgv for insert
  with check (
    org_id = (select private.current_org_id())
    and usuario_id = (select auth.uid())
    and (select private.org_e_imobiliaria())
  );

create policy metas_pessoais_vgv_update on public.metas_pessoais_vgv for update
  using (org_id = (select private.current_org_id()) and usuario_id = (select auth.uid()))
  with check (
    org_id = (select private.current_org_id())
    and usuario_id = (select auth.uid())
    and (select private.org_e_imobiliaria())
  );
