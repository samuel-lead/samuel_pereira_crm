-- Samuel (07/12/26): o formulário BIO da Ketlyn (link do Instagram) passa a ter o
-- botão "Falar no WhatsApp" depois do cadastro, igual aos outros formulários dela.
update public.iscas
   set whatsapp_contato_e164 = '5562991612661',
       whatsapp_mensagem = 'Olá! Vim do link da bio e quero saber mais informações. Quero fazer uma simulação para adquirir um imóvel.',
       updated_at = now()
 where id = '1d49d5fa-3402-45b4-86eb-5eb9e3f3e6ec' and slug = 'bio'
   and org_id = '475cb573-f3de-48a7-ae91-e45824c60514';
