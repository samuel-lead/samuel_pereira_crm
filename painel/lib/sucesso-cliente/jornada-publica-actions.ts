"use server";

import { createClientPublico } from "@/lib/supabase/publico";

// O cliente dá uma nota de 0 a 10 na página da jornada dele (sem login). Quem protege é o banco:
// a função só aceita o código secreto certo e uma nota por dia. Devolve uma mensagem pro cliente.
export async function enviarNotaJornada(
  token: string,
  nota: number,
  comentario: string
): Promise<{ ok: boolean; mensagem: string }> {
  if (typeof token !== "string" || token.length < 20 || token.length > 200) {
    return { ok: false, mensagem: "Link inválido." };
  }
  if (!Number.isInteger(nota) || nota < 0 || nota > 10) {
    return { ok: false, mensagem: "Escolha uma nota de 0 a 10." };
  }
  const { data, error } = await createClientPublico().rpc("jornada_enviar_nps", {
    p_token: token,
    p_nota: nota,
    p_comentario: (comentario ?? "").slice(0, 1000),
  });
  if (error) return { ok: false, mensagem: "Não consegui enviar agora. Tenta de novo em instantes." };
  if (data === "recente") return { ok: false, mensagem: "Você já enviou uma nota hoje. Obrigado!" };
  if (data !== "ok") return { ok: false, mensagem: "Link inválido." };
  return { ok: true, mensagem: "Obrigado! Sua nota chegou até nós." };
}
