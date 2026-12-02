-- Horário de pausa do prazo do corretor (SAAB, 02/12/26): lead que chega entre
-- meia-noite e 8h NÃO tem aviso nem troca de corretor. Prazo que estava correndo
-- quando a pausa começa também é encerrado (motivo 'noturno'), sem aviso/troca.
-- Horas em Brasília. Colunas: orgs.distribuicao_pausa_de / _ate (hora cheia,
-- 0..23; a pausa vai de "de" até antes de "ate"). Nulo = sem pausa.
alter table public.orgs
  add column if not exists distribuicao_pausa_de int,
  add column if not exists distribuicao_pausa_ate int;

create or replace function private.hora_em_pausa(p_quando timestamptz, p_de int, p_ate int)
returns boolean
language sql
immutable
as $$
  select case
    when p_de is null or p_ate is null then false
    when p_de < p_ate then extract(hour from p_quando at time zone 'America/Sao_Paulo') >= p_de
                       and extract(hour from p_quando at time zone 'America/Sao_Paulo') < p_ate
    else extract(hour from p_quando at time zone 'America/Sao_Paulo') >= p_de
      or extract(hour from p_quando at time zone 'America/Sao_Paulo') < p_ate
  end
$$;

do $$
declare
  d text;
  novo text;
begin
  d := pg_get_functiondef('private.processar_prazos_distribuicao()'::regprocedure);
  novo := d;

  novo := replace(
    novo,
    'o.distribuicao_aviso_min, o.distribuicao_troca_min',
    'o.distribuicao_aviso_min, o.distribuicao_troca_min, o.distribuicao_pausa_de, o.distribuicao_pausa_ate'
  );
  novo := replace(
    novo,
    'v_troca := r.distribuicao_troca_min;',
    'v_troca := r.distribuicao_troca_min;' || E'\n\n' ||
    '    -- Madrugada: lead que chegou na pausa (ou prazo que estava correndo quando ela começou) não tem aviso nem troca.' || E'\n' ||
    '    if private.hora_em_pausa(now(), r.distribuicao_pausa_de, r.distribuicao_pausa_ate)' || E'\n' ||
    '       or private.hora_em_pausa(r.atribuido_em, r.distribuicao_pausa_de, r.distribuicao_pausa_ate) then' || E'\n' ||
    '      update public.lead_distribuicoes set encerrado_em = now(), motivo = ''noturno'' where id = r.id;' || E'\n' ||
    '      continue;' || E'\n' ||
    '    end if;'
  );

  if novo = d
     or position('o.distribuicao_pausa_ate' in novo) = 0
     or position('hora_em_pausa(now()' in novo) = 0 then
    raise exception 'Não consegui ajustar processar_prazos_distribuicao (texto da função mudou)';
  end if;

  execute novo;
end $$;

update public.orgs set distribuicao_pausa_de = 0, distribuicao_pausa_ate = 8
where id = 'aa433ced-4767-4b7a-8c87-b5df5228a513';
