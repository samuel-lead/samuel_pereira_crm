-- Link do Instagram mostrado (botão "Siga no Instagram") na tela de agradecimento do formulário.
alter table public.iscas add column if not exists instagram_url text;

update public.iscas set instagram_url = 'https://instagram.com/saab.imobiliaria', updated_at = now()
where org_id = 'aa433ced-4767-4b7a-8c87-b5df5228a513' and slug in ('saab', 'reserva-do-parque');
