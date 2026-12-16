"use server";

import { revalidatePath } from "next/cache";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { ORG_ID_SAMUEL } from "@/lib/scripts-sdr";
import { etapaValida } from "@/lib/sucesso-cliente/etapas";

// Move um cliente (lead vendido) de uma etapa do Sucesso do Cliente pra outra.
// Devolve uma mensagem de erro em texto, ou null se deu certo.
export async function moverClienteSucesso(leadId: string, etapa: string): Promise<string | null> {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.org_id !== ORG_ID_SAMUEL) return "Sem permissão.";
  if (usuario.papel !== "admin" && !usuario.super_admin) return "Só admin mexe no Sucesso do Cliente.";
  if (!etapaValida(etapa)) return "Etapa inválida.";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .update({ sucesso_etapa: etapa, sucesso_etapa_em: new Date().toISOString() })
    .eq("id", leadId)
    .eq("org_id", ORG_ID_SAMUEL)
    .eq("status", "vendido")
    .select("id");

  if (error) return "Não consegui mover o cliente. Tenta de novo.";
  if (!data || data.length === 0) return "Cliente não encontrado.";

  revalidatePath("/sucesso-do-cliente");
  return null;
}
