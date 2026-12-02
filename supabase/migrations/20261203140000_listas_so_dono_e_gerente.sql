-- Listas da empresa (níveis do funil, origens, produtos): só o DONO/administrador ou o GERENTE
-- editam (Samuel, 03/12/26). Corretor comum continua LENDO e, no caso das origens, pode digitar
-- uma origem nova ao cadastrar um lead (ela entra na lista); mas não renomeia nem exclui.
-- Antes: as regras eram "ALL só por empresa" e as 4 funções de renomear/excluir não conferiam
-- quem chamava — um corretor renomeava uma origem e mudava a origem de TODOS os leads da empresa.

-- Gerente = quem gerencia uma equipe ativa.
create or replace function private.eh_gerente()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.equipes e
    where e.gerente_id = auth.uid() and e.arquivado_em is null
  )
$$;

-- As funções de renomear/excluir só rodam pra admin ou gerente.
do $$
declare
  nome_fn text;
  d text;
  novo text;
begin
  foreach nome_fn in array array[
    'public.renomear_origem(uuid,text)',
    'public.excluir_origem(uuid,boolean)',
    'public.renomear_produto(uuid,text)',
    'public.excluir_produto(uuid)'
  ] loop
    d := pg_get_functiondef(nome_fn::regprocedure);
    novo := regexp_replace(
      d,
      E'\nbegin\n',
      E'\nbegin\n  if not (private.eh_admin() or private.eh_gerente()) then\n    raise exception ''Só o dono ou o gerente podem alterar essa lista'';\n  end if;\n',
      ''
    );
    if novo = d then
      raise exception 'Não consegui ajustar % (texto da função mudou)', nome_fn;
    end if;
    execute novo;
  end loop;
end $$;

-- ORIGENS: todos da empresa leem e podem criar (cadastro de lead com origem nova); só admin/gerente alteram ou apagam.
drop policy if exists origens_por_org on public.origens;
create policy origens_select_org on public.origens
  for select to authenticated using (org_id = (select private.current_org_id()));
create policy origens_insert_org on public.origens
  for insert to authenticated with check (org_id = (select private.current_org_id()));
create policy origens_update_gestao on public.origens
  for update to authenticated
  using (org_id = (select private.current_org_id()) and ((select private.eh_admin()) or (select private.eh_gerente())))
  with check (org_id = (select private.current_org_id()) and ((select private.eh_admin()) or (select private.eh_gerente())));
create policy origens_delete_gestao on public.origens
  for delete to authenticated
  using (org_id = (select private.current_org_id()) and ((select private.eh_admin()) or (select private.eh_gerente())));

-- PRODUTOS: todos leem; só admin/gerente criam, alteram, apagam.
drop policy if exists produtos_por_org on public.produtos;
create policy produtos_select_org on public.produtos
  for select to authenticated using (org_id = (select private.current_org_id()));
create policy produtos_escrita_gestao on public.produtos
  for all to authenticated
  using (org_id = (select private.current_org_id()) and ((select private.eh_admin()) or (select private.eh_gerente())))
  with check (org_id = (select private.current_org_id()) and ((select private.eh_admin()) or (select private.eh_gerente())));

-- NÍVEIS DO FUNIL: todos leem; só admin/gerente alteram (o app nunca grava aqui; vem da criação da empresa).
drop policy if exists niveis_por_org on public.niveis;
create policy niveis_select_org on public.niveis
  for select to authenticated using (org_id = (select private.current_org_id()));
create policy niveis_escrita_gestao on public.niveis
  for all to authenticated
  using (org_id = (select private.current_org_id()) and ((select private.eh_admin()) or (select private.eh_gerente())))
  with check (org_id = (select private.current_org_id()) and ((select private.eh_admin()) or (select private.eh_gerente())));
