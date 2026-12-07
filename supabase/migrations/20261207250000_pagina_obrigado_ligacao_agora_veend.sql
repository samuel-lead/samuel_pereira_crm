-- Samuel (07/12/26): página pós-cadastro do formulário da Veend vira "VAMOS TE LIGAR AGORA":
-- contagem regressiva de 1 minuto, o número que a pessoa digitou, e 2 passos.
-- Coluna nova iscas.pagina_obrigado (jsonb); sem ela, o agradecimento simples de sempre.
alter table public.iscas add column if not exists pagina_obrigado jsonb;

update public.iscas
   set pagina_obrigado = jsonb_build_object(
         'tipo', 'ligacao_agora',
         'empresa', 'Veend',
         'segundos', 60,
         'passos', jsonb_build_array(
           '**Atenda a ligação.** É rápida: entendemos o seu momento como corretor.',
           '**Marcamos a reunião** com um estrategista no melhor horário para você.')),
       updated_at = now()
 where slug = 'campanha-veend' and org_id = '1cc080fd-055d-4f8b-950c-7537cf4f0064';
