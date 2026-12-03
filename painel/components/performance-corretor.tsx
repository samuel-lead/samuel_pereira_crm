"use client";

import { useState } from "react";
import type { MetricasUsuario } from "@/lib/metricas";
import { MenuSelect } from "@/components/menu-select";
import { CopiarRelatorioButton } from "@/components/copiar-relatorio-button";
import { Calls, Sdr, Faturamento } from "@/lib/terminologia";

function formatarMoeda(valor: number) {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

function formatarPercentual(valor: number | null) {
  if (valor === null) return "—";
  return `${Math.round(valor * 100)}%`;
}

// Tabela de performance do CORRETOR (CRM imobiliário) — igual a que já existia
// na Performance por SDR antes do ranking, só que sem posição/ranking e sem
// Closer: imobiliário não separa SDR de Closer, é um papel só (Corretor).
// Samuel pediu de volta com todas as métricas que a gente já tinha.
export function PerformanceCorretor({
  titulo,
  dados,
  periodo,
  publicoOrg = "mentoria",
  equipes = [],
}: {
  titulo?: string;
  dados: MetricasUsuario[];
  periodo: string;
  publicoOrg?: string;
  // Samuel (04/12/26): filtro por equipe. Só vem preenchido pra quem enxerga
  // todas as equipes (administrador); sem equipes, o filtro nem aparece.
  equipes?: { id: string; nome: string; usuarioIds: string[] }[];
}) {
  const tituloResolvido = titulo ?? `Performance por ${Sdr(publicoOrg)}`;
  const [filtro, setFiltro] = useState("todas");
  const [busca, setBusca] = useState("");
  const idsComEquipe = new Set(equipes.flatMap((e) => e.usuarioIds));
  const daEquipe =
    filtro === "todas"
      ? dados
      : filtro === "sem-equipe"
        ? dados.filter((l) => !idsComEquipe.has(l.usuarioId))
        : dados.filter((l) => equipes.find((e) => e.id === filtro)?.usuarioIds.includes(l.usuarioId));
  // Filtro por nome (ignora maiúscula/minúscula e acento).
  const normalizar = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const termo = normalizar(busca.trim());
  const linhas = termo ? daEquipe.filter((l) => normalizar(l.nome).includes(termo)) : daEquipe;
  const nomeFiltro =
    filtro === "sem-equipe" ? "Sem equipe" : (equipes.find((e) => e.id === filtro)?.nome ?? "");
  const soma = (campo: (l: MetricasUsuario) => number) => linhas.reduce((acc, l) => acc + campo(l), 0);
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="mb-1 text-sm font-semibold text-neutral-800">{tituloResolvido}</h2>
          <p className="text-xs text-neutral-500">{periodo}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={`Buscar ${Sdr(publicoOrg).toLowerCase()} pelo nome...`}
            className="w-60 rounded-lg border border-neutral-300 px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 dark:!border-neutral-500 dark:!bg-[#0b1220] dark:!text-white dark:placeholder:!text-neutral-300"
          />
        {equipes.length > 0 && (
          <div className="w-60">
            <MenuSelect
              value={filtro}
              onChange={setFiltro}
              titulo="Equipe"
              options={[
                { value: "todas", label: "Todas as equipes" },
                ...equipes.map((e) => ({ value: e.id, label: e.nome })),
                { value: "sem-equipe", label: "Sem equipe" },
              ]}
            />
          </div>
        )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] table-fixed text-left text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-xs uppercase tracking-wide text-neutral-500">
              <th className="w-28 px-3 py-2 text-left font-medium">{Sdr(publicoOrg)}</th>
              <th className="w-28 px-3 py-2 text-center font-medium">Leads Novos</th>
              <th className="w-28 px-3 py-2 text-center font-medium">Ligações</th>
              <th className="w-28 px-3 py-2 text-center font-medium">{Calls(publicoOrg)} marcadas</th>
              <th className="w-28 px-3 py-2 text-center font-medium">{Calls(publicoOrg)} realizadas</th>
              <th className="w-28 px-3 py-2 text-center font-medium">No-show</th>
              <th className="w-28 px-3 py-2 text-center font-medium">Vendas</th>
              <th className="w-28 px-3 py-2 text-center font-medium">Taxa de venda</th>
              <th className="w-28 px-3 py-2 text-center font-medium">{Faturamento(publicoOrg)}</th>
              <th className="w-24 px-3 py-2 text-center font-medium">Relatório</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((linha) => (
              <tr
                key={linha.usuarioId}
                className="border-b border-neutral-100 last:border-0"
              >
                <td className="truncate px-3 py-2 text-left font-medium text-neutral-900" title={linha.nome}>
                  {linha.nome}
                </td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-600">{linha.leadsTrabalhados}</td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-600">{linha.ligacoes}</td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-600">{linha.reunioesMarcadas}</td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-600">{linha.reunioesRealizadas}</td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-600">
                  {formatarPercentual(
                    linha.reunioesDevidas > 0 ? linha.noShow / linha.reunioesDevidas : null
                  )}
                </td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-600">{linha.vendas}</td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-600">
                  {formatarPercentual(linha.taxaVenda)}
                </td>
                <td className="px-3 py-2 text-center tabular-nums font-medium text-green-700">
                  {formatarMoeda(linha.faturamento)}
                </td>
                <td className="px-3 py-2 text-center">
                  {linha.podeCopiarRelatorio && (
                    <CopiarRelatorioButton
                      periodoLabel={periodo}
                      callsMarcadas={linha.reunioesMarcadas}
                      callsReagendadas={linha.reunioesReagendadas}
                      ligacoesFeitas={linha.ligacoes}
                      ligacoesAtendidas={linha.ligacoesAtendidas}
                      publicoOrg={publicoOrg}
                    />
                  )}
                </td>
              </tr>
            ))}
            {filtro !== "todas" && linhas.length > 0 && (
              <tr className="border-t-2 border-neutral-300 bg-neutral-50 font-semibold">
                <td className="truncate px-3 py-2 text-left text-neutral-900" title={`Total — ${nomeFiltro}`}>
                  Total
                </td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-900">{soma((l) => l.leadsTrabalhados)}</td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-900">{soma((l) => l.ligacoes)}</td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-900">{soma((l) => l.reunioesMarcadas)}</td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-900">{soma((l) => l.reunioesRealizadas)}</td>
                <td className="px-3 py-2 text-center text-neutral-400">—</td>
                <td className="px-3 py-2 text-center tabular-nums text-neutral-900">{soma((l) => l.vendas)}</td>
                <td className="px-3 py-2 text-center text-neutral-400">—</td>
                <td className="px-3 py-2 text-center tabular-nums text-green-700">{formatarMoeda(soma((l) => l.faturamento))}</td>
                <td />
              </tr>
            )}
            {linhas.length === 0 && (
              <tr>
                <td colSpan={10} className="px-3 py-6 text-center text-sm text-neutral-500">
                  {termo ? "Ninguém com esse nome." : `Nenhum ${Sdr(publicoOrg).toLowerCase()} nesta equipe.`}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
