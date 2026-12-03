-- Samuel: a cobrança de 2 em 2 minutos pra Elizabeth só começa às 9h (Brasília) da manhã
-- seguinte. Lead que chegar antes disso não entra na cobrança.
update public.iscas
   set lembretes_desde = '2026-12-03 09:00:00-03'::timestamptz
 where slug = 'campanha-veend';
