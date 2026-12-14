"use server";

import { revalidatePath } from "next/cache";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { traduzirErro } from "@/lib/traduzir-erro";
import { ehImobiliario } from "@/lib/terminologia";

export type EstadoPlantao = { erro: string | null };

// Plantão de leads (SAAB, 14/12/26): o administrador escolhe na mão quais corretores entram no
// rodízio automático. O banco também barra (função salvar_plantao_distribuicao); isto dá mensagem clara.
export async function salvarPlantao(corretoresIds: string[]): Promise<EstadoPlantao> {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.papel !== "admin") return { erro: "Só administradores podem fazer isso" };
  if (!ehImobiliario(usuario.publico_org)) return { erro: "O plantão só existe no CRM imobiliário" };
  if (corretoresIds.length === 0) return { erro: "Escolha pelo menos um corretor para receber os leads" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("salvar_plantao_distribuicao", { p_recebem: [...new Set(corretoresIds)] });
  if (error) return { erro: traduzirErro(error.message) };

  revalidatePath("/configuracoes");
  return { erro: null };
}
