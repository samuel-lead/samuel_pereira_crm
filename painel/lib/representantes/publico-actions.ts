"use server";

import { createClientPublico } from "@/lib/supabase/publico";
import { normalizarTelefone, telefoneValido } from "@/lib/telefone";

// Ações da tela do representante (sem login). Quem protege é o banco: as funções só aceitam o
// código secreto do link e só mexem nos leads daquele representante.
type Resposta = { ok: boolean; mensagem: string; jaExistia?: boolean };

function tokenOk(token: unknown) {
  return typeof token === "string" && token.length >= 20 && token.length <= 200;
}

export async function cadastrarLeadRepresentante(
  token: string,
  nome: string,
  whatsapp: string,
  veioDe: string,
  observacao: string
): Promise<Resposta> {
  if (!tokenOk(token)) return { ok: false, mensagem: "Link inválido." };
  const nomeLimpo = (nome ?? "").trim();
  if (!nomeLimpo) return { ok: false, mensagem: "Escreva o nome." };
  const tel = normalizarTelefone(whatsapp ?? "");
  if (!telefoneValido(tel)) return { ok: false, mensagem: "WhatsApp inválido. Confira o DDD e o número." };

  const { data, error } = await createClientPublico().rpc("representante_cadastrar_lead", {
    p_token: token,
    p_nome: nomeLimpo.slice(0, 120),
    p_telefone_e164: tel,
    p_veio_de: (veioDe ?? "").trim().slice(0, 120),
    p_observacao: (observacao ?? "").trim().slice(0, 1000),
  });
  if (error) {
    const m = error.message ?? "";
    if (m.includes("Muitos cadastros")) return { ok: false, mensagem: "Muitos cadastros em pouco tempo. Tente de novo daqui a pouco." };
    if (m.includes("Link inválido")) return { ok: false, mensagem: "Esse link foi desativado. Fale com a empresa." };
    return { ok: false, mensagem: "Não consegui salvar agora. Tente de novo." };
  }
  const jaExistia = (data as { ja_existia?: boolean } | null)?.ja_existia === true;
  return {
    ok: true,
    jaExistia,
    mensagem: jaExistia ? "Esse contato já estava no CRM da empresa. Avisei a equipe." : "Lead cadastrado!",
  };
}

export async function registrarVendaRepresentante(token: string, leadId: string, valor: number): Promise<Resposta> {
  if (!tokenOk(token)) return { ok: false, mensagem: "Link inválido." };
  if (typeof leadId !== "string" || leadId.length < 30) return { ok: false, mensagem: "Lead inválido." };
  if (!Number.isFinite(valor) || valor <= 0 || valor > 100000000) return { ok: false, mensagem: "Escreva o valor da venda." };

  const { error } = await createClientPublico().rpc("representante_registrar_venda", {
    p_token: token,
    p_lead_id: leadId,
    p_valor: valor,
  });
  if (error) {
    const m = error.message ?? "";
    if (m.includes("já está como vendido")) return { ok: false, mensagem: "Esse lead já está como vendido." };
    if (m.includes("Link inválido")) return { ok: false, mensagem: "Esse link foi desativado. Fale com a empresa." };
    return { ok: false, mensagem: "Não consegui registrar agora. Tente de novo." };
  }
  return { ok: true, mensagem: "Venda registrada! Parabéns." };
}

export async function recarregarRepresentante(token: string) {
  if (!tokenOk(token)) return null;
  const { data } = await createClientPublico().rpc("representante_dados", { p_token: token });
  return (data as DadosRepresentante | null) ?? null;
}

export type LeadRepresentante = {
  id: string;
  nome: string;
  telefone: string | null;
  criado_em: string;
  vendido: boolean;
  valor: number | null;
};
export type DadosRepresentante = { nome: string; empresa: string; leads: LeadRepresentante[] };
