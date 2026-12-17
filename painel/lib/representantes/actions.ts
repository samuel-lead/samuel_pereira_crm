"use server";

import { revalidatePath } from "next/cache";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { ehGondolas } from "@/lib/terminologia";
import { normalizarTelefone, telefoneValido } from "@/lib/telefone";

// Gestão dos representantes (só admin da Inove Gôndolas). Cada um ganha um link próprio.
async function contextoAdmin() {
  const { usuario } = await usuarioAutenticado();
  if (!usuario) return null;
  const admin = usuario.papel === "admin" || usuario.super_admin === true;
  if (!admin || !ehGondolas(usuario.publico_org)) return null;
  return { usuario, supabase: await createClient() };
}

export async function criarRepresentante(nome: string, whatsapp: string): Promise<{ erro: string | null }> {
  const ctx = await contextoAdmin();
  if (!ctx) return { erro: "Sem permissão." };
  const nomeLimpo = (nome ?? "").trim();
  if (!nomeLimpo) return { erro: "Escreva o nome do representante." };

  // WhatsApp obrigatório (Samuel, 17/12/26): o CRM vai avisar o representante por ele (lead parado, atrasado...).
  if (!(whatsapp ?? "").trim()) return { erro: "Informe o WhatsApp do representante. Ele é obrigatório." };
  const tel = normalizarTelefone(whatsapp);
  if (!telefoneValido(tel)) return { erro: "WhatsApp inválido. Confira o DDD e o número." };

  // Os leads dele ficam no nome do closer da empresa (Elton); se não houver, de quem cadastrou.
  const { data: closer } = await ctx.supabase
    .from("usuarios")
    .select("id")
    .eq("org_id", ctx.usuario.org_id)
    .eq("papel", "admin")
    .eq("funcao", "closer")
    .limit(1)
    .maybeSingle();

  const { error } = await ctx.supabase.from("representantes").insert({
    org_id: ctx.usuario.org_id,
    usuario_id: closer?.id ?? ctx.usuario.id,
    nome: nomeLimpo.slice(0, 120),
    whatsapp: tel,
  });
  if (error) return { erro: "Não consegui cadastrar agora. Tente de novo." };
  revalidatePath("/representantes");
  return { erro: null };
}

export async function alternarRepresentante(id: string, ativo: boolean): Promise<{ erro: string | null }> {
  const ctx = await contextoAdmin();
  if (!ctx) return { erro: "Sem permissão." };
  const { error } = await ctx.supabase.from("representantes").update({ ativo }).eq("id", id).eq("org_id", ctx.usuario.org_id);
  if (error) return { erro: "Não consegui salvar." };
  revalidatePath("/representantes");
  return { erro: null };
}

// Se o link vazar: troca o código. O link antigo para de funcionar na hora.
export async function gerarNovoLinkRepresentante(id: string): Promise<{ erro: string | null }> {
  const ctx = await contextoAdmin();
  if (!ctx) return { erro: "Sem permissão." };
  const novo = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const { error } = await ctx.supabase.from("representantes").update({ token: novo }).eq("id", id).eq("org_id", ctx.usuario.org_id);
  if (error) return { erro: "Não consegui gerar o novo link." };
  revalidatePath("/representantes");
  return { erro: null };
}

export async function arquivarRepresentante(id: string): Promise<{ erro: string | null }> {
  const ctx = await contextoAdmin();
  if (!ctx) return { erro: "Sem permissão." };
  const { error } = await ctx.supabase
    .from("representantes")
    .update({ arquivado_em: new Date().toISOString(), ativo: false })
    .eq("id", id)
    .eq("org_id", ctx.usuario.org_id);
  if (error) return { erro: "Não consegui remover." };
  revalidatePath("/representantes");
  return { erro: null };
}
