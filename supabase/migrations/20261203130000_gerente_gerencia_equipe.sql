-- Gerente gerencia a equipe (Samuel, 03/12/26): além de ver, o gerente trabalha os leads dos
-- corretores da equipe dele (editar, anotar, mover de etapa) e pode passar o lead pra outro
-- corretor DA MESMA EQUIPE (nunca pra fora dela). Não apaga lead (soft delete = arquivar já é update).
-- Dono e administradores seguem podendo tudo.

-- Editar lead: o gerente edita leads de corretor da equipe; o novo responsável tem que ser da equipe.
drop policy if exists leads_update_dono_ou_admin on public.leads;
create policy leads_update_dono_ou_admin on public.leads
  for update
  using (
    org_id = (select private.current_org_id())
    and (
      (select private.eh_admin())
      or responsavel_id = (select auth.uid())
      or responsavel_id is null
      or responsavel_id in (select private.ids_equipe_do_gerente())
      or private.eh_closer_da_reuniao_ativa(id)
    )
  )
  with check (
    org_id = (select private.current_org_id())
    and (
      (select private.eh_admin())
      or responsavel_id = (select auth.uid())
      or responsavel_id in (select private.ids_equipe_do_gerente())
      or private.eh_closer_da_reuniao_ativa(id)
    )
  );

-- Anotações/ligações: o gerente registra e edita nos leads da equipe.
drop policy if exists interacoes_insert_dono_ou_admin on public.interacoes;
create policy interacoes_insert_dono_ou_admin on public.interacoes
  for insert
  with check (
    org_id = (select private.current_org_id())
    and (
      (select private.eh_admin())
      or exists (
        select 1 from public.leads l
        where l.id = interacoes.lead_id
          and (l.responsavel_id = (select auth.uid()) or l.responsavel_id in (select private.ids_equipe_do_gerente()))
      )
      or private.eh_closer_da_reuniao_ativa(lead_id)
    )
  );

drop policy if exists interacoes_update_dono_ou_admin on public.interacoes;
create policy interacoes_update_dono_ou_admin on public.interacoes
  for update
  using (
    org_id = (select private.current_org_id())
    and (
      (select private.eh_admin())
      or exists (
        select 1 from public.leads l
        where l.id = interacoes.lead_id
          and (l.responsavel_id = (select auth.uid()) or l.responsavel_id in (select private.ids_equipe_do_gerente()))
      )
      or private.eh_closer_da_reuniao_ativa(lead_id)
    )
  )
  with check (
    org_id = (select private.current_org_id())
    and (
      (select private.eh_admin())
      or exists (
        select 1 from public.leads l
        where l.id = interacoes.lead_id
          and (l.responsavel_id = (select auth.uid()) or l.responsavel_id in (select private.ids_equipe_do_gerente()))
      )
      or private.eh_closer_da_reuniao_ativa(lead_id)
    )
  );
