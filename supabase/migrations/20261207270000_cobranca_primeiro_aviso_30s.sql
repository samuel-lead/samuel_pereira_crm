-- Cobrança do lead de tráfego (Veend): o PRIMEIRO aviso pra responsável sai 30 segundos
-- depois do cadastro (a página de obrigado promete ligação em 1 minuto).
-- Os avisos seguintes continuam a cada 1min50s. O relógio passa a rodar a cada 10 segundos
-- pra o aviso sair perto dos 30s (antes rodava de minuto em minuto).
do $mig$
declare
  v_def text;
  v_novo text;
begin
  v_def := pg_get_functiondef('private.processar_avisos_agendados'::regproc);
  v_novo := replace(
    v_def,
    'coalesce(c.ultimo, l.created_at) + interval ''1 minute 50 seconds''',
    'coalesce(c.ultimo + interval ''1 minute 50 seconds'', l.created_at + interval ''30 seconds'')'
  );
  if v_novo = v_def then
    raise exception 'trecho do intervalo não encontrado na função';
  end if;
  execute v_novo;
end
$mig$;

select cron.alter_job(
  (select jobid from cron.job where jobname = 'avisos-leads-formulario'),
  schedule := '10 seconds'
);
