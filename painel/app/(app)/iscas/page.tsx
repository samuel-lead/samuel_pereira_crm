import Link from "next/link";
import { headers } from "next/headers";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { bloquearSeOculta } from "@/lib/paginas-ocultas";
import { PageHeader } from "@/components/page-header";
import { CopiarLinkIscaButton } from "@/components/copiar-link-isca-button";
import { ArquivarIscaButton } from "@/components/arquivar-isca-button";
import { QrCodeIsca } from "@/components/qr-code-isca";
import { slugificar } from "@/lib/texto";
import { ehImobiliario } from "@/lib/terminologia";

type IscaLinha = {
  id: string;
  nome: string;
  slug: string;
  material_url: string | null;
  ativo: boolean;
};

export default async function IscasPage() {
  const supabase = await createClient();
  const { usuario } = await usuarioAutenticado();
  await bloquearSeOculta(supabase, usuario!.org_id, "/iscas");
  // Imobiliário (Samuel, 13/11/26): sem isca, só formulário básico.
  const imobiliario = ehImobiliario(usuario!.publico_org);
  const cabecalhos = await headers();
  const host = cabecalhos.get("host") ?? "";
  const protocolo = host.startsWith("localhost") ? "http" : "https";
  const dominio = `${protocolo}://${host}`;

  // Samuel (02/12/26): admin vê os formulários da empresa toda; corretor
  // (imobiliário) vê e cria só os dele.
  const ehAdmin = usuario!.papel === "admin" || usuario!.super_admin === true;
  let consulta = supabase
    .from("iscas")
    .select("id, nome, slug, material_url, ativo")
    .eq("org_id", usuario!.org_id)
    .is("arquivado_em", null)
    .order("created_at", { ascending: false });
  if (!ehAdmin) consulta = consulta.eq("usuario_id", usuario!.id);
  const { data } = await consulta;

  const iscas = (data ?? []) as IscaLinha[];

  // Samuel (07/12/26): cada formulário mostra quantos cadastros já teve (e quantos
  // hoje). Conta os leads que ainda estão no CRM (os excluídos não entram, igual
  // ao resumo da campanha). Uma contagem por formulário, sem trazer os leads.
  const inicioDeHoje = `${new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}T00:00:00-03:00`;
  const contagens = await Promise.all(
    iscas.map(async (isca) => {
      const [{ count: total }, { count: hoje }] = await Promise.all([
        supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .eq("isca_id", isca.id)
          .is("arquivado_em", null),
        supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .eq("isca_id", isca.id)
          .is("arquivado_em", null)
          .gte("created_at", inicioDeHoje),
      ]);
      return [isca.id, { total: total ?? 0, hoje: hoje ?? 0 }] as const;
    })
  );
  const cadastrosPorIsca = new Map(contagens);

  return (
    <>
      <PageHeader
        titulo={imobiliario ? "Captura de leads" : "Iscas"}
        acao={
          <div className="flex gap-2">
            <Link
              href="/iscas/novo?tipo=contato"
              className={
                imobiliario
                  ? "rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
                  : "rounded-md border border-blue-600 px-4 py-2 text-sm font-medium text-blue-600 shadow-sm transition hover:bg-blue-50"
              }
            >
              + Novo formulário
            </Link>
            {!imobiliario && (
              <Link
                href="/iscas/novo?tipo=grupo"
                className="rounded-md border border-blue-600 px-4 py-2 text-sm font-medium text-blue-600 shadow-sm transition hover:bg-blue-50"
              >
                + Grupo do WhatsApp
              </Link>
            )}
            {!imobiliario && (
              <Link
                href="/iscas/novo?tipo=material"
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
              >
                + Nova isca
              </Link>
            )}
          </div>
        }
      />

      <main className="space-y-4 px-6 py-6">
        <p className="text-sm text-neutral-500">
          {imobiliario
            ? ehAdmin
              ? "Cada formulário tem um link público próprio. Quem preencher nome e telefone já vira lead aqui no CRM e, no final, pode falar direto com o seu WhatsApp. Você edita o nome, o WhatsApp e a mensagem quando quiser."
              : "Crie o seu formulário com o seu WhatsApp. Quem preencher nome e telefone já vira lead seu aqui no CRM e, no final, fala direto com você. Cada corretor vê só os formulários que criou."
            : "Cada isca tem um link público próprio. Quem clicar preenche nome e WhatsApp, já vira lead aqui no CRM e recebe o link do material na hora — sem você precisar mandar nada."}
        </p>

        {iscas.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-white px-4 py-10 text-center text-sm text-neutral-400">
            {imobiliario ? "Nenhum formulário criado ainda." : "Nenhuma isca criada ainda."}
          </div>
        ) : (
          <div className="divide-y divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
            {iscas.map((isca) => (
              <div key={isca.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium text-neutral-900">{isca.nome}</p>
                    {!isca.material_url && (
                      <span className="shrink-0 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700">
                        Formulário
                      </span>
                    )}
                    {!isca.ativo && (
                      <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-bold uppercase text-neutral-500">
                        Inativa
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-neutral-400">
                    {dominio}/{isca.slug}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {(() => {
                    const c = cadastrosPorIsca.get(isca.id) ?? { total: 0, hoje: 0 };
                    return (
                      <div
                        className={`min-w-[104px] rounded-xl border px-4 py-2 text-center ${
                          c.total > 0 ? "border-blue-200 bg-blue-50" : "border-neutral-200 bg-neutral-50"
                        }`}
                      >
                        <p
                          className={`text-2xl font-extrabold leading-none ${
                            c.total > 0 ? "text-blue-700" : "text-neutral-400"
                          }`}
                        >
                          {c.total}
                        </p>
                        <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-neutral-500">
                          {c.total === 1 ? "cadastro" : "cadastros"}
                        </p>
                        {c.hoje > 0 && (
                          <p className="mt-0.5 text-[11px] font-semibold text-emerald-600">+{c.hoje} hoje</p>
                        )}
                      </div>
                    );
                  })()}
                  <a
                    href={`${dominio}/${isca.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50"
                  >
                    Abrir formulário
                  </a>
                  <CopiarLinkIscaButton link={`${dominio}/${isca.slug}`} />
                  <QrCodeIsca link={`${dominio}/${isca.slug}`} nomeArquivo={slugificar(isca.nome)} />
                  <Link
                    href={`/iscas/${isca.id}`}
                    className="px-2 py-2 text-xs font-medium text-blue-600 hover:text-blue-700"
                  >
                    Editar
                  </Link>
                  <ArquivarIscaButton iscaId={isca.id} />
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
