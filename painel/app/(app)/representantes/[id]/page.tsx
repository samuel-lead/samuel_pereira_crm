import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { StatCell } from "@/components/stat-cell";
import { buscarTodas } from "@/lib/supabase/paginar";
import { ehGondolas } from "@/lib/terminologia";

// Página de UM representante (Samuel, 17/12/26): os leads dele, como ele mesmo vê no link,
// com busca, filtros e "mostrar mais" (30 por vez — um representante pode ter milhares).
const FUSO = "America/Sao_Paulo";
const POR_PAGINA = 30;
const dinheiro = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO });
function telefoneBR(t: string | null) {
  if (!t) return "";
  const d = t.replace(/\D/g, "").replace(/^55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t;
}

type Lead = {
  id: string;
  nome: string;
  telefone_e164: string | null;
  status: string | null;
  valor_venda: number | null;
  vendido_em: string | null;
  proposta_valor: number | null;
  proposta_enviada_em: string | null;
  declarado_em: string;
  nivel_ordem: number | null;
  representante_veio_de: string | null;
};

const FILTROS = [
  ["todos", "Todos"],
  ["sem", "Sem proposta"],
  ["propostas", "Propostas"],
  ["vendidos", "Vendidos"],
] as const;

export default async function RepresentantePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ filtro?: string; busca?: string; limite?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { usuario } = await usuarioAutenticado();
  if (!usuario || !(usuario.papel === "admin" || usuario.super_admin) || !ehGondolas(usuario.publico_org)) redirect("/dashboard");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: rep } = await supabase
    .from("representantes")
    .select("id, nome, whatsapp, ativo")
    .eq("id", id)
    .eq("org_id", usuario.org_id)
    .is("arquivado_em", null)
    .maybeSingle();
  if (!rep) notFound();

  const [{ data: leadsData }, { data: niveisData }] = await Promise.all([
    buscarTodas<Lead>((de, ate) =>
      supabase
        .from("leads")
        .select("id, nome, telefone_e164, status, valor_venda, vendido_em, proposta_valor, proposta_enviada_em, declarado_em, nivel_ordem, representante_veio_de")
        .eq("org_id", usuario.org_id)
        .eq("representante_id", id)
        .is("arquivado_em", null)
        .order("declarado_em", { ascending: false })
        .order("id")
        .range(de, ate)
    ),
    supabase.from("niveis").select("ordem, nome").eq("org_id", usuario.org_id),
  ]);
  const leads = leadsData ?? [];
  const etapa = new Map((niveisData ?? []).map((n) => [n.ordem as number, n.nome as string]));

  const vendidos = leads.filter((l) => l.status === "vendido");
  const propostas = leads.filter((l) => l.proposta_enviada_em);
  const valor = vendidos.reduce((s, l) => s + Number(l.valor_venda ?? 0), 0);
  const conversao = leads.length ? (vendidos.length / leads.length) * 100 : null;

  const filtro = FILTROS.some(([k]) => k === sp.filtro) ? (sp.filtro as string) : "todos";
  const busca = (sp.busca ?? "").trim().slice(0, 80);
  const termo = busca.toLowerCase();
  const digitos = termo.replace(/\D/g, "");
  const limite = Math.min(Math.max(Number(sp.limite) || POR_PAGINA, POR_PAGINA), 5000);

  const filtrados = leads.filter((l) => {
    const vendido = l.status === "vendido";
    const emProposta = !vendido && !!l.proposta_enviada_em;
    if (filtro === "sem" && (vendido || emProposta)) return false;
    if (filtro === "propostas" && !emProposta) return false;
    if (filtro === "vendidos" && !vendido) return false;
    if (!termo) return true;
    return l.nome.toLowerCase().includes(termo) || (digitos.length >= 3 && (l.telefone_e164 ?? "").includes(digitos));
  });
  const visiveis = filtrados.slice(0, limite);

  const url = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const base: Record<string, string | undefined> = { filtro: filtro === "todos" ? undefined : filtro, busca: busca || undefined, ...extra };
    for (const [k, v] of Object.entries(base)) if (v) p.set(k, v);
    const q = p.toString();
    return `/representantes/${id}${q ? `?${q}` : ""}`;
  };
  const chip = (ativo: boolean) =>
    `rounded-lg px-3.5 py-2 text-sm font-medium transition ${ativo ? "bg-blue-600 text-white shadow-sm" : "text-neutral-600 hover:bg-neutral-100"}`;

  return (
    <>
      <PageHeader titulo={rep.nome} />
      <main className="space-y-5 bg-[#f4f5f7] px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/representantes" className="text-sm font-semibold text-blue-700 hover:underline">
            ← Todos os representantes
          </Link>
          <p className="text-sm text-neutral-500">
            {rep.whatsapp ? `WhatsApp ${telefoneBR(rep.whatsapp)}` : "Sem WhatsApp"} ·{" "}
            <span className={rep.ativo ? "font-semibold text-emerald-700" : "font-semibold text-neutral-500"}>{rep.ativo ? "Link ativo" : "Link desativado"}</span>
          </p>
        </div>

        <div className="grid grid-cols-2 divide-x divide-y divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm sm:grid-cols-5 sm:divide-y-0">
          <StatCell label="Leads" value={leads.length} />
          <StatCell label="Propostas" value={propostas.length} />
          <StatCell label="Vendas" value={vendidos.length} />
          <StatCell label="Vendido" value={dinheiro(valor)} />
          <StatCell label="Conversão" value={conversao === null ? "—" : `${conversao.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`} sub="vendas ÷ leads" />
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm">
          <form action={`/representantes/${id}`} className="flex min-w-[220px] flex-1 gap-2">
            {filtro !== "todos" && <input type="hidden" name="filtro" value={filtro} />}
            <input
              name="busca"
              defaultValue={busca}
              placeholder="Buscar lead por nome ou WhatsApp"
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
              Buscar
            </button>
          </form>
          <div className="inline-flex flex-wrap gap-1 rounded-xl border border-neutral-200 p-1">
            {FILTROS.map(([k, rot]) => (
              <Link key={k} href={url({ filtro: k === "todos" ? undefined : k })} className={chip(filtro === k)}>
                {rot}
              </Link>
            ))}
          </div>
          <div className="ml-auto flex items-baseline gap-2 rounded-xl bg-blue-50 px-4 py-2 text-blue-700">
            <span className="text-3xl font-extrabold leading-none">{filtrados.length}</span>
            <span className="text-sm font-semibold">lead{filtrados.length === 1 ? "" : "s"}</span>
          </div>
        </div>

        {visiveis.length === 0 ? (
          <p className="rounded-xl border border-dashed border-neutral-300 bg-white px-5 py-10 text-center text-sm text-neutral-500">
            {leads.length === 0 ? "Esse representante ainda não cadastrou nenhum lead." : "Nenhum lead com esses filtros."}
          </p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {visiveis.map((l) => {
              const vendido = l.status === "vendido";
              const emProposta = !vendido && !!l.proposta_enviada_em;
              return (
                <li key={l.id}>
                  <Link href={`/leads/${l.id}`} className="block rounded-xl border border-neutral-200 bg-white p-4 shadow-sm transition hover:border-blue-300 hover:shadow-md">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-words text-base font-semibold text-neutral-900">{l.nome}</p>
                        <p className="text-sm text-neutral-500">{telefoneBR(l.telefone_e164)}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                          vendido ? "bg-emerald-50 text-emerald-700" : emProposta ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700"
                        }`}
                      >
                        {vendido ? "Vendido" : emProposta ? "Proposta enviada" : (etapa.get(l.nivel_ordem ?? 0) ?? "Lead")}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-neutral-500">
                      <span>
                        Cadastrado em {dataBR(l.declarado_em)}
                        {l.representante_veio_de ? ` · ${l.representante_veio_de}` : ""}
                      </span>
                      {vendido ? (
                        <span className="font-semibold text-emerald-700">
                          {dinheiro(Number(l.valor_venda ?? 0))}
                          {l.vendido_em ? ` · ${dataBR(l.vendido_em)}` : ""}
                        </span>
                      ) : emProposta ? (
                        <span className="font-semibold text-amber-700">
                          Proposta {dinheiro(Number(l.proposta_valor ?? 0))}
                          {l.proposta_enviada_em ? ` · ${dataBR(l.proposta_enviada_em)}` : ""}
                        </span>
                      ) : null}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {filtrados.length > visiveis.length && (
          <div className="text-center">
            <Link
              href={url({ limite: String(limite + POR_PAGINA) })}
              scroll={false}
              className="inline-block rounded-lg border border-blue-300 bg-white px-5 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-50"
            >
              Mostrar mais ({filtrados.length - visiveis.length} restantes)
            </Link>
          </div>
        )}
      </main>
    </>
  );
}
