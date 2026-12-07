"use server";

import { revalidatePath } from "next/cache";
import type { AnuncioLead } from "@/lib/iscas/anuncio";
import { ROTAS_RESERVADAS } from "@/lib/rotas-reservadas";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient, usuarioDoToken } from "@/lib/supabase/server";
import { normalizarTelefone } from "@/lib/telefone";
import { slugificar, handleInstagram, linkInstagram } from "@/lib/texto";
import { normalizarPerguntas, rotuloComNome } from "@/lib/iscas/perguntas";
import { normalizarPerguntasPadrao, ehIgualAoPadrao, OPCOES_FIXAS } from "@/lib/iscas/perguntas-padrao";
import { traduzirErro } from "@/lib/traduzir-erro";

export type EstadoFormulario = { erro: string | null };

// Slugs que já são página de verdade no sistema — uma isca não pode
// "roubar" nenhum desses, senão o link da isca nunca abriria (o Next.js
// sempre prioriza a rota fixa antes da rota curinga /[slug]).
const SLUGS_RESERVADOS = ROTAS_RESERVADAS;

// Admin mexe em qualquer isca da empresa; corretor de imobiliária só nas dele
// (o banco também barra: policies iscas_insert_org / iscas_update_org).
async function contextoAdmin() {
  const supabase = await createClient();
  const user = await usuarioDoToken(supabase);
  if (!user) throw new Error("Não autenticado");

  const { data: usuario, error } = await supabase
    .from("usuarios")
    .select("id, org_id, papel, super_admin")
    .eq("id", user.id)
    .single();

  if (error || !usuario) throw new Error("Usuário não encontrado");
  const ehAdmin = usuario.papel === "admin" || usuario.super_admin === true;
  if (!ehAdmin) {
    // Samuel (02/12/26): no imobiliário o próprio corretor cria e edita os
    // formulários DELE. Nas demais empresas continua só admin.
    const { data: org } = await supabase.from("orgs").select("publico").eq("id", usuario.org_id).maybeSingle();
    if (org?.publico !== "imobiliario") {
      throw new Error("Só admin pode mexer em iscas.");
    }
  }

  return { supabase, usuario, ehAdmin };
}

const TAMANHO_MAXIMO_ARQUIVO = 20 * 1024 * 1024; // 20 MB

// Quando a pessoa anexa um arquivo (PDF, normalmente) em vez de colar um
// link pronto, sobe pro Storage e devolve o link público de lá — o
// bucket "materiais-iscas" é público pra leitura (senão quem se cadastra
// na isca não conseguiria abrir o material sem estar logado).
async function subirMaterialSeTiverArquivo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  iscaId: string,
  arquivo: File | null
): Promise<{ url: string | null; erro: string | null }> {
  if (!arquivo || arquivo.size === 0) return { url: null, erro: null };

  if (arquivo.size > TAMANHO_MAXIMO_ARQUIVO) {
    return { url: null, erro: "O arquivo passou de 20MB — usa um link em vez de anexar." };
  }

  const extensao = arquivo.name.includes(".") ? arquivo.name.split(".").pop() : "pdf";
  const caminho = `${orgId}/${iscaId}.${extensao}`;

  const { error } = await supabase.storage
    .from("materiais-iscas")
    .upload(caminho, arquivo, { upsert: true, contentType: arquivo.type || "application/pdf" });

  if (error) return { url: null, erro: traduzirErro(error.message) };

  const { data } = supabase.storage.from("materiais-iscas").getPublicUrl(caminho);
  return { url: data.publicUrl, erro: null };
}

// Lê as perguntas do formulário (JSON escondido no <form>) e limpa o conteúdo.
function lerPerguntas(formData: FormData) {
  try {
    return normalizarPerguntas(JSON.parse(String(formData.get("perguntas") ?? "[]")));
  } catch {
    return [];
  }
}

// Campos do formulário "Grupo do WhatsApp": nome, descrição e link de convite.
function lerGrupo(formData: FormData) {
  return {
    nome: String(formData.get("grupo_nome") ?? "").trim(),
    descricao: String(formData.get("grupo_descricao") ?? "").trim(),
    link: String(formData.get("grupo_link") ?? "").trim(),
  };
}

function validarGrupo(g: { nome: string; descricao: string; link: string }): string | null {
  if (!g.nome) return "Escreve o nome do grupo";
  if (!g.link) return "Cola o link de convite do grupo do WhatsApp";
  if (!/^https:\/\/chat\.whatsapp\.com\/\S+$/i.test(g.link)) {
    return "O link do grupo precisa começar com https://chat.whatsapp.com/";
  }
  return null;
}

export async function criarIsca(
  _estadoAnterior: EstadoFormulario,
  formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario } = await contextoAdmin();

  const nome = String(formData.get("nome") ?? "").trim();
  const tipo = String(formData.get("tipo") ?? "material");
  const materialUrl = String(formData.get("material_url") ?? "").trim();
  const slugDigitado = String(formData.get("slug") ?? "").trim();
  const arquivo = formData.get("material_arquivo") as File | null;
  const temArquivo = arquivo && arquivo.size > 0;
  const whatsappContatoDigitado = String(formData.get("whatsapp_contato") ?? "").trim();
  const whatsappContato = whatsappContatoDigitado ? normalizarTelefone(whatsappContatoDigitado) : null;
  const whatsappMensagem = String(formData.get("whatsapp_mensagem") ?? "").trim() || null;
  const mensagemAgradecimento = String(formData.get("mensagem_agradecimento") ?? "").trim().slice(0, 1000) || null;
  const instagramHandle = handleInstagram(String(formData.get("instagram") ?? "")).slice(0, 60);
  const instagramUrl = instagramHandle ? linkInstagram(instagramHandle) : null;
  const perguntas = lerPerguntas(formData);
  const ehGrupo = tipo === "grupo";
  const grupo = lerGrupo(formData);

  if (!nome) return { erro: "Dá um nome pra essa isca" };
  if (tipo === "material" && !materialUrl && !temArquivo) {
    return { erro: "Cola o link do material ou anexa um arquivo" };
  }
  if (ehGrupo) {
    const erroGrupo = validarGrupo(grupo);
    if (erroGrupo) return { erro: erroGrupo };
  }

  // Empresa imobiliária: o link público é o formulário simples (nome + WhatsApp
  // + botão do WhatsApp), sem o questionário de mentoria.
  const { data: orgData } = await supabase
    .from("orgs")
    .select("publico")
    .eq("id", usuario.org_id)
    .maybeSingle();
  // Formulário de grupo também usa o formulário simples (sem qualificação).
  const formularioSimples = orgData?.publico === "imobiliario" || ehGrupo;
  // Imobiliário não tem isca (Samuel, 13/11/26): só formulário básico, sem material.
  const tipoFinal = formularioSimples ? "contato" : tipo;

  const slug = slugificar(slugDigitado || nome);
  if (!slug) return { erro: "Esse nome não dá pra virar um link válido — tenta outro" };
  if (SLUGS_RESERVADOS.has(slug)) {
    return { erro: `"${slug}" já é uma página do sistema — escolhe outro link` };
  }

  // Insere primeiro com o link (ou um valor provisório, se for só arquivo)
  // pra ter o id da isca — o arquivo sobe pro Storage usando esse id no
  // caminho, então precisa da isca já existir antes de enviar. Isca "só
  // cadastro" não tem material nenhum — fica null mesmo.
  const { data: iscaCriada, error } = await supabase
    .from("iscas")
    .insert({
      org_id: usuario.org_id,
      usuario_id: usuario.id,
      nome,
      slug,
      material_url: tipoFinal === "material" ? materialUrl || "pendente" : null,
      whatsapp_contato_e164: whatsappContato,
      whatsapp_mensagem: whatsappMensagem,
      mensagem_agradecimento: mensagemAgradecimento,
      instagram_url: instagramUrl,
      formulario_simples: formularioSimples,
      perguntas: formularioSimples && !ehGrupo ? perguntas : [],
      formulario_grupo: ehGrupo,
      grupo_nome: ehGrupo ? grupo.nome : null,
      grupo_descricao: ehGrupo ? grupo.descricao : null,
      grupo_link: ehGrupo ? grupo.link : null,
    })
    .select("id")
    .single();

  if (error || !iscaCriada) {
    if (error?.code === "23505") {
      return { erro: `Esse link (${slug}) já está sendo usado por outra isca` };
    }
    return { erro: error?.message ?? "Não deu pra criar a isca" };
  }

  if (temArquivo) {
    const { url, erro: erroUpload } = await subirMaterialSeTiverArquivo(
      supabase,
      usuario.org_id,
      iscaCriada.id,
      arquivo
    );
    if (erroUpload) {
      await supabase.from("iscas").delete().eq("id", iscaCriada.id);
      return { erro: erroUpload };
    }
    await supabase.from("iscas").update({ material_url: url }).eq("id", iscaCriada.id);
  }

  revalidatePath("/iscas");
  revalidatePath(`/${slug}`); // a página pública fica guardada pronta — avisa que mudou
  redirect("/iscas");
}

export async function atualizarIsca(
  iscaId: string,
  _estadoAnterior: EstadoFormulario,
  formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario, ehAdmin } = await contextoAdmin();

  const nome = String(formData.get("nome") ?? "").trim();
  const tipo = String(formData.get("tipo") ?? "material");
  const materialUrl = String(formData.get("material_url") ?? "").trim();
  const ativo = formData.get("ativo") === "on";
  const arquivo = formData.get("material_arquivo") as File | null;
  const temArquivo = arquivo && arquivo.size > 0;
  const whatsappContatoDigitado = String(formData.get("whatsapp_contato") ?? "").trim();
  const whatsappContato = whatsappContatoDigitado ? normalizarTelefone(whatsappContatoDigitado) : null;
  const whatsappMensagem = String(formData.get("whatsapp_mensagem") ?? "").trim() || null;
  const mensagemAgradecimento = String(formData.get("mensagem_agradecimento") ?? "").trim().slice(0, 1000) || null;
  const instagramHandle = handleInstagram(String(formData.get("instagram") ?? "")).slice(0, 60);
  const instagramUrl = instagramHandle ? linkInstagram(instagramHandle) : null;
  const perguntas = lerPerguntas(formData);

  if (!nome) return { erro: "Dá um nome pra essa isca" };

  // Nem link novo nem arquivo novo: mantém o material que já estava —
  // "deixa em branco pra manter o atual", como o formulário avisa. Virando
  // "só cadastro" o material some (fica null), mesmo que já tivesse um.
  const { data: iscaAtual } = await supabase
    .from("iscas")
    .select("material_url, formulario_simples, formulario_grupo, slug")
    .eq("id", iscaId)
    .single();

  const grupo = lerGrupo(formData);
  if (iscaAtual?.formulario_grupo) {
    const erroGrupo = validarGrupo(grupo);
    if (erroGrupo) return { erro: erroGrupo };
  }

  // undefined = o formulário não mexeu nas perguntas (ou não é o "normal").
  let perguntasPadraoEditadas: object | null | undefined;
  const brutoPerguntasPadrao = formData.get("perguntas_qualificacao");
  if (brutoPerguntasPadrao !== null && !iscaAtual?.formulario_simples && !iscaAtual?.formulario_grupo) {
    try {
      const cru = JSON.parse(String(brutoPerguntasPadrao)) as Record<string, { opcoes?: unknown[] } | undefined>;
      // Tempo de mercado e "pode investir" têm posição fixa: nenhuma opção pode ficar vazia
      // (senão a classificação do lead se perderia).
      for (const [chave, quantas] of Object.entries(OPCOES_FIXAS)) {
        const opcoes = Array.isArray(cru?.[chave]?.opcoes) ? (cru[chave]!.opcoes as unknown[]) : [];
        if (opcoes.length !== quantas || opcoes.some((o) => !String(o ?? "").trim())) {
          return { erro: "Preencha todas as opções das perguntas de tempo de mercado e de investimento." };
        }
      }
      const limpas = normalizarPerguntasPadrao(cru);
      perguntasPadraoEditadas = ehIgualAoPadrao(limpas) ? null : limpas;
    } catch {
      return { erro: "Não deu pra ler as perguntas — recarrega a página e tenta de novo" };
    }
  }

  let urlFinal: string | null = tipo === "material" ? materialUrl || iscaAtual?.material_url || "" : null;
  if (tipo === "material" && temArquivo) {
    const { url, erro: erroUpload } = await subirMaterialSeTiverArquivo(
      supabase,
      usuario.org_id,
      iscaId,
      arquivo
    );
    if (erroUpload) return { erro: erroUpload };
    if (url) urlFinal = url;
  }

  const atualizacao = supabase
    .from("iscas")
    .update({
      nome,
      material_url: urlFinal,
      whatsapp_contato_e164: whatsappContato,
      whatsapp_mensagem: whatsappMensagem,
      mensagem_agradecimento: mensagemAgradecimento,
      instagram_url: instagramUrl,
      // Só o formulário simples (imobiliário) tem perguntas; nos demais não mexe.
      ...(iscaAtual?.formulario_simples && !iscaAtual?.formulario_grupo ? { perguntas } : {}),
      ...(iscaAtual?.formulario_grupo
        ? { grupo_nome: grupo.nome, grupo_descricao: grupo.descricao || null, grupo_link: grupo.link }
        : {}),
      // Formulário "normal" (mentoria): perguntas editáveis. Igual ao padrão = null.
      ...(perguntasPadraoEditadas !== undefined ? { perguntas_qualificacao: perguntasPadraoEditadas } : {}),
      ativo,
      updated_at: new Date().toISOString(),
    })
    .eq("id", iscaId)
    .eq("org_id", usuario.org_id);
  const { error } = ehAdmin ? await atualizacao : await atualizacao.eq("usuario_id", usuario.id);

  if (error) return { erro: traduzirErro(error.message) };

  revalidatePath("/iscas");
  if (iscaAtual?.slug) revalidatePath(`/${iscaAtual.slug}`);
  redirect("/iscas");
}

export async function arquivarIsca(iscaId: string) {
  const { supabase, usuario, ehAdmin } = await contextoAdmin();

  const arquivamento = supabase
    .from("iscas")
    .update({ arquivado_em: new Date().toISOString(), ativo: false })
    .eq("id", iscaId)
    .eq("org_id", usuario.org_id);
  const { error } = ehAdmin ? await arquivamento : await arquivamento.eq("usuario_id", usuario.id);

  if (error) throw new Error(traduzirErro(error.message));

  revalidatePath("/iscas");
  const { data: arquivada } = await supabase.from("iscas").select("slug").eq("id", iscaId).maybeSingle();
  if (arquivada?.slug) revalidatePath(`/${arquivada.slug}`);
}

export type EstadoCaptura = {
  erro: string | null;
  sucesso: boolean;
  materialUrl: string | null;
  whatsappContatoE164: string | null;
  whatsappMensagem: string | null;
  // Só vem preenchido no formulário "Grupo do WhatsApp", depois do lead gravado.
  grupoLink?: string | null;
};

export type RespostasIsca = {
  nome: string;
  telefone: string;
  instagram: string;
  tempoMercado: string;
  maiorDesafio: string;
  prioridade: boolean | null;
  disponibilidadeFinanceira: string;
  atuacao: string;
};

// Erro que aconteceu no navegador de quem preenche (a chamada nem chegou ao
// banco) — fica gravado em isca_erros pra eu conseguir ver o motivo real.
export async function registrarErroIscaNoNavegador(slug: string, mensagem: string) {
  const supabase = await createClient();
  await supabase.rpc("registrar_erro_isca", {
    p_slug: slug,
    p_origem: "navegador",
    p_mensagem: mensagem,
    p_user_agent: (await headers()).get("user-agent"),
  });
}

// Chamada pela página pública (sem login), direto pelo componente cliente
// (não é um <form action=...> normal — o fluxo é passo a passo, então o
// próprio componente junta as respostas e chama isso no final). Passa
// direto pela função do banco (criar_lead_via_isca), que é a única porta
// controlada pra um visitante anônimo conseguir gravar um lead.
export async function registrarLeadIsca(
  slug: string,
  respostas: RespostasIsca,
  // Respostas das perguntas extras do formulário: id da pergunta -> resposta.
  respostasExtras: Record<string, string> = {},
  // De qual anúncio a pessoa veio (parâmetros utm_* da URL), se vieram.
  anuncio: AnuncioLead | null = null
): Promise<EstadoCaptura> {
  const supabase = await createClient();

  const nome = respostas.nome.trim();
  const telefoneDigitado = respostas.telefone.trim();

  const semRespostaVazia = {
    materialUrl: null,
    whatsappContatoE164: null,
    whatsappMensagem: null,
  };

  if (!telefoneDigitado) {
    return { erro: "Preenche seu WhatsApp", sucesso: false, ...semRespostaVazia };
  }

  const telefone = normalizarTelefone(telefoneDigitado);

  // Perguntas extras: confere as obrigatórias antes de criar o lead, usando as
  // perguntas gravadas no banco (nunca o texto que veio do navegador).
  const { data: iscaPerguntas } = await supabase
    .from("iscas")
    .select("perguntas, formulario_grupo")
    .eq("slug", slug)
    .eq("ativo", true)
    .is("arquivado_em", null)
    .maybeSingle();
  const perguntasDoForm = normalizarPerguntas(iscaPerguntas?.perguntas);
  const ehGrupo = iscaPerguntas?.formulario_grupo === true;
  if (!nome) return { erro: "Preenche seu nome", sucesso: false, ...semRespostaVazia };
  const respostasParaNota: { id: string; pergunta: string; resposta: string }[] = [];
  for (const p of perguntasDoForm) {
    const resposta = String(respostasExtras[p.id] ?? "").trim().slice(0, 1000);
    if (p.obrigatoria && !resposta) {
      return { erro: `Responde: ${rotuloComNome(p.rotulo, nome)}`, sucesso: false, ...semRespostaVazia };
    }
    if (p.tipo === "opcoes" && resposta && !p.opcoes.includes(resposta)) {
      return { erro: `Escolhe uma das opções em: ${rotuloComNome(p.rotulo, nome)}`, sucesso: false, ...semRespostaVazia };
    }
    if (resposta) respostasParaNota.push({ id: p.id, pergunta: rotuloComNome(p.rotulo, nome), resposta });
  }

  const { data, error } = await supabase.rpc("criar_lead_via_isca", {
    p_slug: slug,
    p_nome: nome,
    p_telefone_e164: telefone,
    p_instagram: respostas.instagram.trim() || null,
    p_tempo_mercado: respostas.tempoMercado || null,
    p_maior_desafio: respostas.maiorDesafio.trim() || null,
    p_prioridade: respostas.prioridade,
    p_atuacao: respostas.atuacao || null,
    p_disponibilidade_financeira: respostas.disponibilidadeFinanceira || null,
  });

  if (error) {
    // Fica no log da Vercel: antes o motivo real do erro sumia e ninguém
    // conseguia descobrir por que um cadastro falhou.
    console.error("[isca] falha ao cadastrar", { slug, erro: traduzirErro(error.message) });
    await supabase.rpc("registrar_erro_isca", {
      p_slug: slug,
      p_origem: "banco",
      p_mensagem: error.message,
      p_user_agent: (await headers()).get("user-agent"),
    });
    return {
      erro: "Não deu pra concluir seu cadastro — confere os dados e tenta de novo.",
      sucesso: false,
      ...semRespostaVazia,
    };
  }

  const resultado = Array.isArray(data) ? data[0] : data;

  // Guarda as respostas extras como nota no lead. Se falhar, o lead já foi
  // criado — só registra o erro no log, sem barrar a pessoa.
  if (respostasParaNota.length > 0 && resultado?.lead_id) {
    const { error: erroNota } = await supabase.rpc("registrar_respostas_formulario", {
      p_slug: slug,
      p_lead_id: resultado.lead_id,
      p_respostas: respostasParaNota,
    });
    if (erroNota) console.error("[isca] falha ao guardar respostas", { slug, erro: erroNota.message });
  }

  // Anúncio de origem (Meta põe na URL). Se falhar, o lead já existe — só registra o erro.
  if (anuncio && resultado?.lead_id && !resultado?.ja_existia) {
    const { error: erroAnuncio } = await supabase.rpc("registrar_anuncio_lead", {
      p_slug: slug,
      p_lead_id: resultado.lead_id,
      p_anuncio: anuncio,
    });
    if (erroAnuncio) console.error("[isca] falha ao guardar anúncio", { slug, erro: erroAnuncio.message });
  }

  // Formulário de grupo: o link de convite só sai depois do lead gravado.
  let grupoLink: string | null = null;
  if (ehGrupo && resultado?.lead_id) {
    const { data: link, error: erroLink } = await supabase.rpc("link_do_grupo", {
      p_slug: slug,
      p_lead_id: resultado.lead_id,
    });
    if (erroLink) console.error("[isca] falha ao buscar link do grupo", { slug, erro: erroLink.message });
    grupoLink = typeof link === "string" ? link : null;
  }

  return {
    erro: null,
    sucesso: true,
    materialUrl: resultado?.material_url ?? null,
    whatsappContatoE164: resultado?.whatsapp_contato_e164 ?? null,
    whatsappMensagem: resultado?.whatsapp_mensagem ?? null,
    grupoLink,
  };
}
