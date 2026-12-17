-- WhatsApp do representante (opcional): só pra o botão "Mandar o link" abrir a conversa com ele.
alter table public.representantes add column if not exists whatsapp text;
