-- Veend: texto do passo 2 da página "Vamos te ligar agora" (Samuel, 07/12/26).
update iscas
set pagina_obrigado = jsonb_set(
  pagina_obrigado,
  '{passos,1}',
  to_jsonb('**Marcamos uma reunião** com nosso especialista no melhor horário para você.'::text)
)
where slug = 'campanha-veend';
