import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { createClientPublico } from "@/lib/supabase/publico";
import { IscaCapturaForm } from "@/components/isca-captura-form";
import { CapturaSimplesForm } from "@/components/captura-simples-form";
import { normalizarPerguntas } from "@/lib/iscas/perguntas";
import { normalizarPerguntasPadrao } from "@/lib/iscas/perguntas-padrao";
import { normalizarPaginaObrigado } from "@/lib/iscas/pagina-obrigado";

// Fonte só dessa página pública (não mexe na fonte do resto do painel) —
// Samuel achou a fonte padrão feia aqui, Inter é mais legível pra uma
// página de captura que qualquer visitante vai ver.
const fonte = Inter({ subsets: ["latin"] });

// Samuel (02/12/26): o link tem que abrir em menos de 1 segundo no celular.
// A página agora fica guardada PRONTA (cache da Vercel) e é refeita sozinha a cada
// 60 segundos; criar/editar/arquivar um formulário refaz na hora (revalidatePath
// em lib/iscas/actions.ts). Antes era montada do zero a cada clique ("dormia").
// Por isso aqui só se usa o banco SEM cookies (createClientPublico).
export const revalidate = 60;

// Já deixa pronta, na hora de publicar o site, a página de cada formulário ativo.
export async function generateStaticParams() {
  try {
    const { data } = await createClientPublico()
      .from("iscas")
      .select("slug")
      .eq("ativo", true)
      .is("arquivado_em", null);
    return (data ?? []).map((i) => ({ slug: i.slug as string }));
  } catch {
    return [];
  }
}

// Sem isso, o link compartilhado no WhatsApp mostrava sempre "Meu
// Vendedor" (o título genérico do site inteiro) em vez do nome da isca.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const supabase = createClientPublico();
  const { data: isca } = await supabase
    .from("iscas")
    .select("nome, material_url, formulario_simples, formulario_grupo")
    .eq("slug", slug)
    .eq("ativo", true)
    .is("arquivado_em", null)
    .maybeSingle();

  if (!isca) return { title: "Meu Vendedor" };

  const descricao = isca.formulario_grupo
    ? "Digite seu nome e WhatsApp e entre agora no grupo."
    : isca.formulario_simples
    ? "Preencha os dados para saber mais informações do imóvel."
    : isca.material_url
    ? "Preenche seus dados pra liberar o acesso — leva menos de 2 minutos."
    : "Preenche seus dados pra nossa equipe entrar em contato — leva menos de 2 minutos.";
  return {
    title: isca.nome,
    description: descricao,
    openGraph: { title: isca.nome, description: descricao },
  };
}

// Página pública de captura de uma isca — sem login, aberta pra qualquer
// visitante que clicar no link (dominio.com/<slug>). O middleware
// (lib/supabase/middleware.ts) já libera esse caminho antes de chegar
// aqui, checando se o slug bate com uma isca ativa.
export default async function IscaPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = createClientPublico();

  const [{ data: isca }, { data: pixels }] = await Promise.all([
    supabase
      .from("iscas")
      .select(
        "nome, material_url, formulario_simples, whatsapp_contato_e164, whatsapp_mensagem, mensagem_agradecimento, texto_apresentacao, texto_botao, cor_destaque, formulario_em_etapas, instagram_url, perguntas, formulario_grupo, grupo_nome, grupo_descricao, perguntas_qualificacao, frase_em_destaque, pagina_obrigado"
      )
      .eq("slug", slug)
      .eq("ativo", true)
      .is("arquivado_em", null)
      .maybeSingle(),
    supabase.rpc("buscar_pixels_org", { p_slug: slug }).maybeSingle(),
  ]);

  if (!isca) {
    notFound();
  }

  const idsPixel = pixels as {
    meta_pixel_id: string | null;
    google_tag_id: string | null;
    instagram_url: string | null;
  } | null;

  if (isca.formulario_simples) {
    return (
      <div className={`min-h-screen overflow-x-hidden bg-[#0b0e13] ${fonte.className}`}>
        <CapturaSimplesForm
          slug={slug}
          titulo={isca.nome}
          whatsappContatoE164={isca.whatsapp_contato_e164}
          whatsappMensagem={isca.whatsapp_mensagem}
          mensagemAgradecimento={isca.mensagem_agradecimento}
          textoApresentacao={isca.texto_apresentacao}
          textoBotao={isca.texto_botao}
          cor={isca.cor_destaque}
          emEtapas={isca.formulario_em_etapas === true}
          fraseEmDestaque={isca.frase_em_destaque === true}
          paginaObrigado={normalizarPaginaObrigado(isca.pagina_obrigado)}
          instagramUrl={isca.instagram_url}
          perguntas={normalizarPerguntas(isca.perguntas)}
          grupo={
            isca.formulario_grupo
              ? { nome: isca.grupo_nome || isca.nome, descricao: isca.grupo_descricao }
              : null
          }
          metaPixelId={idsPixel?.meta_pixel_id ?? null}
          googleTagId={idsPixel?.google_tag_id ?? null}
        />
      </div>
    );
  }

  return (
    <div className={`min-h-screen overflow-x-hidden bg-[#0b0e13] ${fonte.className}`}>
      <IscaCapturaForm
        slug={slug}
        nomeIsca={isca.nome}
        soCadastro={!isca.material_url}
        metaPixelId={idsPixel?.meta_pixel_id ?? null}
        googleTagId={idsPixel?.google_tag_id ?? null}
        instagramUrl={idsPixel?.instagram_url ?? null}
        perguntasPadrao={normalizarPerguntasPadrao(isca.perguntas_qualificacao)}
      />
    </div>
  );
}
