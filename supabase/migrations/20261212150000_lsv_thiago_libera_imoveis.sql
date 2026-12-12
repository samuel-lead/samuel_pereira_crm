-- Samuel (12/12/26): na LSV Imóveis só os administradores e o Thiago (captador) cadastram imóvel.
-- Os administradores já veem a página Imóveis; os demais membros não têm "imoveis" nas páginas
-- liberadas, então não veem o menu nem abrem a tela. Aqui libera pro Thiago Coelho.
update public.usuarios
   set paginas_permitidas = array_append(paginas_permitidas, 'imoveis')
 where org_id = '48e31efa-d5f0-4b75-82a7-0f07bfb0cd4f'
   and nome = 'THIAGO COELHO'
   and not ('imoveis' = any(paginas_permitidas));
