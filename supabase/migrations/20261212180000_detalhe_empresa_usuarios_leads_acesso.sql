-- Samuel (12/12/26): tela de detalhe da empresa (dono) mais completa — total de leads da empresa,
-- leads de cada pessoa e o último acesso de cada uma. Mesmas funções de antes, com colunas a mais.
drop function if exists public.detalhe_org_super_admin(uuid);
create function public.detalhe_org_super_admin(p_org_id uuid)
returns table(
  id uuid, nome text, status text, publico text, criado_em timestamptz,
  ultima_atividade_em timestamptz, dia_vencimento smallint, mensalidade_valor numeric,
  ultimo_pagamento_em timestamptz, total_leads bigint
)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select
    o.id,
    o.nome,
    o.status,
    o.publico,
    o.created_at,
    greatest(
      (select max(l.created_at) from public.leads l where l.org_id = o.id),
      (select max(i.created_at) from public.interacoes i where i.org_id = o.id),
      (select max(h.created_at) from public.nivel_historico h where h.org_id = o.id)
    ) as ultima_atividade_em,
    o.dia_vencimento,
    o.mensalidade_valor,
    o.ultimo_pagamento_em,
    (select count(*) from public.leads l2 where l2.org_id = o.id and l2.arquivado_em is null) as total_leads
  from public.orgs o
  where private.eh_super_admin()
    and o.id = p_org_id;
$function$;
revoke execute on function public.detalhe_org_super_admin(uuid) from public, anon;
grant execute on function public.detalhe_org_super_admin(uuid) to authenticated, service_role;

drop function if exists public.listar_usuarios_org_super_admin(uuid);
create function public.listar_usuarios_org_super_admin(p_org_id uuid)
returns table(
  id uuid, nome text, email text, papel text, funcao text, criado_em timestamptz,
  ultimo_acesso_em timestamptz, total_leads bigint
)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select
    u.id,
    u.nome,
    au.email,
    u.papel,
    u.funcao,
    u.created_at,
    au.last_sign_in_at,
    (select count(*) from public.leads l
      where l.org_id = p_org_id and l.responsavel_id = u.id and l.arquivado_em is null) as total_leads
  from public.usuarios u
  join auth.users au on au.id = u.id
  where private.eh_super_admin()
    and u.org_id = p_org_id
  order by u.papel desc, u.created_at asc;
$function$;
revoke execute on function public.listar_usuarios_org_super_admin(uuid) from public, anon;
grant execute on function public.listar_usuarios_org_super_admin(uuid) to authenticated, service_role;
