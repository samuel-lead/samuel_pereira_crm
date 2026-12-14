-- SAAB (14/12/26): plantão de leads. O administrador escolhe, na mão, quais corretores
-- entram no rodízio automático de leads de formulário/tráfego (ex.: plantão de sábado e domingo).
-- Quem está desmarcado não recebe lead novo nem recebe lead trocado dos outros. Não mexe nos
-- leads que o corretor já tem. Padrão = true: ninguém sai do rodízio sem o administrador pedir.
alter table public.usuarios
  add column if not exists recebe_distribuicao boolean not null default true;

-- A fila (novo lead e troca por falta de atendimento) passa a considerar só quem está de plantão.
-- Mesma função de antes, com a condição a mais no filtro de corretores.
do $$
declare
  v_def text;
begin
  foreach v_def in array array['private.distribuir_lead_novo', 'private.processar_prazos_distribuicao'] loop
    declare
      v_novo text := pg_get_functiondef(v_def::regproc);
    begin
      if position('u.recebe_distribuicao' in v_novo) > 0 then continue; end if;
      if position('and u.papel <> ''admin''' in v_novo) = 0 then
        raise exception 'Filtro de corretores não encontrado em %', v_def;
      end if;
      execute replace(v_novo, 'and u.papel <> ''admin''', 'and u.recebe_distribuicao and u.papel <> ''admin''');
    end;
  end loop;
end $$;

-- Salva de uma vez quem está de plantão. Só administrador, só empresa com o rodízio ligado.
-- Mexe só em quem entra no rodízio (corretor comum: nem admin, nem gerente de equipe).
create or replace function public.salvar_plantao_distribuicao(p_recebem uuid[])
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_org uuid := private.current_org_id();
  v_ativa boolean;
  v_marcados int;
begin
  if not private.eh_admin() then
    raise exception 'Só administradores podem escolher quem recebe os leads';
  end if;

  select o.distribuicao_automatica_leads into v_ativa from public.orgs o where o.id = v_org;
  if not coalesce(v_ativa, false) then
    raise exception 'A distribuição automática de leads não está ligada nessa empresa';
  end if;

  select count(*) into v_marcados
  from public.usuarios u
  where u.org_id = v_org
    and u.id = any (p_recebem)
    and u.papel <> 'admin'
    and coalesce(u.super_admin, false) = false
    and not exists (select 1 from public.equipes eq where eq.gerente_id = u.id and eq.arquivado_em is null);
  if v_marcados = 0 then
    raise exception 'Escolha pelo menos um corretor para receber os leads';
  end if;

  update public.usuarios u
     set recebe_distribuicao = (u.id = any (p_recebem))
   where u.org_id = v_org
     and u.papel <> 'admin'
     and coalesce(u.super_admin, false) = false
     and not exists (select 1 from public.equipes eq where eq.gerente_id = u.id and eq.arquivado_em is null)
     and u.recebe_distribuicao is distinct from (u.id = any (p_recebem));
end;
$$;
revoke execute on function public.salvar_plantao_distribuicao(uuid[]) from public, anon;
grant execute on function public.salvar_plantao_distribuicao(uuid[]) to authenticated, service_role;
