"use client";

import { useMemo, useState } from "react";
import { StatCell } from "@/components/stat-cell";
import { hojeISO } from "@/lib/sucesso-cliente/jornada";
import type { ClienteSucesso } from "@/components/quadro-sucesso-cliente";

// Churn do Sucesso do Cliente (Samuel, 17/12/26): "taxa de churn, do início do mês ao fim, com
// filtro de trimestre, semestre e assim por diante".
//
//   taxa de churn = clientes que JÁ ERAM clientes no início do período e cancelaram nele ÷
//   clientes no início do período. (Quem entrou e saiu dentro do próprio período aparece em
//   "Cancelaram", mas não entra na taxa — senão ela poderia passar de 100%.)
//
// "Cancelou" = renovação marcada como "não renovou", com a data do cancelamento (leads.sucesso_churn_em).
// Quem está como "não renovou" mas sem data não entra na conta (não dá pra saber em que período
// caiu) — aparece num aviso pra Samuel informar a data.

type Preset = "mes" | "mes_passado" | "trimestre" | "trimestre_passado" | "semestre" | "semestre_passado" | "ano" | "personalizado";

const PRESETS: { valor: Preset; nome: string }[] = [
  { valor: "mes", nome: "Mês atual" },
  { valor: "mes_passado", nome: "Mês passado" },
  { valor: "trimestre", nome: "Trimestre" },
  { valor: "trimestre_passado", nome: "Trimestre passado" },
  { valor: "semestre", nome: "Semestre" },
  { valor: "semestre_passado", nome: "Semestre passado" },
  { valor: "ano", nome: "Ano" },
  { valor: "personalizado", nome: "Personalizado" },
];

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function iso(ano: number, mes0: number, dia: number) {
  const d = new Date(Date.UTC(ano, mes0, dia));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// Primeiro e último dia de um bloco de meses (mes0 = 0 a 11; pode passar de 11 ou ficar negativo).
function bloco(ano: number, mes0: number, qtdMeses: number): [string, string] {
  return [iso(ano, mes0, 1), iso(ano, mes0 + qtdMeses, 0)];
}

function periodoDoPreset(preset: Preset, hoje: string): [string, string] {
  const [ano, mes] = hoje.split("-").map(Number);
  const m0 = mes - 1;
  const tri = Math.floor(m0 / 3) * 3;
  const sem = m0 < 6 ? 0 : 6;
  switch (preset) {
    case "mes_passado":
      return bloco(ano, m0 - 1, 1);
    case "trimestre":
      return bloco(ano, tri, 3);
    case "trimestre_passado":
      return bloco(ano, tri - 3, 3);
    case "semestre":
      return bloco(ano, sem, 6);
    case "semestre_passado":
      return bloco(ano, sem - 6, 6);
    case "ano":
      return bloco(ano, 0, 12);
    default:
      return bloco(ano, m0, 1);
  }
}

function formatarData(dataISO: string) {
  const [a, m, d] = dataISO.split("-");
  return `${d}/${m}/${a}`;
}

function formatarMoeda(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarPercentual(v: number) {
  return `${(Math.round(v * 10) / 10).toString().replace(".", ",")}%`;
}

type Base = { id: string; entrada: string; churn: string | null; valor: number };

function calcular(clientes: Base[], ini: string, fim: string) {
  const noInicio = clientes.filter((c) => c.entrada < ini && (!c.churn || c.churn >= ini));
  const cancelaram = clientes.filter((c) => c.churn && c.churn >= ini && c.churn <= fim);
  const novos = clientes.filter((c) => c.entrada >= ini && c.entrada <= fim);
  const noFim = clientes.filter((c) => c.entrada <= fim && (!c.churn || c.churn > fim));
  const daBase = cancelaram.filter((c) => c.entrada < ini);
  return {
    inicio: noInicio.length,
    cancelaram: cancelaram.length,
    cancelaramDaBase: daBase.length,
    entraramESairam: cancelaram.length - daBase.length,
    novos: novos.length,
    fim: noFim.length,
    valorPerdido: cancelaram.reduce((t, c) => t + c.valor, 0),
    taxa: noInicio.length > 0 ? (daBase.length / noInicio.length) * 100 : null,
  };
}

// Meses (início e fim de cada um) que o período toca, cortados pelo próprio período.
function mesesDoPeriodo(ini: string, fim: string) {
  const lista: { rotulo: string; de: string; ate: string }[] = [];
  let [ano, m0] = ini.split("-").map(Number);
  m0 -= 1;
  for (let i = 0; i < 36; i++) {
    const [de, ate] = bloco(ano, m0, 1);
    if (de > fim) break;
    lista.push({ rotulo: `${MESES_CURTOS[m0]}/${String(ano).slice(2)}`, de: de < ini ? ini : de, ate: ate > fim ? fim : ate });
    m0 += 1;
    if (m0 > 11) {
      m0 = 0;
      ano += 1;
    }
  }
  return lista;
}

export function PainelChurnSucesso({ clientes, aoAbrir }: { clientes: ClienteSucesso[]; aoAbrir: (id: string) => void }) {
  const hoje = hojeISO();
  const [preset, setPreset] = useState<Preset>("mes");
  const [de, setDe] = useState(() => periodoDoPreset("mes", hoje)[0]);
  const [ate, setAte] = useState(() => periodoDoPreset("mes", hoje)[1]);
  const [verMeses, setVerMeses] = useState(false);

  const [ini, fim] = preset === "personalizado" ? [de, ate] : periodoDoPreset(preset, hoje);
  const periodoValido = !!ini && !!fim && ini <= fim;

  const { base, semData } = useMemo(() => {
    const base: Base[] = [];
    const semData: ClienteSucesso[] = [];
    for (const c of clientes) {
      const cancelou = c.renovacao === "nao_renovou";
      if (cancelou && !c.churn_em) {
        semData.push(c);
        continue;
      }
      base.push({
        id: c.id,
        entrada: c.vendido_em ? new Date(c.vendido_em).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) : "1900-01-01",
        churn: cancelou ? c.churn_em : null,
        valor: c.valor_venda ?? 0,
      });
    }
    return { base, semData };
  }, [clientes]);

  const r = useMemo(() => (periodoValido ? calcular(base, ini, fim) : null), [base, ini, fim, periodoValido]);
  const meses = useMemo(() => (periodoValido ? mesesDoPeriodo(ini, fim) : []), [ini, fim, periodoValido]);
  const mensal = useMemo(() => meses.map((m) => ({ ...m, ...calcular(base, m.de, m.ate) })), [meses, base]);

  const escolher = (valor: Preset) => {
    if (valor === "personalizado") {
      const [i, f] = periodoDoPreset(preset === "personalizado" ? "mes" : preset, hoje);
      setDe(i);
      setAte(f);
    }
    setPreset(valor);
  };

  const cor = r && r.taxa !== null && r.taxa > 0 ? "text-red-600" : "text-emerald-600";

  return (
    <div className="mb-3 shrink-0 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-neutral-100 px-4 py-2.5">
        <div>
          <h2 className="text-sm font-bold text-neutral-900">Taxa de churn</h2>
          <p className="text-[11px] text-neutral-500">
            {periodoValido ? `${formatarData(ini)} a ${formatarData(fim)}` : "Escolha as datas"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {PRESETS.map((p) => (
            <button
              key={p.valor}
              type="button"
              onClick={() => escolher(p.valor)}
              className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs transition ${
                preset === p.valor ? "bg-blue-600 font-semibold text-white shadow-sm" : "font-medium text-neutral-600 hover:bg-neutral-100"
              }`}
            >
              {p.nome}
            </button>
          ))}
        </div>
        {preset === "personalizado" && (
          <div className="flex items-center gap-1.5 text-xs text-neutral-600">
            <input
              type="date"
              value={de}
              onChange={(e) => setDe(e.target.value)}
              onClick={(e) => e.currentTarget.showPicker?.()}
              className="rounded-lg border border-neutral-200 px-2 py-1 text-xs text-neutral-800 outline-none focus:border-blue-400"
            />
            até
            <input
              type="date"
              value={ate}
              onChange={(e) => setAte(e.target.value)}
              onClick={(e) => e.currentTarget.showPicker?.()}
              className="rounded-lg border border-neutral-200 px-2 py-1 text-xs text-neutral-800 outline-none focus:border-blue-400"
            />
          </div>
        )}
      </div>

      {r ? (
        <div className="grid grid-cols-2 gap-px bg-neutral-100 sm:grid-cols-3 xl:grid-cols-6">
          <div className="bg-white">
            <StatCell
              label="Churn do período"
              value={<span className={`text-2xl font-extrabold ${cor}`}>{r.taxa === null ? "—" : formatarPercentual(r.taxa)}</span>}
              sub={r.taxa === null ? "sem clientes no início" : `${r.cancelaramDaBase} de ${r.inicio} clientes`}
            />
          </div>
          <div className="bg-white">
            <StatCell label="Clientes no início" value={r.inicio} sub="base de partida" />
          </div>
          <div className="bg-white">
            <StatCell label="Cancelaram" value={r.cancelaram} sub={
                r.cancelaram === 0
                  ? "nenhum no período"
                  : `${formatarMoeda(r.valorPerdido)} em vendas${r.entraramESairam > 0 ? ` · ${r.entraramESairam} ${r.entraramESairam === 1 ? "entrou e saiu" : "entraram e saíram"} no período` : ""}`
              }
            />
          </div>
          <div className="bg-white">
            <StatCell label="Clientes novos" value={r.novos} sub="entraram no período" />
          </div>
          <div className="bg-white">
            <StatCell label="Clientes no fim" value={r.fim} sub={fim > hoje ? "até hoje" : "base final"} />
          </div>
          <div className="bg-white">
            <StatCell
              label="Retenção"
              value={r.taxa === null ? "—" : formatarPercentual(100 - r.taxa)}
              sub="quem ficou da base inicial"
            />
          </div>
        </div>
      ) : (
        <p className="px-4 py-3 text-sm text-neutral-500">A data final precisa ser depois da inicial.</p>
      )}

      {mensal.length > 1 && (
        <div className="border-t border-neutral-100 px-4 py-2">
          <button type="button" onClick={() => setVerMeses((v) => !v)} className="text-xs font-semibold text-blue-600 hover:underline">
            {verMeses ? "Esconder mês a mês ▲" : "Ver mês a mês ▼"}
          </button>
          {verMeses && (
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {mensal.map((m) => (
                <div key={m.rotulo} className="rounded-lg bg-neutral-50 px-3 py-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{m.rotulo}</p>
                  <p className={`text-lg font-extrabold leading-tight ${m.taxa !== null && m.taxa > 0 ? "text-red-600" : "text-neutral-900"}`}>
                    {m.taxa === null ? "—" : formatarPercentual(m.taxa)}
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    {m.cancelaramDaBase} {m.cancelaramDaBase === 1 ? "saiu" : "saíram"} · base {m.inicio}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {semData.length > 0 && (
        <div className="border-t border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <p className="font-semibold">
            {semData.length} {semData.length === 1 ? "cliente está marcado" : "clientes estão marcados"} como &quot;Não renovou&quot; sem a data do cancelamento
            — {semData.length === 1 ? "ele ainda não entra" : "eles ainda não entram"} na conta. Abra e informe a data:
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {semData.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => aoAbrir(c.id)}
                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
              >
                {c.nome}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
