"use server";

import { revalidatePath } from "next/cache";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { ORG_ID_SAMUEL } from "@/lib/scripts-sdr";
import type { DadosJornada, ItemJornada } from "@/lib/sucesso-cliente/jornada";

// Jornada do cliente — ações da tela do Samuel (16/12/26). Todas só pro admin do CRM do Samuel.
async function permitido() {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.org_id !== ORG_ID_SAMUEL) return { ok: false as const, erro: "Sem permissão." };
  if (usuario.papel !== "admin" && !usuario.super_admin) return { ok: false as const, erro: "Só admin mexe no Sucesso do Cliente." };
  return { ok: true as const };
}

export type NotaCliente = { nota: number; comentario: string | null; criado_em: string };

export type JornadaCarregada = {
  erro: string | null;
  // null = o cliente ainda não tem jornada (dá pra criar).
  dados: DadosJornada | null;
  token: string | null;
  publicada: boolean;
  notas: NotaCliente[];
};

const VAZIA: JornadaCarregada = { erro: null, dados: null, token: null, publicada: true, notas: [] };

export async function carregarJornadaCliente(leadId: string): Promise<JornadaCarregada> {
  const p = await permitido();
  if (!p.ok) return { ...VAZIA, erro: p.erro };

  const supabase = await createClient();
  const { data: j } = await supabase.from("sucesso_jornadas").select("*").eq("lead_id", leadId).maybeSingle();
  if (!j) return VAZIA;

  const [{ data: lead }, { data: itens }, { data: notas }, { data: org }] = await Promise.all([
    supabase
      .from("leads")
      .select("nome, produto, responsavel_id, sucesso_prazo_final")
      .eq("id", leadId)
      .eq("org_id", ORG_ID_SAMUEL)
      .maybeSingle(),
    supabase
      .from("sucesso_jornada_itens")
      .select("id, tipo, titulo, objetivo, data_prevista, hora, status, confirmado, resumo, link, ordem")
      .eq("lead_id", leadId)
      .is("excluido_em", null)
      .order("data_prevista", { ascending: true, nullsFirst: false })
      .order("ordem", { ascending: true }),
    supabase
      .from("sucesso_nps")
      .select("nota, comentario, criado_em")
      .eq("lead_id", leadId)
      .order("criado_em", { ascending: false })
      .limit(10),
    supabase.from("orgs").select("nome").eq("id", ORG_ID_SAMUEL).maybeSingle(),
  ]);
  if (!lead) return { ...VAZIA, erro: "Cliente não encontrado." };

  let responsavel: string | null = null;
  if (lead.responsavel_id) {
    const { data: u } = await supabase.from("usuarios").select("nome").eq("id", lead.responsavel_id).maybeSingle();
    responsavel = (u?.nome as string | undefined) ?? null;
  }

  const lista: ItemJornada[] = (itens ?? []).map((i) => ({
    id: i.id as string,
    tipo: i.tipo as "encontro" | "marco",
    titulo: i.titulo as string,
    objetivo: (i.objetivo as string | null) ?? null,
    data: (i.data_prevista as string | null) ?? null,
    hora: i.hora ? String(i.hora).slice(0, 5) : null,
    feito: i.status === "feito",
    confirmado: (i.confirmado as boolean) === true,
    resumo: (i.resumo as string | null) ?? null,
    link: (i.link as string | null) ?? null,
  }));

  return {
    erro: null,
    token: j.token as string,
    publicada: j.publicada as boolean,
    notas: (notas ?? []) as NotaCliente[],
    dados: {
      empresa: (org?.nome as string | undefined) ?? "Samuel Pereira",
      nome: lead.nome as string,
      produto: (lead.produto as string | null) ?? null,
      responsavel,
      inicio: j.inicio as string,
      fim: ((lead.sucesso_prazo_final as string | null) ?? (j.fim as string)) as string,
      promessa: (j.promessa as string | null) ?? null,
      meta: (j.meta as string | null) ?? null,
      resultado: (j.resultado as string | null) ?? null,
      como_funciona: (j.como_funciona as DadosJornada["como_funciona"]) ?? [],
      fases: (j.fases as DadosJornada["fases"]) ?? [],
      itens: lista,
      nps_em: null,
    },
  };
}

export async function criarJornadaCliente(leadId: string): Promise<string | null> {
  const p = await permitido();
  if (!p.ok) return p.erro;
  const supabase = await createClient();
  const { error } = await supabase.rpc("sucesso_criar_jornada", { p_lead: leadId });
  if (error) return "Não consegui criar a jornada. Tenta de novo.";
  revalidatePath("/sucesso-do-cliente");
  return null;
}

// Guarda no card do cliente quantos encontros já foram feitos (do ciclo atual da jornada).
async function atualizarContagemEncontros(leadId: string) {
  const supabase = await createClient();
  const { data: j } = await supabase.from("sucesso_jornadas").select("inicio").eq("lead_id", leadId).maybeSingle();
  if (!j) return;
  const { data: itens } = await supabase
    .from("sucesso_jornada_itens")
    .select("status, data_prevista")
    .eq("lead_id", leadId)
    .eq("tipo", "encontro")
    .is("excluido_em", null);
  const doCiclo = (itens ?? []).filter((i) => !i.data_prevista || (i.data_prevista as string) >= (j.inicio as string));
  await supabase
    .from("leads")
    .update({
      sucesso_encontros_feitos: doCiclo.filter((i) => i.status === "feito").length,
      sucesso_encontros_total: doCiclo.length,
    })
    .eq("id", leadId)
    .eq("org_id", ORG_ID_SAMUEL)
    .eq("status", "vendido");
}

export type DadosItem = {
  id?: string;
  tipo: "encontro" | "marco";
  titulo: string;
  objetivo: string | null;
  data: string | null;
  hora: string | null;
  resumo: string | null;
  link: string | null;
  feito: boolean;
  confirmado: boolean;
};

export async function salvarItemJornada(leadId: string, d: DadosItem): Promise<string | null> {
  const p = await permitido();
  if (!p.ok) return p.erro;
  if (d.tipo !== "encontro" && d.tipo !== "marco") return "Tipo inválido.";
  const titulo = d.titulo.trim();
  if (!titulo) return "Escreva o título.";
  if (titulo.length > 200) return "Título muito grande.";
  if (d.data && !/^\d{4}-\d{2}-\d{2}$/.test(d.data)) return "Data inválida.";
  if (d.hora && !/^\d{2}:\d{2}$/.test(d.hora)) return "Hora inválida.";
  let link = d.link?.trim() || null;
  if (link) {
    if (!/^https?:\/\//i.test(link)) link = `https://${link}`;
    if (link.length > 500) return "Link muito grande.";
  }
  const campos = {
    tipo: d.tipo,
    titulo,
    objetivo: d.objetivo?.trim() ? d.objetivo.trim().slice(0, 1000) : null,
    data_prevista: d.data || null,
    hora: d.hora || null,
    resumo: d.resumo?.trim() ? d.resumo.trim().slice(0, 4000) : null,
    link,
    status: d.feito ? "feito" : "pendente",
    confirmado: d.feito || (d.confirmado && !!d.data),
    concluido_em: d.feito ? new Date().toISOString() : null,
  };

  const supabase = await createClient();
  if (d.id) {
    const { error, data } = await supabase
      .from("sucesso_jornada_itens")
      .update(campos)
      .eq("id", d.id)
      .eq("lead_id", leadId)
      .eq("org_id", ORG_ID_SAMUEL)
      .select("id");
    if (error) return "Não consegui salvar. Tenta de novo.";
    if (!data || data.length === 0) return "Item não encontrado.";
  } else {
    const { data: ult } = await supabase
      .from("sucesso_jornada_itens")
      .select("ordem")
      .eq("lead_id", leadId)
      .order("ordem", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data: lead } = await supabase
      .from("leads")
      .select("responsavel_id")
      .eq("id", leadId)
      .eq("org_id", ORG_ID_SAMUEL)
      .maybeSingle();
    if (!lead) return "Cliente não encontrado.";
    const { error } = await supabase.from("sucesso_jornada_itens").insert({
      ...campos,
      org_id: ORG_ID_SAMUEL,
      usuario_id: lead.responsavel_id,
      lead_id: leadId,
      ordem: ((ult?.ordem as number | undefined) ?? 0) + 1,
    });
    if (error) return "Não consegui salvar. Tenta de novo.";
  }
  await atualizarContagemEncontros(leadId);
  revalidatePath("/sucesso-do-cliente");
  return null;
}

export async function alternarItemJornada(leadId: string, itemId: string, feito: boolean): Promise<string | null> {
  const p = await permitido();
  if (!p.ok) return p.erro;
  const supabase = await createClient();
  const { error, data } = await supabase
    .from("sucesso_jornada_itens")
    .update({ status: feito ? "feito" : "pendente", concluido_em: feito ? new Date().toISOString() : null })
    .eq("id", itemId)
    .eq("lead_id", leadId)
    .eq("org_id", ORG_ID_SAMUEL)
    .select("id");
  if (error) return "Não consegui salvar. Tenta de novo.";
  if (!data || data.length === 0) return "Item não encontrado.";
  await atualizarContagemEncontros(leadId);
  revalidatePath("/sucesso-do-cliente");
  return null;
}

// Nada é apagado de verdade: o item só some da tela (excluido_em).
export async function removerItemJornada(leadId: string, itemId: string): Promise<string | null> {
  const p = await permitido();
  if (!p.ok) return p.erro;
  const supabase = await createClient();
  const { error } = await supabase
    .from("sucesso_jornada_itens")
    .update({ excluido_em: new Date().toISOString() })
    .eq("id", itemId)
    .eq("lead_id", leadId)
    .eq("org_id", ORG_ID_SAMUEL);
  if (error) return "Não consegui remover. Tenta de novo.";
  await atualizarContagemEncontros(leadId);
  revalidatePath("/sucesso-do-cliente");
  return null;
}

export async function salvarTextosJornada(
  leadId: string,
  d: { meta: string | null; resultado: string | null; promessa: string | null; publicada: boolean }
): Promise<string | null> {
  const p = await permitido();
  if (!p.ok) return p.erro;
  const limpa = (v: string | null, max: number) => (v?.trim() ? v.trim().slice(0, max) : null);
  const supabase = await createClient();
  const { error, data } = await supabase
    .from("sucesso_jornadas")
    .update({
      meta: limpa(d.meta, 2000),
      resultado: limpa(d.resultado, 4000),
      promessa: limpa(d.promessa, 1000),
      publicada: d.publicada,
      atualizado_em: new Date().toISOString(),
    })
    .eq("lead_id", leadId)
    .eq("org_id", ORG_ID_SAMUEL)
    .select("lead_id");
  if (error) return "Não consegui salvar. Tenta de novo.";
  if (!data || data.length === 0) return "Jornada não encontrada.";
  revalidatePath("/sucesso-do-cliente");
  return null;
}

// Cliente renovou: abre um novo ciclo da jornada com o novo prazo e volta pra aba Acompanhamento.
export async function registrarRenovacaoCliente(leadId: string, novoPrazo: string): Promise<string | null> {
  const p = await permitido();
  if (!p.ok) return p.erro;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(novoPrazo)) return "Escolha o novo prazo final.";
  const supabase = await createClient();
  const { error } = await supabase.rpc("sucesso_registrar_renovacao", { p_lead: leadId, p_novo_prazo: novoPrazo });
  if (error) {
    return error.message.includes("novo prazo") ? "O novo prazo precisa ser depois do prazo atual." : "Não consegui registrar a renovação. Tenta de novo.";
  }
  revalidatePath("/sucesso-do-cliente");
  return null;
}
