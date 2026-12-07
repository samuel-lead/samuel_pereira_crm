import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { bloquearSeOculta } from "@/lib/paginas-ocultas";
import { PageHeader } from "@/components/page-header";
import { EditarIscaForm } from "@/components/editar-isca-form";
import { ehImobiliario } from "@/lib/terminologia";
import { normalizarPerguntas } from "@/lib/iscas/perguntas";
import { normalizarPerguntasPadrao } from "@/lib/iscas/perguntas-padrao";

export default async function EditarIscaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { usuario } = await usuarioAutenticado();
  await bloquearSeOculta(supabase, usuario!.org_id, "/iscas");
  const cabecalhos = await headers();
  const host = cabecalhos.get("host") ?? "";
  const protocolo = host.startsWith("localhost") ? "http" : "https";
  const dominio = `${protocolo}://${host}`;

  const ehAdmin = usuario!.papel === "admin" || usuario!.super_admin === true;
  let consulta = supabase
    .from("iscas")
    .select("id, nome, slug, material_url, whatsapp_contato_e164, whatsapp_mensagem, mensagem_agradecimento, instagram_url, ativo, perguntas, formulario_grupo, grupo_nome, grupo_descricao, grupo_link, formulario_simples, perguntas_qualificacao")
    .eq("id", id)
    .eq("org_id", usuario!.org_id);
  // Corretor só abre formulário que ele mesmo criou.
  if (!ehAdmin) consulta = consulta.eq("usuario_id", usuario!.id);
  const { data: isca } = await consulta.single();

  if (!isca) {
    notFound();
  }

  const { data: orgInsta } = await supabase
    .from("orgs")
    .select("formulario_instagram_fixo")
    .eq("id", usuario!.org_id)
    .maybeSingle();

  return (
    <>
      <PageHeader
        titulo={isca.material_url ? "Editar isca" : "Editar formulário"}
        acao={
          <Link href="/iscas" className="text-sm text-neutral-500 hover:text-neutral-700">
            Voltar
          </Link>
        }
      />

      <main className="mx-auto max-w-lg px-6 py-10">
        <div className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
          <EditarIscaForm
            isca={isca}
            dominio={dominio}
            somenteFormulario={ehImobiliario(usuario!.publico_org)}
            instagramFixo={!!orgInsta?.formulario_instagram_fixo}
            perguntas={normalizarPerguntas(isca.perguntas)}
            perguntasPadrao={normalizarPerguntasPadrao(isca.perguntas_qualificacao)}
            temPerguntasPadrao={!isca.formulario_simples && !isca.formulario_grupo}
          />
        </div>
      </main>
    </>
  );
}
