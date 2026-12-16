-- CRM do Samuel (15/12/26), duas mudanças só na empresa dele (mentoria):
--
-- 1) "Sem conversa iniciada" ganha Dia 1 a Dia 5 no Pré-vendas (cada dia é uma
--    coluna). Nível 1 vira "Dia 1"; Dia 2 a Dia 5 são os níveis 17 a 20 (11 a
--    16 já têm dono: Inove Gôndolas e imobiliário). A POSIÇÃO no funil (entre 1
--    e 2) é tratada no código por posicaoNoFunil() em painel/lib/niveis.ts.
-- 2) "No-show" e "Precisa reagendar" saem do Pré-vendas e vão pro Vendas.
--
-- Cada mudança é ligada por um interruptor na empresa (orgs.funil_dias_abordagem
-- e orgs.no_show_em_vendas), então nenhuma outra empresa muda.

alter table public.orgs add column if not exists funil_dias_abordagem boolean not null default false;
alter table public.orgs add column if not exists no_show_em_vendas boolean not null default false;

update public.orgs
set funil_dias_abordagem = true, no_show_em_vendas = true
where id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c';

alter table public.niveis drop constraint if exists niveis_ordem_check;
alter table public.niveis add constraint niveis_ordem_check check (ordem >= 0 and ordem <= 20);

update public.niveis
set nome = 'Sem conversa iniciada - Dia 1',
    definicao = 'Primeiro dia de abordagem: mensagem enviada, lead ainda não respondeu',
    etiqueta_wpp = 'Sem conversa iniciada - Dia 1'
where org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c' and ordem = 1;

insert into public.niveis (org_id, ordem, nome, definicao, etiqueta_wpp, numerado, destacado)
select 'a26cfaff-8e96-4300-87c2-8fc527ef755c', v.ordem, v.nome, v.definicao, v.nome, false, false
from (values
  (17, 'Sem conversa iniciada - Dia 2', 'Segundo dia de abordagem'),
  (18, 'Sem conversa iniciada - Dia 3', 'Terceiro dia de abordagem'),
  (19, 'Sem conversa iniciada - Dia 4', 'Quarto dia de abordagem'),
  (20, 'Sem conversa iniciada - Dia 5', 'Quinto dia de abordagem')
) as v(ordem, nome, definicao)
on conflict (org_id, ordem) do nothing;
