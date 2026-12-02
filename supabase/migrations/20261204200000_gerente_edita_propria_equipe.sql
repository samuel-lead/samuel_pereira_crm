-- O gerente vê e edita SÓ a equipe dele (Samuel, 04/12/26).
--   * ver: equipes só aparecem pro administrador (todas), pro gerente (a dele) e pro corretor (a dele).
--   * editar: o gerente muda o nome e quem são os corretores da equipe dele, por uma função
--     que confere tudo no banco. Ele NÃO troca o gerente, NÃO cria nem exclui equipe, e NÃO
--     puxa corretor que está em outra equipe (isso é do dono).

-- Id da equipe da pessoa logada (sem passar pela segurança de linhas, pra não dar laço).
create or replace function private.minha_equipe_id()
returns uuid language sql stable security definer set search_path to 'public' as $$
  select equipe_id from public.usuarios where id = auth.uid()
$$;

drop policy if exists equipes_select_org on public.equipes;
create policy equipes_select_org on public.equipes
  for select to authenticated
  using (
    org_id = (select private.current_org_id())
    and (
      (select private.eh_admin())
      or gerente_id = (select auth.uid())
      or id = (select private.minha_equipe_id())
    )
  );

-- Quem são os gerentes ativos da empresa (a tela do gerente não lista eles como corretores).
create or replace function public.ids_gerentes_da_org()
returns setof uuid language sql stable security definer set search_path to 'public' as $$
  select e.gerente_id from public.equipes e
  where e.org_id = (select org_id from public.usuarios where id = auth.uid())
    and e.arquivado_em is null and e.gerente_id is not null
$$;
revoke all on function public.ids_gerentes_da_org() from public, anon;
grant execute on function public.ids_gerentes_da_org() to authenticated;

-- A trava de "corretor não muda equipe" passa a aceitar a mudança feita pela função abaixo
-- (e só por ela: a marca vale dentro da própria transação).
do $$
declare
  d text;
  novo text;
begin
  d := pg_get_functiondef('private.proteger_colunas_usuario()'::regprocedure);
  novo := replace(
    d,
    'or new.equipe_id is distinct from old.equipe_id',
    'or (new.equipe_id is distinct from old.equipe_id and coalesce(current_setting(''private.gerente_edita_equipe'', true), '''') <> ''sim'')'
  );
  if novo = d then raise exception 'Não consegui ajustar proteger_colunas_usuario'; end if;
  execute novo;
end $$;

create or replace function public.salvar_equipe_gerente(p_equipe_id uuid, p_nome text, p_membros uuid[])
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_org uuid;
  v_eq record;
  v_nome text := left(trim(coalesce(p_nome, '')), 80);
  v_membros uuid[];
  v_u record;
  v_achados int := 0;
begin
  if v_uid is null then
    raise exception 'Entre de novo no sistema';
  end if;
  select org_id into v_org from public.usuarios where id = v_uid;

  select * into v_eq from public.equipes
   where id = p_equipe_id and arquivado_em is null and gerente_id = v_uid and org_id = v_org;
  if not found then
    raise exception 'Você só pode editar a equipe que você gerencia';
  end if;
  if v_nome = '' then
    raise exception 'Dê um nome pra equipe';
  end if;
  if exists (
    select 1 from public.equipes e
     where e.org_id = v_org and e.id <> v_eq.id and e.arquivado_em is null
       and lower(trim(e.nome)) = lower(v_nome)
  ) then
    raise exception 'Já existe outra equipe com esse nome';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_membros from unnest(coalesce(p_membros, '{}')) x;

  for v_u in select u.id, u.nome, u.papel, u.super_admin, u.equipe_id from public.usuarios u
              where u.id = any(v_membros) and u.org_id = v_org loop
    v_achados := v_achados + 1;
    if v_u.id = v_uid then
      raise exception 'Você é o gerente da equipe, não corretor dela';
    end if;
    if v_u.papel = 'admin' or coalesce(v_u.super_admin, false) then
      raise exception '% é administrador e não entra numa equipe', initcap(split_part(trim(v_u.nome), ' ', 1));
    end if;
    if exists (select 1 from public.equipes e where e.gerente_id = v_u.id and e.arquivado_em is null) then
      raise exception '% é gerente de outra equipe e não pode ser corretor', initcap(split_part(trim(v_u.nome), ' ', 1));
    end if;
    if v_u.equipe_id is not null and v_u.equipe_id <> p_equipe_id then
      raise exception '% já está em outra equipe. Só o dono do CRM pode mudar uma pessoa de equipe', initcap(split_part(trim(v_u.nome), ' ', 1));
    end if;
  end loop;
  if v_achados <> coalesce(array_length(v_membros, 1), 0) then
    raise exception 'Corretor não encontrado';
  end if;

  perform set_config('private.gerente_edita_equipe', 'sim', true);
  update public.usuarios set equipe_id = null
   where equipe_id = p_equipe_id and org_id = v_org and not (id = any(v_membros));
  update public.usuarios set equipe_id = p_equipe_id
   where id = any(v_membros) and org_id = v_org;
  perform set_config('private.gerente_edita_equipe', '', true);

  update public.equipes set nome = v_nome where id = p_equipe_id;
end;
$$;
revoke all on function public.salvar_equipe_gerente(uuid, text, uuid[]) from public, anon;
grant execute on function public.salvar_equipe_gerente(uuid, text, uuid[]) to authenticated;
