-- Imobiliário: nova etapa "Aprovado" logo depois de "Documentação/Análise"
-- no Pré-vendas (Samuel, 14/12/26). Padrão de todas as empresas
-- imobiliárias, as que já existem e as novas (a função criar-cliente também
-- cria a etapa).
--
-- O número da etapa é 16 (os números 11 a 15 já são usados pelo funil da
-- Inove Gôndolas, e o código usa 4 = visita marcada, 9 = Base etc.). A
-- posição na tela (entre "Documentação/Análise" e "Topou visita") é decidida
-- no painel, em lib/niveis.ts.
-- Sem número visível ("numerado = false"), igual a "Documentação/Análise",
-- pra não mudar o "Nível N" de nenhuma etapa que já existe.

alter table public.niveis drop constraint niveis_ordem_check;
alter table public.niveis add constraint niveis_ordem_check check (ordem >= 0 and ordem <= 16);

insert into public.niveis (org_id, ordem, nome, definicao, prazo_dias, destino_ao_estourar, etiqueta_wpp, numerado, destacado)
select
  o.id,
  16,
  'Aprovado',
  'Documentação e análise aprovadas; lead liberado pra seguir pra visita',
  null,
  null,
  'Aprovado',
  false,
  false
from public.orgs o
where o.publico = 'imobiliario'
  and not exists (select 1 from public.niveis n where n.org_id = o.id and n.ordem = 16);
