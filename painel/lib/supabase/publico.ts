import { createClient } from "@supabase/supabase-js";

// Cliente do banco SEM cookies — pra páginas públicas (link do formulário de
// captura). Sem cookie a página não depende de quem está olhando, então o Next
// consegue guardá-la pronta (cache) e abrir na hora, em vez de montar do zero a
// cada clique. Só enxerga o que o público já enxerga (policy iscas_select_publico).
export function createClientPublico() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
