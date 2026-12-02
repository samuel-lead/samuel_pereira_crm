-- Gerente de equipe não recebe lead da distribuição automática (Samuel, 04/12/26):
-- o rodízio e a troca por prazo só escolhem corretores — não admin, não super admin
-- e não quem é gerente de uma equipe ativa.
do $$
declare
  v_def text;
  v_novo text;
  f text;
begin
  foreach f in array array['private.distribuir_lead_novo()', 'private.processar_prazos_distribuicao()'] loop
    v_def := pg_get_functiondef(f::regprocedure);
    v_novo := replace(
      v_def,
      'and coalesce(u.super_admin, false) = false',
      'and coalesce(u.super_admin, false) = false
    and not exists (select 1 from public.equipes eq where eq.gerente_id = u.id and eq.arquivado_em is null)'
    );
    if v_novo = v_def then
      raise exception 'Trecho não encontrado em %', f;
    end if;
    execute v_novo;
  end loop;
end $$;

-- Vinicius Ferreira Candido (SAAB) é só gerente: sem função de corretor, como os gerentes cadastrados pelo painel.
update public.usuarios set funcao = null
where id = '475d65cb-fbea-4ccd-b473-6caf42e7f0bd' and org_id = 'aa433ced-4767-4b7a-8c87-b5df5228a513';

-- Equipe "TUBARAO" da SAAB: criada e arquivada em 02/12, vazia; Samuel pediu pra tirar de vez.
delete from public.equipes
where id = 'b452eab0-5cf0-4701-a130-0386ca1832b5' and org_id = 'aa433ced-4767-4b7a-8c87-b5df5228a513'
  and nome = 'TUBARAO' and arquivado_em is not null
  and not exists (select 1 from public.usuarios where equipe_id = 'b452eab0-5cf0-4701-a130-0386ca1832b5');
