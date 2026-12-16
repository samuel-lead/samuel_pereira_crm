"use server";

import { revalidatePath } from "next/cache";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { ORG_ID_SAMUEL } from "@/lib/scripts-sdr";
import { etapaValida, statusValido, engajamentoValido, renovacaoValida, aplicarMovimento } from "@/lib/sucesso-cliente/etapas";

// Move um cliente entre as abas do Sucesso do Cliente. Só o Onboarding é exclusivo; Renovação e
// Embaixador são cópias do Acompanhamento (ver aplicarMovimento). Devolve uma mensagem de erro em
// texto, ou null se deu certo.
export async function moverClienteSucesso(leadId: string, destino: string, origem: string): Promise<string | null> {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.org_id !== ORG_ID_SAMUEL) return "Sem permissão.";
  if (usuario.papel !== "admin" && !usuario.super_admin) return "Só admin mexe no Sucesso do Cliente.";
  if (!etapaValida(destino) || !etapaValida(origem)) return "Etapa inválida.";

  const supabase = await createClient();
  const { data: atual, error: erroLeitura } = await supabase
    .from("leads")
    .select("sucesso_etapa, sucesso_em_renovacao, sucesso_embaixador")
    .eq("id", leadId)
    .eq("org_id", ORG_ID_SAMUEL)
    .eq("status", "vendido")
    .maybeSingle();
  if (erroLeitura) return "Não consegui mover o cliente. Tenta de novo.";
  if (!atual) return "Cliente não encontrado.";

  const novo = aplicarMovimento(
    {
      etapa: atual.sucesso_etapa === "acompanhamento" ? "acompanhamento" : "onboarding",
      em_renovacao: atual.sucesso_em_renovacao ?? false,
      embaixador: atual.sucesso_embaixador ?? false,
    },
    destino,
    origem
  );

  const { error } = await supabase
    .from("leads")
    .update({
      sucesso_etapa: novo.etapa,
      sucesso_em_renovacao: novo.em_renovacao,
      sucesso_embaixador: novo.embaixador,
      sucesso_etapa_em: new Date().toISOString(),
    })
    .eq("id", leadId)
    .eq("org_id", ORG_ID_SAMUEL)
    .eq("status", "vendido");

  if (error) return "Não consegui mover o cliente. Tenta de novo.";
  revalidatePath("/sucesso-do-cliente");
  return null;
}

export type DadosSucesso = {
  prazo_final: string | null; // "AAAA-MM-DD"
  encontros_feitos: number;
  encontros_total: number | null;
  status: string | null;
  engajamento: string | null;
  link_pasta: string | null;
  depoimento: boolean;
  indicacao: boolean;
  renovacao: string | null;
  observacao: string | null;
  // Só valem pra quem já saiu do Onboarding (cópias nas abas Renovação e Embaixador).
  em_renovacao: boolean;
  embaixador: boolean;
};

// Salva os campos do card do cliente (planilha de Sucesso do Cliente). null = deu certo.
export async function salvarDadosSucesso(leadId: string, d: DadosSucesso): Promise<string | null> {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.org_id !== ORG_ID_SAMUEL) return "Sem permissão.";
  if (usuario.papel !== "admin" && !usuario.super_admin) return "Só admin mexe no Sucesso do Cliente.";

  if (d.prazo_final && !/^\d{4}-\d{2}-\d{2}$/.test(d.prazo_final)) return "Prazo final inválido.";
  if (!Number.isInteger(d.encontros_feitos) || d.encontros_feitos < 0) return "Encontros feitos inválido.";
  if (d.encontros_total !== null && (!Number.isInteger(d.encontros_total) || d.encontros_total < 0)) {
    return "Total de encontros inválido.";
  }
  if (d.status && !statusValido(d.status)) return "Status inválido.";
  if (d.engajamento && !engajamentoValido(d.engajamento)) return "Engajamento inválido.";
  if (d.renovacao && !renovacaoValida(d.renovacao)) return "Renovação inválida.";

  let link = d.link_pasta?.trim() || null;
  if (link) {
    if (!/^https?:\/\//i.test(link)) link = `https://${link}`;
    if (link.length > 500) return "Link muito grande.";
  }
  const observacao = d.observacao?.trim() ? d.observacao.trim().slice(0, 2000) : null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .update({
      sucesso_prazo_final: d.prazo_final || null,
      sucesso_encontros_feitos: d.encontros_feitos,
      sucesso_encontros_total: d.encontros_total,
      sucesso_status: d.status || null,
      sucesso_engajamento: d.engajamento || null,
      sucesso_link_pasta: link,
      sucesso_depoimento: d.depoimento,
      sucesso_indicacao: d.indicacao,
      sucesso_renovacao: d.renovacao || null,
      sucesso_observacao: observacao,
      sucesso_em_renovacao: d.em_renovacao,
      sucesso_embaixador: d.embaixador,
    })
    .eq("id", leadId)
    .eq("org_id", ORG_ID_SAMUEL)
    .eq("status", "vendido")
    .select("id");

  if (error) return "Não consegui salvar. Tenta de novo.";
  if (!data || data.length === 0) return "Cliente não encontrado.";
  revalidatePath("/sucesso-do-cliente");
  return null;
}

// Define a duração (em meses) de um produto — Configurações > Produtos. Com a duração, todo
// cliente novo desse produto já entra em Sucesso do Cliente com o prazo final calculado, e os
// clientes antigos desse produto sem prazo também são preenchidos. null = deu certo.
export async function definirDuracaoProduto(produtoId: string, meses: number | null): Promise<string | null> {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.org_id !== ORG_ID_SAMUEL) return "Sem permissão.";
  if (meses !== null && (!Number.isInteger(meses) || meses < 1 || meses > 120)) {
    return "A duração precisa ser entre 1 e 120 meses.";
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("definir_duracao_produto", { p_produto_id: produtoId, p_meses: meses });
  if (error) return "Não consegui salvar a duração. Tenta de novo.";
  revalidatePath("/configuracoes");
  revalidatePath("/sucesso-do-cliente");
  return null;
}
