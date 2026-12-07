-- Samuel (07/12/26): "estaria dentro da sua realidade financeira" vira "cabe na sua realidade financeira".
update public.iscas
   set perguntas = jsonb_build_array(jsonb_build_object(
         'id', 'investimento',
         'rotulo', 'O investimento inicial único para usar o CRM por 6 meses é de R$ 3.000. Esse investimento hoje cabe na sua realidade financeira?',
         'tipo', 'opcoes',
         'opcoes', jsonb_build_array('Sim, consigo investir', 'Consigo investir parcialmente', 'Não consigo investir'),
         'obrigatoria', true)),
       updated_at = now()
 where slug = 'crm-para-corretor' and org_id = 'a26cfaff-8e96-4300-87c2-8fc527ef755c';
