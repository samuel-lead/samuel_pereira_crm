"use server";

import { revalidatePath } from "next/cache";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import type { VendaExtra } from "@/lib/leads/actions";
import { ORG_ID_SAMUEL } from "@/lib/scripts-sdr";
import { etapaValida, statusValido, engajamentoValido, renovacaoValida } from "@/lib/sucesso-cliente/etapas";

// Muda a aba principal de um cliente (arrastar). Devolve uma mensagem de erro em texto, ou null
// se deu certo.
export async function moverClienteSucesso(leadId: string, destino: string): Promise<string | null> {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.org_id !== ORG_ID_SAMUEL) return "Sem permissão.";
  if (usuario.papel !== "admin" && !usuario.super_admin) return "Só admin mexe no Sucesso do Cliente.";
  if (!etapaValida(destino)) return "Etapa inválida.";

  const supabase = await createClient();
  const { data: atual, error: erroLeitura } = await supabase
    .from("leads")
    .select("sucesso_tambem_em")
    .eq("id", leadId)
    .eq("org_id", ORG_ID_SAMUEL)
    .eq("status", "vendido")
    .maybeSingle();
  if (erroLeitura) return "Não consegui mover o cliente. Tenta de novo.";
  if (!atual) return "Cliente não encontrado.";

  const copias = ((atual.sucesso_tambem_em as string[] | null) ?? []).filter((a) => a !== destino);
  const { error } = await supabase
    .from("leads")
    .update({ sucesso_etapa: destino, sucesso_tambem_em: copias, sucesso_etapa_em: new Date().toISOString() })
    .eq("id", leadId)
    .eq("org_id", ORG_ID_SAMUEL)
    .eq("status", "vendido");

  if (error) return "Não consegui mover o cliente. Tenta de novo.";
  revalidatePath("/sucesso-do-cliente");
  return null;
}

// Tira a cópia do cliente de uma aba (o cliente continua na aba principal dele).
export async function tirarCopiaSucesso(leadId: string, aba: string): Promise<string | null> {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.org_id !== ORG_ID_SAMUEL) return "Sem permissão.";
  if (usuario.papel !== "admin" && !usuario.super_admin) return "Só admin mexe no Sucesso do Cliente.";
  if (!etapaValida(aba)) return "Etapa inválida.";

  const supabase = await createClient();
  const { data: atual } = await supabase
    .from("leads")
    .select("sucesso_tambem_em")
    .eq("id", leadId)
    .eq("org_id", ORG_ID_SAMUEL)
    .eq("status", "vendido")
    .maybeSingle();
  if (!atual) return "Cliente não encontrado.";

  const copias = ((atual.sucesso_tambem_em as string[] | null) ?? []).filter((a) => a !== aba);
  const { error } = await supabase
    .from("leads")
    .update({ sucesso_tambem_em: copias })
    .eq("id", leadId)
    .eq("org_id", ORG_ID_SAMUEL);
  if (error) return "Não consegui tirar da aba. Tenta de novo.";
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
  // Cópias em outras abas (só quando o Samuel marca à mão).
  tambem_em: string[];
  proximo_passo: string | null;
  proximo_contato: string | null; // "AAAA-MM-DD"
  // Obrigatório quando a renovação é "não renovou".
  motivo_perda: string | null;
  // Dia em que o cliente cancelou ("AAAA-MM-DD") — base do cálculo de churn. Obrigatório quando "não renovou".
  churn_em: string | null;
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
  if (!d.tambem_em.every((a) => etapaValida(a))) return "Aba inválida.";
  if (d.proximo_contato && !/^\d{4}-\d{2}-\d{2}$/.test(d.proximo_contato)) return "Data do próximo contato inválida.";
  if (d.renovacao === "nao_renovou" && !d.motivo_perda?.trim()) return "Escolha o motivo de o cliente não ter renovado.";
  if (d.renovacao === "nao_renovou" && !(d.churn_em && /^\d{4}-\d{2}-\d{2}$/.test(d.churn_em))) return "Informe a data em que o cliente cancelou.";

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
      sucesso_tambem_em: Array.from(new Set(d.tambem_em)),
      sucesso_proximo_passo: d.proximo_passo?.trim() ? d.proximo_passo.trim().slice(0, 200) : null,
      sucesso_proximo_contato: d.proximo_contato || null,
      sucesso_motivo_perda: d.renovacao === "nao_renovou" && d.motivo_perda?.trim() ? d.motivo_perda.trim().slice(0, 600) : null,
      sucesso_churn_em: d.renovacao === "nao_renovou" ? d.churn_em : null,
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

// Marca/desmarca "já peguei depoimento" ou "já peguei indicação" direto no card do cliente.
export async function marcarSucesso(leadId: string, campo: string, valor: boolean): Promise<string | null> {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.org_id !== ORG_ID_SAMUEL) return "Sem permissão.";
  if (usuario.papel !== "admin" && !usuario.super_admin) return "Só admin mexe no Sucesso do Cliente.";
  if (campo !== "depoimento" && campo !== "indicacao") return "Campo inválido.";

  const supabase = await createClient();
  const { error } = await supabase
    .from("leads")
    .update(campo === "depoimento" ? { sucesso_depoimento: valor } : { sucesso_indicacao: valor })
    .eq("id", leadId)
    .eq("org_id", ORG_ID_SAMUEL)
    .eq("status", "vendido");
  if (error) return "Não consegui salvar. Tenta de novo.";
  revalidatePath("/sucesso-do-cliente");
  return null;
}

// Compras do cliente (vendas extras + pagamentos de cada uma) e produtos do CRM, pra janela do
// cliente no Sucesso do Cliente registrar "comprou novamente".
export async function carregarComprasCliente(
  leadId: string
): Promise<{ erro: string | null; vendasExtras: VendaExtra[]; produtos: string[] }> {
  const vazio = { vendasExtras: [] as VendaExtra[], produtos: [] as string[] };
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.org_id !== ORG_ID_SAMUEL) return { erro: "Sem permissão.", ...vazio };
  if (usuario.papel !== "admin" && !usuario.super_admin) return { erro: "Só admin mexe no Sucesso do Cliente.", ...vazio };

  const supabase = await createClient();
  const [{ data: extras }, { data: pagamentos }, { data: produtosData }] = await Promise.all([
    supabase
      .from("lead_vendas_extras")
      .select("id, produto, valor_venda, vendido_em")
      .eq("lead_id", leadId)
      .is("excluido_em", null)
      .order("vendido_em", { ascending: true }),
    supabase
      .from("venda_recebimentos")
      .select("id, valor, recebido_em, venda_extra_id")
      .eq("lead_id", leadId)
      .is("excluido_em", null)
      .not("venda_extra_id", "is", null)
      .order("recebido_em", { ascending: true }),
    supabase.from("produtos").select("nome").order("nome"),
  ]);

  const vendasExtras: VendaExtra[] = (extras ?? []).map((v) => ({
    id: v.id as string,
    produto: v.produto as string,
    valor_venda: Number(v.valor_venda),
    vendido_em: v.vendido_em as string,
    recebimentos: (pagamentos ?? [])
      .filter((r) => r.venda_extra_id === v.id)
      .map((r) => ({ id: r.id as string, valor: Number(r.valor), recebido_em: r.recebido_em as string })),
  }));
  return { erro: null, vendasExtras, produtos: (produtosData ?? []).map((p) => p.nome as string) };
}
