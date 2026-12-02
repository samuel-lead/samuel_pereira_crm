-- Captura de leads em todos os CRMs (Samuel, 02/12/26): no imobiliário o próprio
-- corretor (papel "membro") cria e edita o formulário DELE. O lead que entrar por
-- um formulário de corretor já nasce com ele como responsável; formulário de
-- admin (dono/gerente) continua gerando lead sem dono (fila de novos).

-- Verdadeiro quando quem está logado é de uma empresa imobiliária.
create or replace function private.org_e_imobiliaria()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (select o.publico = 'imobiliario'
       from public.orgs o
       join public.usuarios u on u.org_id = o.id
      where u.id = auth.uid()),
    false)
$$;

-- Criar: admin (como antes) OU corretor de imobiliária, só em nome dele.
drop policy if exists iscas_insert_org on public.iscas;
create policy iscas_insert_org on public.iscas
  for insert to authenticated
  with check (
    org_id = (select private.current_org_id())
    and (
      (select private.eh_admin())
      or (usuario_id = (select auth.uid()) and (select private.org_e_imobiliaria()))
    )
  );

-- Editar/arquivar: admin (como antes) OU o corretor, só nos formulários dele.
drop policy if exists iscas_update_org on public.iscas;
create policy iscas_update_org on public.iscas
  for update to authenticated
  using (
    org_id = (select private.current_org_id())
    and (
      (select private.eh_admin())
      or (usuario_id = (select auth.uid()) and (select private.org_e_imobiliaria()))
    )
  );

-- Lead novo vindo de formulário de corretor (imobiliário) já nasce dele.
do $$
declare
  d text;
  novo text;
begin
  d := pg_get_functiondef('public.criar_lead_via_isca(text,text,text,text,text,text,boolean,text,text)'::regprocedure);
  novo := d;

  novo := replace(novo, 'v_recentes int;', 'v_recentes int;' || E'\n  v_resp_novo uuid;');
  novo := replace(
    novo,
    'insert into leads (org_id, usuario_id, nome,',
    'select case when u.papel <> ''admin'' and o.publico = ''imobiliario'' then u.id end into v_resp_novo '
      || 'from usuarios u join orgs o on o.id = u.org_id where u.id = v_isca.usuario_id;' || E'\n    '
      || 'insert into leads (org_id, usuario_id, responsavel_id, nome,'
  );
  novo := replace(
    novo,
    'values (v_isca.org_id, v_isca.usuario_id, trim(p_nome)',
    'values (v_isca.org_id, v_isca.usuario_id, v_resp_novo, trim(p_nome)'
  );

  if novo = d
     or position('v_resp_novo uuid' in novo) = 0
     or position('responsavel_id, nome,' in novo) = 0
     or position('v_resp_novo, trim(p_nome)' in novo) = 0 then
    raise exception 'Não consegui ajustar criar_lead_via_isca (texto da função mudou)';
  end if;

  execute novo;
end $$;
