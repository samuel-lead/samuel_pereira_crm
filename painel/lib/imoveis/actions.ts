"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, usuarioDoToken } from "@/lib/supabase/server";
import { traduzirErro } from "@/lib/traduzir-erro";

export type EstadoFormulario = { erro: string | null };

async function contextoUsuario() {
  const supabase = await createClient();
  const user = await usuarioDoToken(supabase);

  if (!user) {
    throw new Error("Não autenticado");
  }

  const { data: usuario, error } = await supabase
    .from("usuarios")
    .select("id, org_id")
    .eq("id", user.id)
    .single();

  if (error || !usuario) {
    throw new Error("Usuário não encontrado");
  }

  return { supabase, usuario };
}

function lerCampos(formData: FormData) {
  const numeroOuNull = (valor: FormDataEntryValue | null) => {
    const texto = String(valor ?? "").trim();
    return texto ? Number(texto) : null;
  };

  return {
    titulo: String(formData.get("titulo") ?? "").trim(),
    codigo: String(formData.get("codigo") ?? "").trim().toUpperCase() || null,
    tipo: String(formData.get("tipo") ?? "apartamento"),
    finalidade: String(formData.get("finalidade") ?? "venda"),
    valor_venda: numeroOuNull(formData.get("valor_venda")),
    valor_aluguel: numeroOuNull(formData.get("valor_aluguel")),
    endereco: String(formData.get("endereco") ?? "").trim() || null,
    bairro: String(formData.get("bairro") ?? "").trim() || null,
    cidade: String(formData.get("cidade") ?? "").trim() || null,
    estado: String(formData.get("estado") ?? "").trim() || null,
    cep: String(formData.get("cep") ?? "").trim() || null,
    quartos: numeroOuNull(formData.get("quartos")),
    banheiros: numeroOuNull(formData.get("banheiros")),
    vagas_garagem: numeroOuNull(formData.get("vagas_garagem")),
    area_m2: numeroOuNull(formData.get("area_m2")),
    descricao: String(formData.get("descricao") ?? "").trim() || null,
    status: String(formData.get("status") ?? "disponivel"),
    proprietario_nome: String(formData.get("proprietario_nome") ?? "").trim() || null,
    proprietario_telefone: String(formData.get("proprietario_telefone") ?? "").trim() || null,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAXIMO_FOTOS_IMOVEL = 10;

export type FotoImovel = { url: string; caminho: string };

// Só aceita foto que veio do nosso storage, dentro da pasta deste imóvel —
// nada de endereço de fora entrando como "foto".
function fotoValida(f: unknown, imovelId: string): f is FotoImovel {
  if (!f || typeof f !== "object") return false;
  const { url, caminho } = f as Record<string, unknown>;
  return (
    typeof url === "string" &&
    typeof caminho === "string" &&
    url.includes("/storage/v1/object/public/fotos-imoveis/") &&
    caminho.startsWith(`galeria/${imovelId}/`)
  );
}

function lerFotos(valor: FormDataEntryValue | null, imovelId: string): FotoImovel[] {
  try {
    const lista = JSON.parse(String(valor ?? "[]"));
    if (!Array.isArray(lista)) return [];
    return lista.filter((f) => fotoValida(f, imovelId)).slice(0, MAXIMO_FOTOS_IMOVEL);
  } catch {
    return [];
  }
}

export async function criarImovel(
  _estadoAnterior: EstadoFormulario,
  formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario } = await contextoUsuario();
  const campos = lerCampos(formData);

  if (!campos.titulo) {
    return { erro: "Título é obrigatório" };
  }

  // Sem código digitado, gera um sozinho (IM001, IM002...) — conta quantos
  // imóveis a empresa já tem (incluindo arquivados, pra nunca repetir um
  // código antigo) e soma 1.
  if (!campos.codigo) {
    const { count } = await supabase
      .from("imoveis")
      .select("id", { count: "exact", head: true })
      .eq("org_id", usuario.org_id);
    campos.codigo = `IM${String((count ?? 0) + 1).padStart(3, "0")}`;
  }

  // As fotos já foram enviadas pro storage pelo navegador (a tela gera o id do
  // imóvel antes de salvar). Aqui só confere e registra.
  const idDoFormulario = String(formData.get("imovel_id") ?? "");
  const imovelId = UUID.test(idDoFormulario) ? idDoFormulario : undefined;
  const fotos = imovelId ? lerFotos(formData.get("fotos_json"), imovelId) : [];

  const { data, error } = await supabase
    .from("imoveis")
    .insert({ ...(imovelId ? { id: imovelId } : {}), org_id: usuario.org_id, usuario_id: usuario.id, ...campos })
    .select("id")
    .single();

  if (error || !data) {
    if (error?.code === "23505") {
      return { erro: `Já existe um imóvel ativo com o código "${campos.codigo}" — escolha outro.` };
    }
    return { erro: error?.message ?? "Não deu pra cadastrar o imóvel" };
  }

  if (fotos.length > 0) {
    const { error: erroFotos } = await supabase.from("imovel_fotos").insert(
      fotos.map((f, i) => ({ org_id: usuario.org_id, imovel_id: data.id, url: f.url, caminho: f.caminho, ordem: i }))
    );
    if (erroFotos) {
      // O imóvel já está salvo; só as fotos falharam. Abre o imóvel pra tentar de novo.
      revalidatePath("/imoveis");
      redirect(`/imoveis/${data.id}`);
    }
  }

  revalidatePath("/imoveis");
  // Fecha a tela de cadastro e volta pra lista (Samuel pediu: ao salvar, sair
  // de "adicionar imóvel").
  redirect("/imoveis");
}

export async function atualizarImovel(
  imovelId: string,
  _estadoAnterior: EstadoFormulario,
  formData: FormData
): Promise<EstadoFormulario> {
  const { supabase } = await contextoUsuario();
  const campos = lerCampos(formData);

  if (!campos.titulo) {
    return { erro: "Título é obrigatório" };
  }

  if (!campos.codigo) {
    return { erro: "Código é obrigatório" };
  }

  const { error } = await supabase.from("imoveis").update(campos).eq("id", imovelId);

  if (error) {
    if (error.code === "23505") {
      return { erro: `Já existe um imóvel ativo com o código "${campos.codigo}" — escolha outro.` };
    }
    return { erro: traduzirErro(error.message) };
  }

  revalidatePath("/imoveis");
  revalidatePath(`/imoveis/${imovelId}`);
  return { erro: null };
}

export type FotoSalva = { id: string; url: string; caminho: string };
export type ResultadoFotos = { erro: string | null; fotos?: FotoSalva[] };

function erroDeFoto(mensagem: string) {
  return mensagem.includes("Máximo de 10 fotos")
    ? "Cada imóvel pode ter no máximo 10 fotos."
    : traduzirErro(mensagem);
}

// Registra fotos que o navegador já enviou pro storage (modo "imóvel já existe").
export async function adicionarFotosImovel(imovelId: string, fotos: FotoImovel[]): Promise<ResultadoFotos> {
  const { supabase, usuario } = await contextoUsuario();
  const validas = fotos.filter((f) => fotoValida(f, imovelId));
  if (validas.length === 0) return { erro: "Nenhuma foto válida" };

  const { data: ultima } = await supabase
    .from("imovel_fotos")
    .select("ordem")
    .eq("imovel_id", imovelId)
    .is("removida_em", null)
    .order("ordem", { ascending: false })
    .limit(1);
  const base = (ultima?.[0]?.ordem ?? -1) + 1;

  const { data, error } = await supabase
    .from("imovel_fotos")
    .insert(validas.map((f, i) => ({ org_id: usuario.org_id, imovel_id: imovelId, url: f.url, caminho: f.caminho, ordem: base + i })))
    .select("id, url, caminho");

  if (error) return { erro: erroDeFoto(error.message) };

  revalidatePath("/imoveis");
  revalidatePath(`/imoveis/${imovelId}`);
  return { erro: null, fotos: data ?? [] };
}

// Não apaga: só marca como removida (o arquivo continua no storage).
export async function removerFotoImovel(imovelId: string, fotoId: string): Promise<ResultadoFotos> {
  const { supabase } = await contextoUsuario();
  const { error } = await supabase
    .from("imovel_fotos")
    .update({ removida_em: new Date().toISOString() })
    .eq("id", fotoId)
    .eq("imovel_id", imovelId);

  if (error) return { erro: erroDeFoto(error.message) };

  revalidatePath("/imoveis");
  revalidatePath(`/imoveis/${imovelId}`);
  return { erro: null };
}

// Passa essa foto pra frente das outras (vira a capa mostrada na lista).
export async function definirCapaImovel(imovelId: string, fotoId: string): Promise<ResultadoFotos> {
  const { supabase } = await contextoUsuario();
  const { data: primeira } = await supabase
    .from("imovel_fotos")
    .select("ordem")
    .eq("imovel_id", imovelId)
    .is("removida_em", null)
    .order("ordem", { ascending: true })
    .limit(1);

  const { error } = await supabase
    .from("imovel_fotos")
    .update({ ordem: (primeira?.[0]?.ordem ?? 0) - 1 })
    .eq("id", fotoId)
    .eq("imovel_id", imovelId);

  if (error) return { erro: erroDeFoto(error.message) };

  revalidatePath("/imoveis");
  revalidatePath(`/imoveis/${imovelId}`);
  return { erro: null };
}

export async function arquivarImovel(
  imovelId: string,
  _estadoAnterior: EstadoFormulario,
  _formData: FormData
): Promise<EstadoFormulario> {
  const { supabase } = await contextoUsuario();

  const { error } = await supabase
    .from("imoveis")
    .update({ arquivado_em: new Date().toISOString() })
    .eq("id", imovelId);

  if (error) {
    return { erro: traduzirErro(error.message) };
  }

  revalidatePath("/imoveis");
  redirect("/imoveis");
}
