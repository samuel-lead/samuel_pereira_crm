"use server";

import { revalidatePath } from "next/cache";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { traduzirErro } from "@/lib/traduzir-erro";
import { ehImobiliario } from "@/lib/terminologia";

export type EstadoEquipe = { erro: string | null };

// Equipes (Samuel, 03/12/26): só administrador, só no CRM imobiliário. O banco também
// barra (policies equipes_* e trigger de usuarios), isto aqui é pra dar mensagem clara.
async function contextoAdminImobiliario() {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.papel !== "admin") {
    return { erro: "Só administradores podem fazer isso" as const };
  }
  if (!ehImobiliario(usuario.publico_org)) {
    return { erro: "Equipes só existem no CRM imobiliário" as const };
  }
  return { erro: null, usuario, supabase: await createClient() };
}

export async function criarEquipe(nome: string): Promise<EstadoEquipe> {
  const ctx = await contextoAdminImobiliario();
  if (ctx.erro) return { erro: ctx.erro };
  const { supabase, usuario } = ctx;

  const nomeLimpo = nome.trim().slice(0, 80);
  if (!nomeLimpo) return { erro: "Dê um nome pra equipe" };

  const { data: existentes } = await supabase
    .from("equipes")
    .select("id, nome")
    .eq("org_id", usuario.org_id)
    .is("arquivado_em", null);
  if ((existentes ?? []).some((e) => e.nome.trim().toLowerCase() === nomeLimpo.toLowerCase())) {
    return { erro: "Já existe uma equipe com esse nome" };
  }

  const { error } = await supabase.from("equipes").insert({ org_id: usuario.org_id, nome: nomeLimpo });
  if (error) return { erro: traduzirErro(error.message) };

  revalidatePath("/configuracoes");
  return { erro: null };
}

// Salva tudo da equipe de uma vez: nome, gerente e corretores.
export async function salvarEquipe(
  equipeId: string,
  nome: string,
  gerenteId: string | null,
  membrosIds: string[]
): Promise<EstadoEquipe> {
  const ctx = await contextoAdminImobiliario();
  if (ctx.erro) return { erro: ctx.erro };
  const { supabase, usuario } = ctx;

  const nomeLimpo = nome.trim().slice(0, 80);
  if (!nomeLimpo) return { erro: "Dê um nome pra equipe" };

  const [{ data: equipes }, { data: usuarios }] = await Promise.all([
    supabase.from("equipes").select("id, nome, gerente_id").eq("org_id", usuario.org_id).is("arquivado_em", null),
    supabase.from("usuarios").select("id, nome, papel, equipe_id").eq("org_id", usuario.org_id),
  ]);

  const equipe = (equipes ?? []).find((e) => e.id === equipeId);
  if (!equipe) return { erro: "Equipe não encontrada" };
  if ((equipes ?? []).some((e) => e.id !== equipeId && e.nome.trim().toLowerCase() === nomeLimpo.toLowerCase())) {
    return { erro: "Já existe outra equipe com esse nome" };
  }

  const porId = new Map((usuarios ?? []).map((u) => [u.id, u]));
  const membros = [...new Set(membrosIds)];

  if (gerenteId) {
    const gerente = porId.get(gerenteId);
    if (!gerente) return { erro: "Gerente não encontrado" };
    if (gerente.papel === "admin") {
      return { erro: `${gerente.nome} é administrador e já vê tudo. Escolha um usuário comum como gerente.` };
    }
    if (membros.includes(gerenteId)) {
      return { erro: `${gerente.nome} não pode ser gerente e corretor da mesma equipe` };
    }
    const outra = (equipes ?? []).find((e) => e.id !== equipeId && e.gerente_id === gerenteId);
    if (outra) return { erro: `${gerente.nome} já é gerente da equipe "${outra.nome}"` };
  }
  for (const id of membros) {
    const u = porId.get(id);
    if (!u) return { erro: "Corretor não encontrado" };
    if (u.papel === "admin") return { erro: `${u.nome} é administrador e não entra numa equipe` };
    const eGerenteDeOutra = (equipes ?? []).find((e) => e.id !== equipeId && e.gerente_id === id);
    if (eGerenteDeOutra) {
      return { erro: `${u.nome} é gerente da equipe "${eGerenteDeOutra.nome}" e não pode ser corretor de outra` };
    }
  }

  const { error: erroEquipe } = await supabase
    .from("equipes")
    .update({ nome: nomeLimpo, gerente_id: gerenteId })
    .eq("id", equipeId)
    .eq("org_id", usuario.org_id);
  if (erroEquipe) return { erro: traduzirErro(erroEquipe.message) };

  // Quem saiu da equipe (e o próprio gerente, que não é corretor) fica sem equipe.
  const saindo = (usuarios ?? [])
    .filter((u) => u.equipe_id === equipeId && !membros.includes(u.id))
    .map((u) => u.id);
  if (gerenteId && porId.get(gerenteId)?.equipe_id && !saindo.includes(gerenteId)) saindo.push(gerenteId);
  if (saindo.length > 0) {
    const { error } = await supabase.from("usuarios").update({ equipe_id: null }).in("id", saindo).eq("org_id", usuario.org_id);
    if (error) return { erro: traduzirErro(error.message) };
  }
  // Quem entrou (mesmo vindo de outra equipe) passa a ser desta.
  if (membros.length > 0) {
    const { error } = await supabase.from("usuarios").update({ equipe_id: equipeId }).in("id", membros).eq("org_id", usuario.org_id);
    if (error) return { erro: traduzirErro(error.message) };
  }

  revalidatePath("/configuracoes");
  revalidatePath("/dashboard");
  return { erro: null };
}

// Soft delete (regra do projeto: nada é apagado): a equipe some da lista e os corretores ficam sem equipe.
export async function arquivarEquipe(equipeId: string): Promise<EstadoEquipe> {
  const ctx = await contextoAdminImobiliario();
  if (ctx.erro) return { erro: ctx.erro };
  const { supabase, usuario } = ctx;

  const { error: erroUsuarios } = await supabase
    .from("usuarios")
    .update({ equipe_id: null })
    .eq("equipe_id", equipeId)
    .eq("org_id", usuario.org_id);
  if (erroUsuarios) return { erro: traduzirErro(erroUsuarios.message) };

  const { error } = await supabase
    .from("equipes")
    .update({ arquivado_em: new Date().toISOString(), gerente_id: null })
    .eq("id", equipeId)
    .eq("org_id", usuario.org_id);
  if (error) return { erro: traduzirErro(error.message) };

  revalidatePath("/configuracoes");
  revalidatePath("/dashboard");
  return { erro: null };
}
