-- Samuel (12/12/26): a tela Empresas (dono da plataforma) mostra também quantos usuários e quantos
-- leads ativos cada cliente tem. Mesma função de antes, com duas colunas a mais.
drop function if exists public.listar_organizacoes_super_admin();

create function public.listar_organizacoes_super_admin()
returns table(
  id uuid, nome text, status text, publico text, criado_em timestamptz,
  admin_nome text, admin_email text, ultima_atividade_em timestamptz,
  dia_vencimento smallint, mensalidade_valor numeric, ultimo_pagamento_em timestamptz,
  total_usuarios bigint, total_leads bigint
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
    u.nome as admin_nome,
    au.email as admin_email,
    greatest(
      (select max(l.created_at) from public.leads l where l.org_id = o.id),
      (select max(i.created_at) from public.interacoes i where i.org_id = o.id),
      (select max(h.created_at) from public.nivel_historico h where h.org_id = o.id)
    ) as ultima_atividade_em,
    o.dia_vencimento,
    o.mensalidade_valor,
    o.ultimo_pagamento_em,
    (select count(*) from public.usuarios u3 where u3.org_id = o.id) as total_usuarios,
    (select count(*) from public.leads l2 where l2.org_id = o.id and l2.arquivado_em is null) as total_leads
  from public.orgs o
  left join lateral (
    select u2.id, u2.nome
    from public.usuarios u2
    where u2.org_id = o.id and u2.papel = 'admin'
    order by u2.created_at asc
    limit 1
  ) u on true
  left join auth.users au on au.id = u.id
  where private.eh_super_admin()
    and o.id <> (select org_id from public.usuarios where id = auth.uid())
  order by o.created_at desc;
$function$;

revoke execute on function public.listar_organizacoes_super_admin() from public, anon;
grant execute on function public.listar_organizacoes_super_admin() to authenticated, service_role;
