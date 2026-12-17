import Link from "next/link";
import { StatCell } from "@/components/stat-cell";
import type { LinhaLista, LinhaRanking, Ponto, ResultadoPainel } from "@/lib/representantes/painel";

// Dashboard dos representantes da Inove Gôndolas (Samuel, 17/12/26): números do período, gráficos,
// ranking, de onde vêm os leads, onde eles estão no funil e a lista completa.
const FUSO = "America/Sao_Paulo";
const dinheiro = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const dataBR = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO }) : "—");
const telefone = (t: string | null) => {
  if (!t) return "";
  const d = t.replace(/\D/g, "").replace(/^55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t;
};

function Cartao({ titulo, sub, children }: { titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
      <div className="mb-4">
        <h2 className="text-base font-bold text-neutral-900">{titulo}</h2>
        {sub && <p className="text-xs text-neutral-500">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

function Barras({ pontos, campo, formato, cor }: { pontos: Ponto[]; campo: "leads" | "valor"; formato: (v: number) => string; cor: string }) {
  const max = Math.max(1, ...pontos.map((p) => p[campo]));
  const passo = pontos.length > 16 ? Math.ceil(pontos.length / 12) : 1;
  const total = pontos.reduce((s, p) => s + p[campo], 0);
  if (total === 0) {
    return <p className="rounded-lg bg-neutral-50 px-4 py-10 text-center text-sm text-neutral-400">Nada nesse período.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <div className="flex h-44 items-end gap-1" style={{ minWidth: pontos.length > 20 ? pontos.length * 24 : undefined }}>
        {pontos.map((p, i) => {
          const v = p[campo];
          return (
            <div key={p.chave} className="flex h-full min-w-[14px] flex-1 flex-col items-center justify-end" title={`${p.rotulo}: ${formato(v)}`}>
              {v > 0 && pontos.length <= 12 && <span className="mb-1 text-[10px] font-semibold text-neutral-600">{formato(v)}</span>}
              <div className="w-full max-w-[56px] rounded-t" style={{ height: `${Math.max((v / max) * 100, v > 0 ? 3 : 0)}%`, backgroundColor: v > 0 ? cor : "#e5e5e5", minHeight: v > 0 ? 3 : 1 }} />
              <span className="mt-1 h-3 text-[10px] leading-3 text-neutral-400">{i % passo === 0 ? p.rotulo : ""}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BarrasHorizontais({ itens, cor }: { itens: { nome: string; total: number }[]; cor: string }) {
  if (itens.length === 0) return <p className="py-6 text-center text-sm text-neutral-400">Nada nesse período.</p>;
  const max = Math.max(...itens.map((i) => i.total));
  const soma = itens.reduce((s, i) => s + i.total, 0);
  return (
    <ul className="space-y-2.5">
      {itens.map((i) => (
        <li key={i.nome}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="break-words text-neutral-700">{i.nome}</span>
            <span className="shrink-0 font-semibold text-neutral-900">
              {i.total} <span className="font-normal text-neutral-400">({Math.round((i.total / soma) * 100)}%)</span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-neutral-100">
            <div className="h-2 rounded-full" style={{ width: `${(i.total / max) * 100}%`, backgroundColor: cor }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Ranking({ linhas, linkRep }: { linhas: LinhaRanking[]; linkRep: (id: string) => string }) {
  const maxValor = Math.max(1, ...linhas.map((l) => l.valor));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-left text-xs uppercase tracking-wide text-neutral-400">
            <th className="w-8 py-2 font-medium">#</th>
            <th className="py-2 font-medium">Representante</th>
            <th className="py-2 text-right font-medium">Leads</th>
            <th className="py-2 text-right font-medium">Vendas</th>
            <th className="py-2 text-right font-medium">Conversão</th>
            <th className="py-2 text-right font-medium">Ticket médio</th>
            <th className="py-2 pl-4 font-medium">Vendido</th>
            <th className="py-2 text-right font-medium">Último cadastro</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {linhas.map((l, i) => (
            <tr key={l.id}>
              <td className="py-3 text-lg font-extrabold text-neutral-300">{i + 1}</td>
              <td className="py-3 font-semibold text-neutral-900">
                <Link href={linkRep(l.id)} className="hover:underline">
                  {l.nome}
                </Link>
                {!l.ativo && <span className="ml-2 text-xs font-normal text-neutral-400">(link desativado)</span>}
              </td>
              <td className="py-3 text-right tabular-nums">{l.leads}</td>
              <td className="py-3 text-right tabular-nums">{l.vendas}</td>
              <td className="py-3 text-right tabular-nums">{pct(l.conversao)}</td>
              <td className="py-3 text-right tabular-nums">{l.ticket === null ? "—" : dinheiro(l.ticket)}</td>
              <td className="py-3 pl-4">
                <div className="flex items-center gap-2">
                  <div className="h-2 w-24 shrink-0 rounded-full bg-neutral-100">
                    <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${(l.valor / maxValor) * 100}%` }} />
                  </div>
                  <span className="font-semibold tabular-nums text-neutral-900">{dinheiro(l.valor)}</span>
                </div>
              </td>
              <td className="py-3 text-right text-neutral-500">{dataBR(l.ultimoCadastro)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Lista({ linhas, ver }: { linhas: LinhaLista[]; ver: "leads" | "vendas" }) {
  if (linhas.length === 0) {
    return <p className="rounded-lg bg-neutral-50 px-4 py-10 text-center text-sm text-neutral-400">Nenhum lead encontrado com esses filtros.</p>;
  }
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-xs uppercase tracking-wide text-neutral-400">
              <th className="py-2 font-medium">{ver === "vendas" ? "Venda" : "Cadastro"}</th>
              <th className="py-2 font-medium">Lead</th>
              <th className="py-2 font-medium">Representante</th>
              <th className="py-2 font-medium">De onde veio</th>
              <th className="py-2 font-medium">Etapa</th>
              <th className="py-2 text-right font-medium">Valor</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {linhas.map((l) => (
              <tr key={l.id}>
                <td className="py-3 whitespace-nowrap text-neutral-600">{ver === "vendas" ? dataBR(l.vendidoEm) : dataBR(l.cadastro)}</td>
                <td className="py-3">
                  <p className="font-semibold text-neutral-900">{l.nome}</p>
                  <p className="text-xs text-neutral-500">{telefone(l.telefone)}</p>
                </td>
                <td className="py-3 text-neutral-700">{l.representante}</td>
                <td className="py-3 text-neutral-600">{l.veioDe || "—"}</td>
                <td className="py-3">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${l.vendido ? "bg-emerald-50 text-emerald-700" : "bg-blue-50 text-blue-700"}`}>{l.etapa}</span>
                </td>
                <td className="py-3 text-right font-semibold tabular-nums text-neutral-900">{l.valor !== null ? dinheiro(l.valor) : "—"}</td>
                <td className="py-3 text-right">
                  <Link href={`/leads/${l.id}`} className="text-sm font-medium text-blue-600 hover:underline">
                    Abrir
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 md:hidden">
        {linhas.map((l) => (
          <li key={l.id} className="rounded-xl border border-neutral-200 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words font-semibold text-neutral-900">{l.nome}</p>
                <p className="text-xs text-neutral-500">{telefone(l.telefone)}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${l.vendido ? "bg-emerald-50 text-emerald-700" : "bg-blue-50 text-blue-700"}`}>{l.etapa}</span>
            </div>
            <p className="mt-2 text-xs text-neutral-500">
              {l.representante} · {l.veioDe || "origem não informada"}
            </p>
            <div className="mt-1 flex items-center justify-between text-xs text-neutral-500">
              <span>
                {ver === "vendas" ? "Venda" : "Cadastro"}: {ver === "vendas" ? dataBR(l.vendidoEm) : dataBR(l.cadastro)}
              </span>
              {l.valor !== null && <span className="text-sm font-semibold text-neutral-900">{dinheiro(l.valor)}</span>}
            </div>
            <Link href={`/leads/${l.id}`} className="mt-2 inline-block text-sm font-medium text-blue-600">
              Abrir lead
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export function DashboardRepresentantes({
  r,
  periodoTitulo,
  repNome,
  ver,
  hrefVer,
  hrefRep,
  hrefMais,
  busca,
}: {
  r: ResultadoPainel;
  periodoTitulo: string;
  repNome: string | null;
  ver: "leads" | "vendas";
  hrefVer: (v: "leads" | "vendas") => string;
  hrefRep: (id: string) => string;
  hrefMais: string | null;
  busca: string;
}) {
  const escopo = repNome ? `${repNome} · ${periodoTitulo}` : periodoTitulo;
  const aba = (ativo: boolean) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium transition ${ativo ? "bg-blue-600 text-white shadow-sm" : "text-neutral-600 hover:bg-neutral-100"}`;

  return (
    <div className="space-y-6">
      {/* Números do período, num cartão só */}
      <div className="grid grid-cols-2 divide-x divide-y divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
        <StatCell label="Leads cadastrados" value={r.leads} sub={escopo} />
        <StatCell label="Vendas" value={r.vendas} sub={r.leads > 0 ? `de ${r.leads} lead${r.leads === 1 ? "" : "s"}` : undefined} />
        <StatCell label="Valor vendido" value={dinheiro(r.valor)} />
        <StatCell label="Conversão" value={pct(r.conversao)} sub="vendas ÷ leads do período" />
        <StatCell label="Ticket médio" value={r.ticket === null ? "—" : dinheiro(r.ticket)} />
        <StatCell label="Representantes ativos" value={r.representantesAtivos} sub="cadastraram no período" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Cartao titulo="Leads cadastrados" sub={`${r.agrupamento === "dia" ? "Por dia" : "Por mês"} · ${escopo}`}>
          <Barras pontos={r.pontos} campo="leads" formato={(v) => String(v)} cor="#2563eb" />
        </Cartao>
        <Cartao titulo="Valor vendido" sub={`${r.agrupamento === "dia" ? "Por dia" : "Por mês"} · ${escopo}`}>
          <Barras pontos={r.pontos} campo="valor" formato={dinheiro} cor="#16a34a" />
        </Cartao>
      </div>

      <Cartao titulo="Ranking de representantes" sub={periodoTitulo}>
        {r.ranking.length === 0 ? <p className="py-6 text-center text-sm text-neutral-400">Nenhum representante cadastrado.</p> : <Ranking linhas={r.ranking} linkRep={hrefRep} />}
      </Cartao>

      <div className="grid gap-4 lg:grid-cols-2">
        <Cartao titulo="Onde estão os leads" sub={`Etapa de cada lead cadastrado · ${escopo}`}>
          <BarrasHorizontais itens={r.etapas} cor="#2563eb" />
        </Cartao>
        <Cartao titulo="De onde vêm os leads" sub={`Informado pelo representante · ${escopo}`}>
          <BarrasHorizontais itens={r.origens} cor="#7c3aed" />
        </Cartao>
      </div>

      <Cartao titulo={ver === "vendas" ? "Vendas do período" : "Leads cadastrados no período"} sub={`${r.totalLista} resultado${r.totalLista === 1 ? "" : "s"}${busca ? ` para “${busca}”` : ""} · ${escopo}`}>
        <div className="mb-4 inline-flex gap-1 rounded-xl border border-neutral-200 bg-white p-1">
          <Link href={hrefVer("leads")} className={aba(ver === "leads")}>
            Leads
          </Link>
          <Link href={hrefVer("vendas")} className={aba(ver === "vendas")}>
            Vendas
          </Link>
        </div>
        <Lista linhas={r.lista} ver={ver} />
        {hrefMais && (
          <div className="mt-4 text-center">
            <Link href={hrefMais} scroll={false} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
              Mostrar mais
            </Link>
          </div>
        )}
      </Cartao>
    </div>
  );
}
