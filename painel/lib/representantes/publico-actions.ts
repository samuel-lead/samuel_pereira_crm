"use server";

import { createClientPublico } from "@/lib/supabase/publico";
import { normalizarTelefone, telefoneValido } from "@/lib/telefone";

// Ações da tela do representante (sem login). Quem protege é o banco: as funções só aceitam o
// código secreto do link e só mexem nos leads daquele representante.
type Resposta = { ok: boolean; mensagem: string; jaExistia?: boolean; leadId?: string | null };

function tokenOk(token: unknown) {
  return typeof token === "string" && token.length >= 20 && token.length <= 200;
}

function dataOk(d: unknown): string | null {
  return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

function traduzir(m: string, padrao: string): string {
  if (m.includes("Muitos cadastros")) return "Muitos cadastros em pouco tempo. Tente de novo daqui a pouco.";
  if (m.includes("Link inválido")) return "Esse link foi desativado. Fale com a empresa.";
  if (m.includes("no futuro")) return "A data não pode ser no futuro.";
  if (m.includes("muito antiga")) return "Data muito antiga.";
  if (m.includes("já está em outro lead")) return "Esse WhatsApp já está em outro lead.";
  if (m.includes("Lead não encontrado")) return "Lead não encontrado.";
  if (m.includes("já virou venda")) return "Esse lead já virou venda. Corrija a venda, se precisar.";
  return padrao;
}

export async function cadastrarLeadRepresentante(
  token: string,
  nome: string,
  whatsapp: string,
  veioDe: string,
  observacao: string,
  data: string | null
): Promise<Resposta> {
  if (!tokenOk(token)) return { ok: false, mensagem: "Link inválido." };
  const nomeLimpo = (nome ?? "").trim();
  if (!nomeLimpo) return { ok: false, mensagem: "Escreva o nome." };
  const tel = normalizarTelefone(whatsapp ?? "");
  if (!telefoneValido(tel)) return { ok: false, mensagem: "WhatsApp inválido. Confira o DDD e o número." };

  const { data: r, error } = await createClientPublico().rpc("representante_cadastrar_lead", {
    p_token: token,
    p_nome: nomeLimpo.slice(0, 120),
    p_telefone_e164: tel,
    p_veio_de: (veioDe ?? "").trim().slice(0, 120),
    p_observacao: (observacao ?? "").trim().slice(0, 1000),
    p_data: dataOk(data),
  });
  if (error) return { ok: false, mensagem: traduzir(error.message ?? "", "Não consegui salvar agora. Tente de novo.") };
  const res = r as { ja_existia?: boolean; lead_id?: string | null } | null;
  const jaExistia = res?.ja_existia === true;
  return {
    ok: true,
    jaExistia,
    leadId: res?.lead_id ?? null,
    mensagem: jaExistia ? "Esse contato já estava no CRM da empresa. Avisei a equipe." : "Lead cadastrado!",
  };
}

export async function registrarVendaRepresentante(
  token: string,
  leadId: string,
  valor: number,
  data: string | null
): Promise<Resposta> {
  if (!tokenOk(token)) return { ok: false, mensagem: "Link inválido." };
  if (typeof leadId !== "string" || leadId.length < 30) return { ok: false, mensagem: "Lead inválido." };
  if (!Number.isFinite(valor) || valor <= 0 || valor > 100000000) return { ok: false, mensagem: "Escreva o valor da venda." };

  const { error } = await createClientPublico().rpc("representante_registrar_venda", {
    p_token: token,
    p_lead_id: leadId,
    p_valor: valor,
    p_data: dataOk(data),
  });
  if (error) return { ok: false, mensagem: traduzir(error.message ?? "", "Não consegui registrar agora. Tente de novo.") };
  return { ok: true, mensagem: "Venda registrada!" };
}

export async function registrarPropostaRepresentante(
  token: string,
  leadId: string,
  valor: number,
  data: string | null,
  observacao: string
): Promise<Resposta> {
  if (!tokenOk(token)) return { ok: false, mensagem: "Link inválido." };
  if (typeof leadId !== "string" || leadId.length < 30) return { ok: false, mensagem: "Lead inválido." };
  if (!Number.isFinite(valor) || valor <= 0 || valor > 100000000) return { ok: false, mensagem: "Escreva o valor da proposta." };

  const { error } = await createClientPublico().rpc("representante_registrar_proposta", {
    p_token: token,
    p_lead_id: leadId,
    p_valor: valor,
    p_data: dataOk(data),
    p_obs: (observacao ?? "").trim().slice(0, 500),
  });
  if (error) return { ok: false, mensagem: traduzir(error.message ?? "", "Não consegui registrar agora. Tente de novo.") };
  return { ok: true, mensagem: "Proposta registrada!" };
}

export async function desfazerPropostaRepresentante(token: string, leadId: string): Promise<Resposta> {
  if (!tokenOk(token)) return { ok: false, mensagem: "Link inválido." };
  const { error } = await createClientPublico().rpc("representante_desfazer_proposta", { p_token: token, p_lead_id: leadId });
  if (error) return { ok: false, mensagem: traduzir(error.message ?? "", "Não consegui desfazer agora.") };
  return { ok: true, mensagem: "Proposta desfeita." };
}

export async function desfazerVendaRepresentante(token: string, leadId: string): Promise<Resposta> {
  if (!tokenOk(token)) return { ok: false, mensagem: "Link inválido." };
  const { error } = await createClientPublico().rpc("representante_desfazer_venda", { p_token: token, p_lead_id: leadId });
  if (error) return { ok: false, mensagem: traduzir(error.message ?? "", "Não consegui desfazer agora.") };
  return { ok: true, mensagem: "Venda desfeita." };
}

export async function editarLeadRepresentante(
  token: string,
  leadId: string,
  nome: string,
  whatsapp: string,
  veioDe: string
): Promise<Resposta> {
  if (!tokenOk(token)) return { ok: false, mensagem: "Link inválido." };
  const nomeLimpo = (nome ?? "").trim();
  if (!nomeLimpo) return { ok: false, mensagem: "Escreva o nome." };
  const tel = normalizarTelefone(whatsapp ?? "");
  if (!telefoneValido(tel)) return { ok: false, mensagem: "WhatsApp inválido. Confira o DDD e o número." };
  const { error } = await createClientPublico().rpc("representante_editar_lead", {
    p_token: token,
    p_lead_id: leadId,
    p_nome: nomeLimpo.slice(0, 120),
    p_telefone_e164: tel,
    p_veio_de: (veioDe ?? "").trim().slice(0, 120),
  });
  if (error) return { ok: false, mensagem: traduzir(error.message ?? "", "Não consegui salvar agora.") };
  return { ok: true, mensagem: "Dados salvos." };
}

export async function adicionarNotaRepresentante(token: string, leadId: string, texto: string): Promise<Resposta> {
  if (!tokenOk(token)) return { ok: false, mensagem: "Link inválido." };
  if (!(texto ?? "").trim()) return { ok: false, mensagem: "Escreva a anotação." };
  const { error } = await createClientPublico().rpc("representante_adicionar_nota", {
    p_token: token,
    p_lead_id: leadId,
    p_texto: texto.trim().slice(0, 2000),
  });
  if (error) return { ok: false, mensagem: traduzir(error.message ?? "", "Não consegui salvar agora.") };
  return { ok: true, mensagem: "Anotação salva." };
}

export async function recarregarRepresentante(token: string) {
  if (!tokenOk(token)) return null;
  const { data } = await createClientPublico().rpc("representante_dados", { p_token: token });
  return (data as DadosRepresentante | null) ?? null;
}

export async function carregarLeadRepresentante(token: string, leadId: string) {
  if (!tokenOk(token)) return null;
  const { data, error } = await createClientPublico().rpc("representante_lead", { p_token: token, p_lead_id: leadId });
  if (error) return null;
  return (data as FichaLead | null) ?? null;
}

export type LeadRepresentante = {
  id: string;
  nome: string;
  telefone: string | null;
  criado_em: string;
  vendido: boolean;
  valor: number | null;
  vendido_em: string | null;
  proposta: boolean;
  proposta_valor: number | null;
  proposta_em: string | null;
  etapa: string;
  veio_de: string | null;
};
export type DadosRepresentante = { nome: string; empresa: string; leads: LeadRepresentante[] };
export type FichaLead = {
  id: string;
  nome: string;
  telefone: string | null;
  veio_de: string | null;
  criado_em: string;
  vendido: boolean;
  valor: number | null;
  vendido_em: string | null;
  proposta: boolean;
  tem_proposta: boolean;
  proposta_valor: number | null;
  proposta_em: string | null;
  proposta_obs: string | null;
  etapa: string;
  notas: { id: string; texto: string; em: string }[];
};
