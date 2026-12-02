-- Desfaz a migration 20261204200000 (gerente edita a própria equipe): Samuel disse que era só
-- uma pergunta, não um pedido. Volta a política de leitura de equipes, a trava de usuarios e
-- remove as funções criadas.
drop function if exists public.salvar_equipe_gerente(uuid, text, uuid[]);
drop function if exists public.ids_gerentes_da_org();

drop policy if exists equipes_select_org on public.equipes;
create policy equipes_select_org on public.equipes
  for select to authenticated
  using (org_id = (select private.current_org_id()));

drop function if exists private.minha_equipe_id();

do $$
declare
  d text;
  novo text;
begin
  d := pg_get_functiondef('private.proteger_colunas_usuario()'::regprocedure);
  novo := replace(
    d,
    'or (new.equipe_id is distinct from old.equipe_id and coalesce(current_setting(''private.gerente_edita_equipe'', true), '''') <> ''sim'')',
    'or new.equipe_id is distinct from old.equipe_id'
  );
  if novo = d then raise exception 'Não encontrei o trecho pra desfazer em proteger_colunas_usuario'; end if;
  execute novo;
end $$;
