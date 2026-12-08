-- Samuel (07/12/26): cobrança da Elizabeth — o primeiro aviso continua em 30 segundos
-- e os seguintes passam de 1min50s para 1 minuto. Teto de 15 avisos continua.
do $mig$
declare
  v_def text;
  v_novo text;
begin
  v_def := pg_get_functiondef('private.processar_avisos_agendados'::regproc);
  v_novo := replace(
    v_def,
    'c.ultimo + interval ''1 minute 50 seconds''',
    'c.ultimo + interval ''1 minute'''
  );
  if v_novo = v_def then
    raise exception 'trecho do intervalo não encontrado na função';
  end if;
  execute v_novo;
end
$mig$;
