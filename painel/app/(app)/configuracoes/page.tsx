import Link from "next/link";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { OrigensConfig } from "@/components/origens-config";
import { ProdutosConfig } from "@/components/produtos-config";
import { MetasConfigForm } from "@/components/metas-config-form";
import { BonusSdrConfigForm } from "@/components/bonus-sdr-config-form";
import { PixelsConfigForm } from "@/components/pixels-config-form";
import { EquipesConfig } from "@/components/equipes-config";
import { PlantaoConfig } from "@/components/plantao-config";
import { redirect } from "next/navigation";
import { ehGerenteDeEquipe } from "@/lib/equipes/gerente";
import type { BonusSdrConfig } from "@/lib/metricas";
import { paginasOcultasDaOrg } from "@/lib/paginas-ocultas";
import { ORG_ID_SAMUEL } from "@/lib/scripts-sdr";

type MetasConfig = {
  piso_leads_dia: number;
  piso_reunioes_dia: number;
  taxa_agendamento_min: number;
  taxa_comparecimento_min: number;
  taxa_venda_min: number;
};

export default async function ConfiguracoesPage() {
  const supabase = await createClient();
  const { usuario } = await usuarioAutenticado();

  const souAdmin = usuario?.papel === "admin";
  const souSuperAdmin = usuario?.super_admin === true;
  // Gerente de equipe edita as Origens (Samuel, 03/12/26); corretor comum não entra aqui.
  const souGerente = !souAdmin && !souSuperAdmin && (await ehGerenteDeEquipe(supabase, usuario!.id));
  if (!souAdmin && !souSuperAdmin && !souGerente) redirect("/leads");
  const podeEditarListas = souAdmin || souGerente;
  const ehImobiliario = usuario?.publico_org === "imobiliario";
  // Seções que a empresa escondeu (orgs.paginas_ocultas), ex.: Banker -
  // Consorcio não mostra "Metas e taxas" nem "Valores do bônus".
  const ocultas = await paginasOcultasDaOrg(supabase, usuario!.org_id);
  const ocultaMetas = ocultas.includes("config:metas");
  const ocultaBonus = ocultas.includes("config:bonus");

  const [{ data: metasData }, { data: origensData }, { data: produtosData }, { data: bonusSdrData }, { data: orgData }] =
    await Promise.all([
      supabase
        .from("metas_config")
        .select(
          "piso_leads_dia, piso_reunioes_dia, taxa_agendamento_min, taxa_comparecimento_min, taxa_venda_min"
        )
        .eq("org_id", usuario!.org_id)
        .single(),
      podeEditarListas
        ? supabase.from("origens").select("id, nome").order("nome")
        : Promise.resolve({ data: null }),
      souAdmin && !ehImobiliario
        ? supabase.from("produtos").select("id, nome, duracao_meses").order("nome")
        : Promise.resolve({ data: null }),
      souAdmin && !ehImobiliario
        ? supabase.from("bonus_sdr_config").select("*").eq("org_id", usuario!.org_id).maybeSingle()
        : Promise.resolve({ data: null }),
      souAdmin
        ? supabase
            .from("orgs")
            .select("meta_pixel_id, google_tag_id, distribuicao_automatica_leads")
            .eq("id", usuario!.org_id)
            .single()
        : Promise.resolve({ data: null }),
    ]);

  // Equipes (só imobiliário, só admin): gerente + corretores de cada equipe.
  const mostrarEquipes = souAdmin && ehImobiliario;
  const [{ data: equipesData }, { data: usuariosEquipeData }] = mostrarEquipes
    ? await Promise.all([
        supabase
          .from("equipes")
          .select("id, nome, gerente_id")
          .eq("org_id", usuario!.org_id)
          .is("arquivado_em", null)
          .order("nome"),
        supabase
          .from("usuarios")
          .select("id, nome, papel, equipe_id, recebe_distribuicao, super_admin")
          .eq("org_id", usuario!.org_id)
          .eq("papel", "membro")
          .order("nome"),
      ])
    : [{ data: null }, { data: null }];

  const metas = metasData as MetasConfig | null;
  const origens = origensData ?? [];
  const produtos = produtosData ?? [];
  const bonusSdrConfig = bonusSdrData as BonusSdrConfig | null;
  const org = orgData as {
    meta_pixel_id: string | null;
    google_tag_id: string | null;
    distribuicao_automatica_leads: boolean | null;
  } | null;

  // Plantão de leads (SAAB, 14/12/26): só empresa com o rodízio automático ligado. Entram na lista os
  // corretores que o rodízio considera (nem admin, nem super admin, nem gerente de equipe).
  const gerentesIds = new Set(
    ((equipesData ?? []) as { gerente_id: string | null }[]).map((e) => e.gerente_id).filter(Boolean) as string[]
  );
  const corretoresPlantao = (
    (usuariosEquipeData ?? []) as { id: string; nome: string; recebe_distribuicao: boolean; super_admin: boolean | null }[]
  )
    .filter((u) => !u.super_admin && !gerentesIds.has(u.id))
    .map((u) => ({ id: u.id, nome: u.nome, recebe: u.recebe_distribuicao }));
  const mostrarPlantao = mostrarEquipes && org?.distribuicao_automatica_leads === true && corretoresPlantao.length > 0;

  return (
    <>
      <PageHeader titulo="Configurações" />

      <main className={`${ehImobiliario ? "max-w-5xl" : "max-w-6xl"} px-6 py-6`}>
        {/* Equipes em destaque (Samuel, 03/12/26): é a configuração mais importante do imobiliário —
            fica no topo, com título grande e cartão azul, antes de tudo. */}
        {mostrarEquipes && (
          <section className="mb-8 rounded-2xl border-2 border-blue-200 bg-blue-50 p-6 shadow-md">
            <h2 className="mb-1 flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-neutral-900 dark:!text-white">
              <span className="h-6 w-1.5 shrink-0 rounded-full bg-[#2563eb]" />
              Equipes
            </h2>
            <p className="mb-5 text-sm text-neutral-600 dark:!text-white">
              Separe os corretores em equipes e escolha o gerente de cada uma. O gerente só vê os leads e os números
              dos corretores da própria equipe e pode passar lead entre eles. Você (administrador) continua vendo tudo.
            </p>
            <EquipesConfig
              equipes={(equipesData ?? []) as { id: string; nome: string; gerente_id: string | null }[]}
              usuarios={((usuariosEquipeData ?? []) as { id: string; nome: string; equipe_id: string | null }[]).map((u) => ({
                id: u.id,
                nome: u.nome,
                equipe_id: u.equipe_id,
              }))}
            />
          </section>
        )}

        {/* Plantão de leads (SAAB, 14/12/26): o administrador escolhe quem recebe os leads novos do
            tráfego/formulários — ex.: só quem está de plantão no fim de semana. */}
        {mostrarPlantao && (
          <section className="mb-8 rounded-2xl border-2 border-green-200 bg-green-50 p-6 shadow-md dark:!border-green-900 dark:!bg-green-950/30">
            <h2 className="mb-1 flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-neutral-900 dark:!text-white">
              <span className="h-6 w-1.5 shrink-0 rounded-full bg-green-600" />
              Plantão de leads
            </h2>
            <p className="mb-5 text-sm text-neutral-600 dark:!text-white">
              Escolha quem vai receber os leads novos do tráfego e dos formulários. Quem estiver desmarcado não recebe
              nenhum lead novo até você marcar de novo. Os leads que o corretor já tem continuam com ele. Você
              (administrador) e os gerentes de equipe não entram nessa lista.
            </p>
            <PlantaoConfig corretores={corretoresPlantao} />
          </section>
        )}

        {/* Empresas clientes (só o dono da plataforma): faixa fina, pra não disputar espaço com as listas. */}
        {souSuperAdmin && (
          <section className="mb-8 flex flex-wrap items-center justify-between gap-5 rounded-2xl border-2 border-blue-200 bg-blue-50 p-6 shadow-md">
            <div className="min-w-0">
              <h2 className="mb-1 flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-neutral-900 dark:!text-white">
                <span className="h-6 w-1.5 shrink-0 rounded-full bg-[#2563eb]" />
                Empresas clientes
              </h2>
              <p className="text-sm text-neutral-600 dark:!text-white">
                Gerencie os clientes que usam esse CRM — cadastrar acesso novo, suspender ou reativar.
              </p>
            </div>
            <Link
              href="/empresas"
              className="inline-flex items-center rounded-lg bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-md transition hover:bg-blue-700"
            >
              Gerenciar empresas
            </Link>
          </section>
        )}

        {/* Integrações, Origens e Produtos lado a lado no topo (Samuel, 03/12/26). */}
        {(souAdmin || podeEditarListas) && (
          <div
            className={`mb-6 grid grid-cols-1 items-start gap-6 ${
              (souAdmin ? 1 : 0) + (podeEditarListas ? 1 : 0) + (souAdmin && !ehImobiliario ? 1 : 0) >= 3
                ? "lg:grid-cols-3"
                : "lg:grid-cols-2"
            }`}
          >
            {souAdmin && (
              <div className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
                <h2 className="mb-1 text-sm font-semibold text-neutral-800">Integrações</h2>
                <p className="mb-4 text-xs text-neutral-500">
                  Conexões com outras ferramentas (Facebook, WhatsApp e outras).
                </p>
                <Link
                  href="/integracoes"
                  className="inline-flex items-center rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
                >
                  Gerenciar integrações
                </Link>
              </div>
            )}

            {podeEditarListas && (
              <div className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
                <h2 className="mb-1 text-sm font-semibold text-neutral-800">Origens dos leads</h2>
                <p className="mb-4 text-xs text-neutral-500">
                  Lista que aparece no cadastro do lead. Quem cadastra também pode digitar uma origem nova ali — ela
                  entra aqui automaticamente. Renomear uma origem atualiza todos os leads que já usam ela.
                </p>
                <OrigensConfig origens={origens} />
              </div>
            )}

            {/* Imobiliário não tem "produto" — o que se vende é o imóvel cadastrado em Imóveis,
                escolhido direto na hora de marcar a venda (ver components/marcar-vendido-form.tsx). */}
            {souAdmin && !ehImobiliario && (
              <div className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
                <h2 className="mb-1 text-sm font-semibold text-neutral-800">Produtos</h2>
                <p className="mb-4 text-xs text-neutral-500">
                  Lista que aparece ao marcar uma venda. Renomear um produto atualiza todos os leads que já usam ele.{usuario!.org_id === ORG_ID_SAMUEL && " A duração (em meses) calcula sozinha o prazo final no Sucesso do Cliente."}
                </p>
                <ProdutosConfig
                  produtos={produtos}
                  publicoOrg={usuario!.publico_org}
                  mostrarDuracao={usuario!.org_id === ORG_ID_SAMUEL}
                />
              </div>
            )}
          </div>
        )}

        {souAdmin && org && (
          <div className="mb-6 rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
            <h2 className="mb-1 text-sm font-semibold text-neutral-800">
              Pixels de rastreamento (Meta e Google)
            </h2>
            <p className="mb-4 text-xs text-neutral-500">
              {/* Imobiliário não tem isca: só formulários (Samuel, 03/12/26). */}
              {ehImobiliario ? (
                <>
                  Um pixel só, vale pra todos os formulários dessa empresa. Dispara
                  &quot;Lead&quot; assim que a pessoa se cadastra no formulário — não
                  dispara ao só abrir a página.
                </>
              ) : (
                <>
                  Um pixel só, vale pra todas as iscas dessa empresa. Dispara
                  &quot;Lead&quot; assim que a pessoa termina de responder todas
                  as perguntas na página de captura — não dispara ao só abrir a
                  página, nem ao clicar em WhatsApp ou baixar material.
                </>
              )}
            </p>
            <PixelsConfigForm
              metaPixelId={org.meta_pixel_id}
              googleTagId={org.google_tag_id}
            />
          </div>
        )}

        {souAdmin && metas && !ocultaMetas && (
          <div className="mb-6 rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
            <h2 className="mb-1 text-sm font-semibold text-neutral-800">
              Metas e taxas do sistema
            </h2>
            <p className="mb-4 text-xs text-neutral-500">
              O piso é chão, nunca teto — bater ele não é motivo pra reduzir.
              As taxas não mudam sozinhas por performance, só se você trocar
              aqui.
            </p>
            <MetasConfigForm metas={metas} publicoOrg={usuario!.publico_org} />
          </div>
        )}

        {bonusSdrConfig && !ocultaBonus && (
          <div className="mt-6 rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
            <h2 className="mb-1 text-sm font-semibold text-neutral-800">
              Valores do bônus SDR
            </h2>
            <p className="mb-4 text-xs text-neutral-500">
              Os valores usados no cálculo da página Bônus SDR do mês atual.
            </p>
            <BonusSdrConfigForm config={bonusSdrConfig} publicoOrg={usuario!.publico_org} />
          </div>
        )}
      </main>
    </>
  );
}
