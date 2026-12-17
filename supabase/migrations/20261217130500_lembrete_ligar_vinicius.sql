-- Samuel (17/12/26): lembrete único no WhatsApp dele, hoje (17/12) às 18h (21:00 UTC),
-- pra ligar pro Vinícius. O próprio job se apaga depois de rodar.
select cron.schedule(
  'lembrete-ligar-vinicius-2026-12-17',
  '0 21 17 12 *',
  $job$
    select private.chamar_enviar_whatsapp(
      '31f5b5d4-b3f0-4de3-82c1-2473800613bc',
      E'📞 *Ligar pro Vinícius*\n\nOi, Samuel! Chegou a hora:\n\n🕕 Às 18:00\n\n📝 *O que fazer:*\n• Ligar pro Vinícius'
    );
    select cron.unschedule('lembrete-ligar-vinicius-2026-12-17');
  $job$
);
