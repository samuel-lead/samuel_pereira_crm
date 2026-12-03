-- Samuel (03/12/26): no card do lead que veio do formulário de tráfego (Veend), mostrar
-- de qual ANÚNCIO ele veio. O Meta põe o nome do anúncio/campanha/conjunto na URL
-- (parâmetros utm_*); o formulário lê da URL e grava aqui. Só quem tem a URL com os
-- parâmetros ganha a informação — lead manual/importado/sem parâmetro fica vazio.

alter table public.leads add column if not exists anuncio_info jsonb;

-- Chamada pelo formulário público (sem login), logo depois de criar o lead. Só aceita
-- as chaves conhecidas, corta o tamanho, só grava se o lead é desse formulário, foi
-- criado há pouco (15 min) e ainda não tem anúncio — ninguém sobrescreve depois.
create or replace function public.registrar_anuncio_lead(p_slug text, p_lead_id uuid, p_anuncio jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_isca record;
  v_info jsonb := '{}'::jsonb;
  v_k text;
begin
  select * into v_isca from iscas
   where slug = p_slug and ativo = true and arquivado_em is null;
  if v_isca is null then
    return;
  end if;
  if p_anuncio is null or jsonb_typeof(p_anuncio) <> 'object' then
    return;
  end if;

  foreach v_k in array array['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ad_id'] loop
    if nullif(trim(p_anuncio ->> v_k), '') is not null then
      v_info := v_info || jsonb_build_object(v_k, left(trim(p_anuncio ->> v_k), 200));
    end if;
  end loop;

  if v_info = '{}'::jsonb then
    return;
  end if;

  update leads
     set anuncio_info = v_info
   where id = p_lead_id
     and org_id = v_isca.org_id
     and isca_id = v_isca.id
     and anuncio_info is null
     and created_at > now() - interval '15 minutes';
end;
$$;
