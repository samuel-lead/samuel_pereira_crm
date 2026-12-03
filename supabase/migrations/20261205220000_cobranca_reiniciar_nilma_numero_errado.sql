-- Os 15 lembretes da manhã de 03/12 foram pro número errado da Elizabeth (com um 9 a mais) e não chegaram.
-- Ficam guardados como "perdidos" e não contam no teto, pra cobrança recomeçar no número certo.
alter table public.avisos_lead_agendados drop constraint if exists avisos_lead_agendados_tipo_check;
alter table public.avisos_lead_agendados
  add constraint avisos_lead_agendados_tipo_check check (tipo in ('chegou', 'ligar', 'sem_atualizacao', 'cobranca', 'cobranca_perdida'));
drop index if exists public.avisos_lead_agendados_unico;
create unique index avisos_lead_agendados_unico
  on public.avisos_lead_agendados (lead_id, usuario_id, tipo) where tipo not in ('cobranca', 'cobranca_perdida');

update public.avisos_lead_agendados
   set tipo = 'cobranca_perdida', motivo = 'numero_errado'
 where lead_id = '36a7c625-7068-40d5-a79c-6fcca87bc13f' and tipo = 'cobranca';
