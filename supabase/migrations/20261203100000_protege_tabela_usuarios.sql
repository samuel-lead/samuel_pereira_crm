-- Brecha corrigida (Samuel, 03/12/26): a regra antiga da tabela "usuarios" deixava QUALQUER
-- pessoa da empresa alterar QUALQUER usuário — um corretor conseguia se promover a
-- administrador (e ver todos os leads, anulando o isolamento) editando a própria linha pela API.
-- Agora:
--   * ler: qualquer pessoa da empresa (como antes);
--   * criar/apagar: só administrador (a criação normal já passa pela função "criar-usuario",
--     que usa a chave de serviço e ignora estas regras);
--   * editar: administrador (qualquer usuário da própria empresa) ou a própria pessoa;
--   * e um gatilho impede quem NÃO é administrador de mexer em papel, função, páginas liberadas,
--     empresa, dono, super admin, equipe etc. — mesmo na própria linha.
-- Quem muda papel/permissões continua usando atualizar_permissoes_usuario() (só admin).

drop policy if exists usuarios_por_org on public.usuarios;

create policy usuarios_select_org on public.usuarios
  for select to authenticated
  using (org_id = (select private.current_org_id()));

create policy usuarios_insert_admin on public.usuarios
  for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.eh_admin()));

create policy usuarios_update_org on public.usuarios
  for update to authenticated
  using (
    org_id = (select private.current_org_id())
    and ((select private.eh_admin()) or id = (select auth.uid()))
  )
  with check (
    org_id = (select private.current_org_id())
    and ((select private.eh_admin()) or id = (select auth.uid()))
  );

create policy usuarios_delete_admin on public.usuarios
  for delete to authenticated
  using (org_id = (select private.current_org_id()) and (select private.eh_admin()));

create or replace function private.proteger_colunas_usuario()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  -- Sem pessoa logada (funções do sistema, cron, chave de serviço): liberado.
  if auth.uid() is null then
    return new;
  end if;

  -- Administrador e dono da plataforma: liberado.
  if private.eh_admin()
     or coalesce((select u.super_admin from public.usuarios u where u.id = auth.uid()), false) then
    return new;
  end if;

  if new.org_id is distinct from old.org_id
     or new.papel is distinct from old.papel
     or new.funcao is distinct from old.funcao
     or new.dono is distinct from old.dono
     or new.super_admin is distinct from old.super_admin
     or new.paginas_permitidas is distinct from old.paginas_permitidas
     or new.dias_reposicao is distinct from old.dias_reposicao
     or new.bonus_comissao_percentual is distinct from old.bonus_comissao_percentual then
    raise exception 'Você não tem permissão para alterar esse dado do usuário';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_proteger_colunas_usuario on public.usuarios;
create trigger trg_proteger_colunas_usuario
  before update on public.usuarios
  for each row execute function private.proteger_colunas_usuario();
