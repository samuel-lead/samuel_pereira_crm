import type { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

// Ids dos corretores das equipes que esta pessoa gerencia (vazio = não é gerente).
export async function idsDaEquipeDoGerente(supabase: SupabaseServerClient, gerenteId: string): Promise<string[]> {
  const { data: equipes } = await supabase
    .from("equipes")
    .select("id")
    .eq("gerente_id", gerenteId)
    .is("arquivado_em", null);
  if (!equipes?.length) return [];
  const { data } = await supabase
    .from("usuarios")
    .select("id")
    .in(
      "equipe_id",
      equipes.map((e) => e.id)
    );
  return (data ?? []).map((u) => u.id as string);
}

// A pessoa é gerente de quem é responsável por este lead?
export async function souGerenteDe(
  supabase: SupabaseServerClient,
  gerenteId: string,
  responsavelId: string | null
): Promise<boolean> {
  if (!responsavelId) return false;
  return (await idsDaEquipeDoGerente(supabase, gerenteId)).includes(responsavelId);
}

// A pessoa gerencia alguma equipe ativa? (gerente também edita as listas da empresa, ex.: origens)
export async function ehGerenteDeEquipe(supabase: SupabaseServerClient, usuarioId: string): Promise<boolean> {
  const { data } = await supabase
    .from("equipes")
    .select("id")
    .eq("gerente_id", usuarioId)
    .is("arquivado_em", null)
    .limit(1);
  return (data ?? []).length > 0;
}
