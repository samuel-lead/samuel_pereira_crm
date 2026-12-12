-- Samuel pediu (12/12/26): no CRM imobiliário o lead pode ter DOIS WhatsApps (ex.: o do
-- marido e o da esposa). WhatsApp 1 continua sendo leads.telefone_e164 (é ele que a busca,
-- os avisos e a checagem de duplicado usam). O 2º é opcional, com o nome de quem é.
alter table public.leads
  add column if not exists telefone2_e164 text,
  add column if not exists telefone2_nome text;

-- Nome curto de quem é o 2º WhatsApp (marido, esposa, sócio...) — folga de 60 letras.
alter table public.leads
  add constraint leads_telefone2_nome_tamanho check (telefone2_nome is null or char_length(telefone2_nome) <= 60);

-- O 2º número passa pela mesma limpeza do 1º (só dígitos, com 55, com o 9 que falta).
create or replace function public.normalizar_telefone_lead()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  new.telefone_e164 := public.normalizar_telefone(new.telefone_e164);
  new.telefone2_e164 := nullif(public.normalizar_telefone(new.telefone2_e164), '');
  new.telefone2_nome := nullif(btrim(new.telefone2_nome), '');
  return new;
end;
$function$;

drop trigger if exists trg_normalizar_telefone_lead on public.leads;
create trigger trg_normalizar_telefone_lead
  before insert or update of telefone_e164, telefone2_e164 on public.leads
  for each row execute function public.normalizar_telefone_lead();
