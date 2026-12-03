// Painel "Ligações" da Visão geral (Samuel, 18/11/26): ligações realizadas,
// atendidas e taxa de atendimento do período, mais a tabela por SDR com a meta
// de ligações por dia útil (50, a mesma da tela "Minha rotina").

"use client";

import { useState } from "react";
import { Sdr, sdrs } from "@/lib/terminologia";
import { FiltroEquipeBusca, filtrarLinhas, type EquipeFiltro } from "@/components/filtro-equipe-busca";

export const META_LIGACOES_POR_DIA = 50;

type LinhaSdr = { usuarioId?: string; nome: string; realizadas: number; atendidas: number };

function numero(n: number, casas = 0) {
  return n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

// Variação contra o período anterior: "—" quando não tem como comparar.
function Variacao({ atual, anterior }: { atual: number; anterior: number | null | undefined }) {
  if (!anterior || anterior <= 0) {
    return (
      <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold text-neutral-400">—</span>
    );
  }
  const pct = ((atual - anterior) / anterior) * 100;
  const subiu = pct >= 0;
  return (
    <span
      className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${
        subiu ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
      }`}
      title="Comparado ao período anterior"
    >
      {subiu ? "▲" : "▼"} {numero(Math.abs(pct))}%
    </span>
  );
}

// Variação da TAXA contra o período anterior, em pontos percentuais (ex.: 18,7% → 14,6%
// = ▼ 4,1 pts, em vermelho). Samuel, 18/11/26: queda tem que aparecer em vermelho.
function VariacaoPontos({ atual, anterior }: { atual: number | null; anterior: number | null }) {
  if (atual === null || anterior === null) {
    return (
      <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold text-neutral-400">—</span>
    );
  }
  const dif = atual - anterior;
  if (Math.abs(dif) < 0.05) {
    return (
      <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold text-neutral-500">= igual</span>
    );
  }
  const subiu = dif > 0;
  return (
    <span
      className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${
        subiu ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
      }`}
      title="Comparado ao período anterior (em pontos percentuais)"
    >
      {subiu ? "▲" : "▼"} {numero(Math.abs(dif), 1)} pts
    </span>
  );
}

export function PainelLigacoes({
  titulo,
  realizadas,
  atendidas,
  realizadasAnterior,
  atendidasAnterior,
  diasUteis,
  leadsDiferentes,
  sdrs: linhasSdr,
  publicoOrg = "mentoria",
  metaPorDia = META_LIGACOES_POR_DIA,
  comFiltro = false,
  equipes = [],
}: {
  titulo: string;
  realizadas: number;
  atendidas: number;
  realizadasAnterior: number | null | undefined;
  atendidasAnterior: number | null | undefined;
  diasUteis: number;
  leadsDiferentes: number;
  sdrs: LinhaSdr[];
  publicoOrg?: string;
  // Ligações por dia útil esperadas (rotina da empresa). null = sem meta (ex.: Banker).
  metaPorDia?: number | null;
  // Busca por nome e filtro por equipe na tabela (CRM imobiliário).
  comFiltro?: boolean;
  equipes?: EquipeFiltro[];
}) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const comMeta = metaPorDia !== null;
  const filtradas = comFiltro ? filtrarLinhas(linhasSdr, (l) => l.usuarioId, (l) => l.nome, filtro, busca, equipes) : linhasSdr;
  const maximo = Math.max(1, ...filtradas.map((s) => s.realizadas));
  const lista = [...filtradas].sort((a, b) => b.realizadas - a.realizadas);
  // Com equipe/nome escolhido, os três cartões de cima mostram o total SÓ de quem sobrou
  // no filtro (Samuel, 04/12/26). Sem filtro, continuam sendo o total da empresa.
  const filtrando = comFiltro && (filtro !== "todas" || busca.trim() !== "");
  const realizadasCartao = filtrando ? lista.reduce((acc, l) => acc + l.realizadas, 0) : realizadas;
  const atendidasCartao = filtrando ? lista.reduce((acc, l) => acc + l.atendidas, 0) : atendidas;
  const naoAtendidas = Math.max(0, realizadasCartao - atendidasCartao);
  const taxa = realizadasCartao > 0 ? (atendidasCartao / realizadasCartao) * 100 : null;
  const taxaAnterior =
    !filtrando && realizadasAnterior && realizadasAnterior > 0 ? ((atendidasAnterior ?? 0) / realizadasAnterior) * 100 : null;
  const porDia = diasUteis > 0 ? realizadasCartao / diasUteis : realizadasCartao;
  const nomeFiltro = [
    filtro === "sem-equipe" ? "Sem equipe" : filtro !== "todas" ? equipes.find((e) => e.id === filtro)?.nome : null,
    busca.trim() ? `“${busca.trim()}”` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-neutral-900">{titulo}</h2>
          <p className="mt-0.5 text-sm text-neutral-500">
            {filtrando ? `Filtrando: ${nomeFiltro}` : `Registradas pelos ${sdrs(publicoOrg)}`}
          </p>
        </div>
        {comFiltro && (
          <FiltroEquipeBusca
            busca={busca}
            onBusca={setBusca}
            filtro={filtro}
            onFiltro={setFiltro}
            equipes={equipes}
            placeholder={`Buscar ${Sdr(publicoOrg).toLowerCase()} pelo nome...`}
          />
        )}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Ligações realizadas</p>
          <p className="mt-1 flex items-center gap-2 text-3xl font-black tabular-nums text-neutral-900">
            {numero(realizadasCartao)}
            {!filtrando && <Variacao atual={realizadas} anterior={realizadasAnterior} />}
          </p>
          <p className="mt-1 text-sm text-neutral-500">
            {numero(porDia, 1)} por dia útil
            {!filtrando && (
              <>
                {" "}· {numero(leadsDiferentes)} lead{leadsDiferentes === 1 ? "" : "s"} diferente
                {leadsDiferentes === 1 ? "" : "s"}
              </>
            )}
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Ligações atendidas</p>
          <p className="mt-1 flex items-center gap-2 text-3xl font-black tabular-nums text-green-600">
            {numero(atendidasCartao)}
            {!filtrando && <Variacao atual={atendidas} anterior={atendidasAnterior} />}
          </p>
          <p className="mt-1 text-sm text-neutral-500">{numero(naoAtendidas)} não atendidas</p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Taxa de atendimento</p>
          <p
            className={`mt-1 flex items-center gap-2 text-3xl font-black tabular-nums ${
              taxa !== null && taxaAnterior !== null && taxa < taxaAnterior ? "text-red-600" : "text-neutral-900"
            }`}
          >
            {taxa === null ? "—" : `${numero(taxa, 1)}%`}
            {!filtrando && <VariacaoPontos atual={taxa} anterior={taxaAnterior} />}
          </p>
          <p className="mt-1 text-sm text-neutral-500">
            {filtrando
              ? `${numero(lista.length)} ${lista.length === 1 ? "corretor" : "corretores"} no filtro`
              : taxaAnterior === null
                ? "sem registro no período anterior"
                : `período anterior: ${numero(taxaAnterior, 1)}%`}
          </p>
        </div>
      </div>

      <div className="mt-5 max-h-[446px] overflow-y-auto overflow-x-auto rolagem-visivel">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead>
            <tr className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
              <th className="sticky top-0 z-10 bg-white px-1 py-2 font-semibold">{Sdr(publicoOrg)}</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 font-semibold">Realizadas</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 font-semibold">Atendidas</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 font-semibold">Atendimento</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 font-semibold">Por dia útil</th>
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-1 py-6 text-center text-sm text-neutral-400">
                  {busca.trim() || filtro !== "todas" ? "Ninguém com esse filtro" : "Nenhuma ligação registrada nesse período"}
                </td>
              </tr>
            ) : (
              lista.map((s) => {
                const larguraTotal = (s.realizadas / maximo) * 100;
                const larguraAtendidas = s.realizadas > 0 ? (s.atendidas / s.realizadas) * 100 : 0;
                const dia = diasUteis > 0 ? s.realizadas / diasUteis : s.realizadas;
                const bateu = metaPorDia !== null && dia >= metaPorDia;
                return (
                  <tr key={s.nome} className="border-t border-neutral-100">
                    <td className="w-[38%] px-1 py-3">
                      <p className="font-semibold text-neutral-900">{s.nome}</p>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-neutral-200">
                        <div className="flex h-full rounded-full bg-purple-300" style={{ width: `${Math.max(larguraTotal, s.realizadas > 0 ? 2 : 0)}%` }}>
                          <div className="h-full rounded-full bg-green-500" style={{ width: `${larguraAtendidas}%` }} />
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-bold tabular-nums text-neutral-900">{numero(s.realizadas)}</td>
                    <td className="px-3 py-3 font-bold tabular-nums text-green-600">{numero(s.atendidas)}</td>
                    <td className="px-3 py-3 tabular-nums text-neutral-700">
                      {s.realizadas > 0 ? `${numero((s.atendidas / s.realizadas) * 100, 1)}%` : "0%"}
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      <span className={`font-bold ${!comMeta ? "text-neutral-900" : bateu ? "text-green-600" : "text-amber-600"}`}>
                        {numero(dia, 1)}
                      </span>
                      {comMeta && <span className="text-neutral-400"> / {metaPorDia}</span>}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
