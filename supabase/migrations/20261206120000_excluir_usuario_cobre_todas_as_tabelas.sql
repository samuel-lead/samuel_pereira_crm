-- Samuel (03/12/26): "não consigo excluir o usuário" (Luiz Paulo, transferindo pra Julia).
-- A função só conhecia 8 das 28 tabelas ligadas a um usuário; a rotina diária do SDR
-- (rotina_diaria_status) e outras criadas depois travavam o delete por chave estrangeira.
-- Agora cobre TODAS: o que é histórico de negócio (vendas, leads, distribuições, propostas,
-- reuniões, unidades, conexão do Google) passa pra quem recebe a transferência; o que é
-- só do usuário (rotina do dia, tempo de página, pendências do agente, lembretes pessoais,
-- notificações) some junto com ele.

create or replace function public.excluir_usuario(usuario_id_alvo uuid, transferir_para uuid default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  org_do_chamador uuid;
  papel_do_chamador text;
  super_admin_do_chamador boolean;
  org_do_alvo uuid;
  super_admin_do_alvo boolean;
  dono_do_alvo boolean;
  org_do_destino uuid;
  tem_vinculo boolean;
begin
  org_do_chamador := private.current_org_id();

  select papel, super_admin into papel_do_chamador, super_admin_do_chamador
  from public.usuarios where id = auth.uid();

  if papel_do_chamador is distinct from 'admin' then
    raise exception 'Só administradores podem excluir usuários';
  end if;

  select org_id, super_admin, dono into org_do_alvo, super_admin_do_alvo, dono_do_alvo
  from public.usuarios where id = usuario_id_alvo;

  if org_do_alvo is null or org_do_alvo <> org_do_chamador then
    raise exception 'Usuário não encontrado nessa organização';
  end if;

  if super_admin_do_alvo and not super_admin_do_chamador then
    raise exception 'Você não pode excluir o dono da plataforma';
  end if;

  if dono_do_alvo and not super_admin_do_chamador then
    raise exception 'Você não pode excluir o dono da empresa';
  end if;

  if usuario_id_alvo = auth.uid() then
    raise exception 'Você não pode excluir seu próprio usuário';
  end if;

  select exists(
    select 1 from public.leads where usuario_id = usuario_id_alvo or responsavel_id = usuario_id_alvo or sdr_abordagem_id = usuario_id_alvo
    union all
    select 1 from public.interacoes where usuario_id = usuario_id_alvo
    union all
    select 1 from public.reunioes where usuario_id = usuario_id_alvo or closer_id = usuario_id_alvo
    union all
    select 1 from public.comandos where usuario_id = usuario_id_alvo
    union all
    select 1 from public.nivel_historico where usuario_id = usuario_id_alvo
    union all
    select 1 from public.imoveis where usuario_id = usuario_id_alvo
    union all
    select 1 from public.unidades_imovel where usuario_id = usuario_id_alvo
    union all
    select 1 from public.iscas where usuario_id = usuario_id_alvo or responsavel_fixo_id = usuario_id_alvo
    union all
    select 1 from public.bonus_sdr_config where usuario_id = usuario_id_alvo
    union all
    select 1 from public.venda_recebimentos where usuario_id = usuario_id_alvo
    union all
    select 1 from public.lead_vendas_extras where usuario_id = usuario_id_alvo
    union all
    select 1 from public.lead_propostas_pdf where usuario_id = usuario_id_alvo
    union all
    select 1 from public.lead_distribuicoes where usuario_id = usuario_id_alvo
    union all
    select 1 from public.google_calendar_conexoes where conectado_por = usuario_id_alvo
  ) into tem_vinculo;

  if tem_vinculo then
    if transferir_para is null then
      raise exception 'Esse usuário tem leads ou atividades vinculadas a ele. Escolha alguém pra transferir antes de excluir.';
    end if;

    if transferir_para = usuario_id_alvo then
      raise exception 'Escolha um usuário diferente pra transferir';
    end if;

    select org_id into org_do_destino from public.usuarios where id = transferir_para;
    if org_do_destino is null or org_do_destino <> org_do_chamador then
      raise exception 'Usuário de destino não encontrado nessa organização';
    end if;

    update public.leads set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.leads set responsavel_id = transferir_para where responsavel_id = usuario_id_alvo;
    update public.leads set sdr_abordagem_id = transferir_para where sdr_abordagem_id = usuario_id_alvo;
    update public.interacoes set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.reunioes set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.reunioes set closer_id = transferir_para where closer_id = usuario_id_alvo;
    update public.comandos set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.nivel_historico set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.imoveis set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.unidades_imovel set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.iscas set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.iscas set responsavel_fixo_id = transferir_para where responsavel_fixo_id = usuario_id_alvo;
    update public.bonus_sdr_config set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.venda_recebimentos set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.lead_vendas_extras set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.lead_propostas_pdf set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.lead_distribuicoes set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
    update public.google_calendar_conexoes set conectado_por = transferir_para where conectado_por = usuario_id_alvo;
    -- Avisos agendados que ainda não saíram não devem ir pra outra pessoa: cancela.
    update public.avisos_lead_agendados
       set cancelado_em = now(), motivo = 'usuario_excluido'
     where usuario_id = usuario_id_alvo and enviado_em is null and cancelado_em is null;
    update public.avisos_lead_agendados set usuario_id = transferir_para where usuario_id = usuario_id_alvo;
  else
    delete from public.avisos_lead_agendados where usuario_id = usuario_id_alvo;
  end if;

  -- Tira o usuário da lista de quem é avisado quando lead chega pelas iscas.
  update public.iscas set avisar_ao_chegar = array_remove(avisar_ao_chegar, usuario_id_alvo)
   where usuario_id_alvo = any(avisar_ao_chegar);

  -- Coisas que são só dele.
  delete from public.rotina_diaria_status where usuario_id = usuario_id_alvo;
  delete from public.tempos_pagina where usuario_id = usuario_id_alvo;
  delete from public.agente_pendencias where usuario_id = usuario_id_alvo;
  delete from public.lembretes_pessoais_enviados where usuario_id = usuario_id_alvo;
  delete from public.push_notificacoes_enviadas where usuario_id = usuario_id_alvo;
  delete from public.push_subscriptions where usuario_id = usuario_id_alvo;
  delete from public.metas_config where usuario_id = usuario_id_alvo;
  delete from public.metas_mensais where usuario_id = usuario_id_alvo;
  delete from public.usuarios where id = usuario_id_alvo;
  delete from auth.users where id = usuario_id_alvo;
end;
$$;
