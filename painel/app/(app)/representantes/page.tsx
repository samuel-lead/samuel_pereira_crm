import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { FiltroPeriodo } from "@/components/filtro-periodo";
import { FiltrosRepresentantes } from "@/components/filtros-representantes";
import { DashboardRepresentantes } from "@/components/dashboard-representantes";
import { PainelRepresentantes, type LinhaRepresentante } from "@/components/painel-representantes";
import { buscarTodas } from "@/lib/supabase/paginar";
import { resolverPeriodo } from "@/lib/periodo";
import { calcularPainel, type LeadRep } from "@/lib/representantes/painel";
import { ehGondolas } from "@/lib/terminologia";

// Representantes (Samuel, 17/12/26): dashboard com filtros (período, representante, busca) e a aba
// "Equipe e links" pra cadastrar quem manda lead e venda pelo link no celular.
// Só admin, só Inove Gôndolas.
type Params = {
  aba?: string;
  periodo?: string;
  mesAno?: string;
  de?: string;
  ate?: string;
  rep?: string;
  ver?: string;
  busca?: string;
  limite?: string;
};

export default async function RepresentantesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const { usuario } = await usuarioAutenticado();
  if (!usuario || !(usuario.papel === "admin" || usuario.super_admin) || !ehGondolas(usuario.publico_org)) redirect("/dashboard");

  const supabase = await createClient();
  const [{ data: repsData }, { data: leadsData }, { data: niveisData }] = await Promise.all([
    supabase
      .from("representantes")
      .select("id, nome, whatsapp, token, ativo")
      .eq("org_id", usuario.org_id)
      .is("arquivado_em", null)
      .order("created_at"),
    buscarTodas<LeadRep>((de, ate) =>
      supabase
        .from("leads")
        .select("id, nome, telefone_e164, declarado_em, status, valor_venda, vendido_em, representante_id, nivel_ordem, representante_veio_de")
        .eq("org_id", usuario.org_id)
        .not("representante_id", "is", null)
        .is("arquivado_em", null)
        .order("declarado_em", { ascending: false })
        .order("id")
        .range(de, ate)
    ),
    supabase.from("niveis").select("ordem, nome").eq("org_id", usuario.org_id),
  ]);

  const reps = repsData ?? [];
  const leads = leadsData ?? [];
  const aba = sp.aba === "equipe" ? "equipe" : "painel";

  const base = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (v && k !== "limite") base.set(k, v);
  const link = (mudar: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(base.toString());
    mudar(p);
    return `/representantes?${p.toString()}`;
  };

  const abaClasse = (ativa: boolean) =>
    `rounded-lg px-4 py-2 text-sm font-semibold transition ${ativa ? "bg-neutral-900 text-white shadow-sm" : "text-neutral-600 hover:bg-neutral-100"}`;
  const abas = (
    <div className="inline-flex gap-1 rounded-xl border border-neutral-200 bg-white p-1 shadow-sm">
      <Link href={link((p) => p.delete("aba"))} className={abaClasse(aba === "painel")}>
        Painel
      </Link>
      <Link href={link((p) => p.set("aba", "equipe"))} className={abaClasse(aba === "equipe")}>
        Equipe e links
      </Link>
    </div>
  );

  if (aba === "equipe") {
    const linhas: LinhaRepresentante[] = reps.map((r) => {
      const meus = leads.filter((l) => l.representante_id === r.id);
      const vendidos = meus.filter((l) => l.status === "vendido");
      return {
        id: r.id,
        nome: r.nome,
        whatsapp: r.whatsapp,
        token: r.token,
        ativo: r.ativo,
        leads: meus.length,
        vendas: vendidos.length,
        valor: vendidos.reduce((s, l) => s + Number(l.valor_venda ?? 0), 0),
      };
    });
    return (
      <>
        <PageHeader titulo="Representantes" />
        <main className="space-y-6 bg-[#f4f5f7] px-4 py-6 sm:px-6">
          {abas}
          <PainelRepresentantes representantes={linhas} />
        </main>
      </>
    );
  }

  const agora = new Date();
  // Sem filtro escolhido, mostra o mês atual. "Todos" (periodo=todos) tira o filtro de data.
  const todos = sp.periodo === "todos";
  const periodo = todos ? null : (resolverPeriodo(sp, agora) ?? resolverPeriodo({ periodo: "mes" }, agora)!);
  const repAtual = reps.some((r) => r.id === sp.rep) ? (sp.rep as string) : "";
  const ver = sp.ver === "vendas" ? "vendas" : "leads";
  const limite = Math.min(Math.max(Number(sp.limite) || 100, 100), 2000);
  const busca = (sp.busca ?? "").slice(0, 80);

  const resultado = calcularPainel({
    leads,
    reps,
    niveis: new Map((niveisData ?? []).map((n) => [n.ordem as number, n.nome as string])),
    inicio: periodo?.inicio ?? null,
    fim: periodo?.fim ?? null,
    repId: repAtual || null,
    ver,
    busca,
    limite,
  });

  const periodoTitulo = periodo ? (periodo.subtitulo ? `${periodo.titulo} (${periodo.subtitulo})` : periodo.titulo) : "Todo o período";
  const repNome = reps.find((r) => r.id === repAtual)?.nome ?? null;
  const temMais = resultado.totalLista > resultado.lista.length;

  return (
    <>
      <PageHeader titulo="Representantes" />
      <main className="space-y-5 bg-[#f4f5f7] px-4 py-6 sm:px-6">
        {abas}

        {reps.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-white px-6 py-12 text-center">
            <p className="text-base font-semibold text-neutral-800">Nenhum representante cadastrado ainda</p>
            <p className="mt-1 text-sm text-neutral-500">Cadastre o primeiro na aba “Equipe e links” e mande o link pelo WhatsApp.</p>
            <Link href={link((p) => p.set("aba", "equipe"))} className="mt-4 inline-block rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white">
              Cadastrar representante
            </Link>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-stretch gap-3">
              {/* publicoOrg="imobiliario" só pra o seletor de ano começar em 2020: o representante pode lançar venda antiga. */}
              <FiltroPeriodo
                baseHref="/representantes"
                periodoAtual={periodo?.chave ?? null}
                mesAnoAtual={sp.mesAno}
                deAtual={sp.de}
                ateAtual={sp.ate}
                outrosParams={{ rep: sp.rep, busca: sp.busca, ver: sp.ver }}
                publicoOrg="imobiliario"
                opcaoTodos={{ ativo: todos }}
                compacto
              />
            </div>
            <FiltrosRepresentantes representantes={reps.map((r) => ({ id: r.id, nome: r.nome }))} repAtual={repAtual} buscaAtual={busca} />
            <DashboardRepresentantes
              r={resultado}
              periodoTitulo={periodoTitulo}
              repNome={repNome}
              ver={ver}
              hrefVer={(v) => link((p) => p.set("ver", v))}
              hrefRep={(id) => link((p) => p.set("rep", id))}
              hrefMais={temMais ? link((p) => p.set("limite", String(limite + 100))) : null}
              busca={busca}
            />
          </>
        )}
      </main>
    </>
  );
}
