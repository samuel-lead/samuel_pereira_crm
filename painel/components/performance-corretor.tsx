"use client";

import { useState } from "react";
import type { MetricasUsuario } from "@/lib/metricas";
import { FiltroEquipeBusca, filtrarLinhas } from "@/components/filtro-equipe-busca";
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
  // Samuel (08/12/26): a lista sempre vem do maior resultado pro menor — mais vendas
  // primeiro; empate decide pelo valor vendido (VGV), depois visitas realizadas,
  // visitas marcadas, leads novos, ligações e, por último, o nome.
  const linhas = [...filtrarLinhas(dados, (l) => l.usuarioId, (l) => l.nome, filtro, busca, equipes)].sort(
    (a, b) =>
      b.vendas - a.vendas ||
      b.faturamento - a.faturamento ||
      b.reunioesRealizadas - a.reunioesRealizadas ||
      b.reunioesMarcadas - a.reunioesMarcadas ||
      b.leadsTrabalhados - a.leadsTrabalhados ||
      b.ligacoes - a.ligacoes ||
      a.nome.localeCompare(b.nome, "pt-BR")
  );
  const termo = busca.trim();
  const soma = (campo: (l: MetricasUsuario) => number) => linhas.reduce((acc, l) => acc + campo(l), 0);
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="mb-1 text-sm font-semibold text-neutral-800">{tituloResolvido}</h2>
          <p className="text-xs text-neutral-500">{periodo}</p>
        </div>
        <FiltroEquipeBusca
          busca={busca}
          onBusca={setBusca}
          filtro={filtro}
          onFiltro={setFiltro}
          equipes={equipes}
          placeholder={`Buscar ${Sdr(publicoOrg).toLowerCase()} pelo nome...`}
        />
      </div>

      {/* Mostra 7 corretores por vez; o resto aparece rolando a lista (Samuel, 04/12/26). */}
      <div className="max-h-[380px] overflow-y-auto overflow-x-hidden rolagem-visivel">
        <table className="w-full table-auto text-left text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-xs uppercase tracking-wide text-neutral-500">
              <th className="sticky top-0 z-10 w-[22%] bg-white px-3 py-2 text-left font-medium">{Sdr(publicoOrg)}</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 text-center font-medium">Leads Novos</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 text-center font-medium">Ligações</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 text-center font-medium">{Calls(publicoOrg)} marcadas</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 text-center font-medium">{Calls(publicoOrg)} realizadas</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 text-center font-medium">No-show</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 text-center font-medium">Vendas</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 text-center font-medium">Taxa de venda</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 text-center font-medium">{Faturamento(publicoOrg)}</th>
              <th className="sticky top-0 z-10 bg-white px-3 py-2 text-center font-medium">Relatório</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((linha) => (
              <tr
                key={linha.usuarioId}
                className="border-b border-neutral-100 last:border-0"
              >
                <td className="break-words px-3 py-2 text-left font-medium text-neutral-900">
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
                <td className="sticky bottom-0 bg-neutral-50 px-3 py-2 text-left text-neutral-900">
                  Total
                </td>
                <td className="sticky bottom-0 bg-neutral-50 px-3 py-2 text-center tabular-nums text-neutral-900">{soma((l) => l.leadsTrabalhados)}</td>
                <td className="sticky bottom-0 bg-neutral-50 px-3 py-2 text-center tabular-nums text-neutral-900">{soma((l) => l.ligacoes)}</td>
                <td className="sticky bottom-0 bg-neutral-50 px-3 py-2 text-center tabular-nums text-neutral-900">{soma((l) => l.reunioesMarcadas)}</td>
                <td className="sticky bottom-0 bg-neutral-50 px-3 py-2 text-center tabular-nums text-neutral-900">{soma((l) => l.reunioesRealizadas)}</td>
                <td className="sticky bottom-0 bg-neutral-50 px-3 py-2 text-center text-neutral-400">—</td>
                <td className="sticky bottom-0 bg-neutral-50 px-3 py-2 text-center tabular-nums text-neutral-900">{soma((l) => l.vendas)}</td>
                <td className="sticky bottom-0 bg-neutral-50 px-3 py-2 text-center text-neutral-400">—</td>
                <td className="sticky bottom-0 bg-neutral-50 px-3 py-2 text-center tabular-nums text-green-700">{formatarMoeda(soma((l) => l.faturamento))}</td>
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
