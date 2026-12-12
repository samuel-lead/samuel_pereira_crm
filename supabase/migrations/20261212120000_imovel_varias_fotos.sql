-- Samuel pediu (12/12/26): no CRM imobiliário, cadastrar o imóvel com VÁRIAS fotos
-- (até 10). Antes só existia uma (imoveis.foto_url). Agora cada foto é uma linha em
-- imovel_fotos; imoveis.foto_url continua existindo e guarda a CAPA (primeira foto),
-- pra lista de imóveis, o card do lead etc. seguirem funcionando sem mudar nada.
-- Foto removida não é apagada: só ganha removida_em (o arquivo fica no storage).
create table public.imovel_fotos (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  imovel_id uuid not null references public.imoveis(id),
  url text not null,
  caminho text not null,
  ordem integer not null default 0,
  removida_em timestamptz,
  created_at timestamptz not null default now()
);

create index imovel_fotos_imovel_idx on public.imovel_fotos (imovel_id) where removida_em is null;
create index imovel_fotos_org_idx on public.imovel_fotos (org_id);

alter table public.imovel_fotos enable row level security;

-- Mesma regra do imóvel (só a própria empresa) e a foto só pode apontar pra um
-- imóvel DA MESMA empresa (senão alguém poderia pendurar foto em imóvel alheio).
create policy imovel_fotos_por_org on public.imovel_fotos for all
  using (org_id = (select private.current_org_id()))
  with check (
    org_id = (select private.current_org_id())
    and exists (select 1 from public.imoveis i where i.id = imovel_fotos.imovel_id and i.org_id = imovel_fotos.org_id)
  );

-- Limite de 10 fotos ativas por imóvel, garantido no banco (não só na tela).
create or replace function private.imovel_fotos_limite()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  perform pg_advisory_xact_lock(hashtext('imovel_fotos:' || new.imovel_id::text));
  if new.removida_em is null
     and (select count(*) from public.imovel_fotos
           where imovel_id = new.imovel_id and removida_em is null
             and id is distinct from new.id) >= 10 then
    raise exception 'Máximo de 10 fotos por imóvel';
  end if;
  return new;
end;
$$;

create trigger trg_imovel_fotos_limite
  before insert or update of removida_em on public.imovel_fotos
  for each row execute function private.imovel_fotos_limite();

-- Mantém imoveis.foto_url = capa (a primeira foto ativa); sem foto, fica vazio.
create or replace function private.imovel_fotos_sincroniza_capa()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_imovel uuid := coalesce(new.imovel_id, old.imovel_id);
begin
  update public.imoveis
     set foto_url = (select f.url from public.imovel_fotos f
                      where f.imovel_id = v_imovel and f.removida_em is null
                      order by f.ordem, f.created_at limit 1)
   where id = v_imovel;
  return null;
end;
$$;

create trigger trg_imovel_fotos_sincroniza_capa
  after insert or update of ordem, removida_em, url on public.imovel_fotos
  for each row execute function private.imovel_fotos_sincroniza_capa();

-- As fotos que já existiam (uma por imóvel, guardadas em foto_url) viram a primeira
-- foto da galeria. O arquivo mora no storage com o próprio id do imóvel como nome.
insert into public.imovel_fotos (org_id, imovel_id, url, caminho, ordem)
select i.org_id, i.id, i.foto_url, i.id::text, 0
  from public.imoveis i
 where i.foto_url is not null;
