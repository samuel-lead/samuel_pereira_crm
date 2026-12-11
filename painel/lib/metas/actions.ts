"use server";

import { revalidatePath } from "next/cache";
import { createClient, usuarioDoToken } from "@/lib/supabase/server";
import { diasUteisEntre, inicioDoMes } from "@/lib/metricas";
import { UM_DIA_MS } from "@/lib/datas";
import { paraNumeroBR } from "@/lib/dinheiro";
import { traduzirErro } from "@/lib/traduzir-erro";

export type EstadoMeta = { erro: string | null };

// Meta é sempre sobre receita — o dinheiro que entra no caixa, não o valor
// bruto da venda (faturamento). É uma meta só, da empresa toda — não por
// usuário. Só admin pode definir/editar (todo mundo só visualiza).
export async function definirMetaReceita(
  _estadoAnterior: EstadoMeta,
  formData: FormData
): Promise<EstadoMeta> {
  const supabase = await createClient();
  const user = await usuarioDoToken(supabase);

  if (!user) {
    return { erro: "Não autenticado" };
  }

  const { data: usuario, error: erroUsuario } = await supabase
    .from("usuarios")
    .select("id, org_id, papel")
    .eq("id", user.id)
    .single();

  if (erroUsuario || !usuario) {
    return { erro: "Usuário não encontrado" };
  }

  if (usuario.papel !== "admin") {
    return { erro: "Só administradores podem definir a meta." };
  }

  const valorRaw = String(formData.get("meta_receita") ?? "").trim();
  const valor = valorRaw ? paraNumeroBR(valorRaw) : null;

  if (!valor || Number.isNaN(valor) || valor <= 0) {
    return { erro: "Informe um valor de meta válido" };
  }

  const agora = new Date();
  const inicio = inicioDoMes(agora);
  const ano = inicio.getUTCFullYear();
  const mes = inicio.getUTCMonth() + 1;

  const { data: org } = await supabase
    .from("orgs")
    .select("ticket_medio_padrao")
    .eq("id", usuario.org_id)
    .single();

  const ticketMedio = Number(org?.ticket_medio_padrao ?? 0);
  // Pula uns dias pra cair com certeza no mês seguinte, depois volta pro
  // dia 1 dele — evita `new Date(ano, mes, 1)`, que usa o fuso do servidor.
  const inicioProximoMes = inicioDoMes(new Date(inicio.getTime() + 32 * UM_DIA_MS));
  const diasUteis = diasUteisEntre(inicio, inicioProximoMes);

  const { error } = await supabase.from("metas_mensais").upsert(
    {
      org_id: usuario.org_id,
      usuario_id: usuario.id,
      ano,
      mes,
      meta_receita: valor,
      ticket_medio: ticketMedio,
      dias_uteis: diasUteis,
    },
    { onConflict: "org_id,ano,mes" }
  );

  if (error) {
    return { erro: traduzirErro(error.message) };
  }

  revalidatePath("/leads");
  revalidatePath("/dashboard");
  return { erro: null };
}

// Meta PESSOAL de VGV do corretor (imobiliário), do mês corrente. Cada um
// define só a própria — a RLS do banco garante isso também, não só aqui.
export async function definirMinhaMetaVgv(
  _estadoAnterior: EstadoMeta,
  formData: FormData
): Promise<EstadoMeta> {
  const supabase = await createClient();
  const user = await usuarioDoToken(supabase);

  if (!user) {
    return { erro: "Não autenticado" };
  }

  const { data: usuario, error: erroUsuario } = await supabase
    .from("usuarios")
    .select("id, org_id")
    .eq("id", user.id)
    .single();

  if (erroUsuario || !usuario) {
    return { erro: "Usuário não encontrado" };
  }

  const valorRaw = String(formData.get("meta_vgv") ?? "").trim();
  const valor = valorRaw ? paraNumeroBR(valorRaw) : null;

  if (!valor || Number.isNaN(valor) || valor <= 0) {
    return { erro: "Informe um valor de meta válido" };
  }

  const inicio = inicioDoMes(new Date());
  const { error } = await supabase.from("metas_pessoais_vgv").upsert(
    {
      org_id: usuario.org_id,
      usuario_id: usuario.id,
      ano: inicio.getUTCFullYear(),
      mes: inicio.getUTCMonth() + 1,
      meta_vgv: valor,
    },
    { onConflict: "usuario_id,ano,mes" }
  );

  if (error) {
    return { erro: traduzirErro(error.message) };
  }

  revalidatePath("/dashboard");
  return { erro: null };
}
