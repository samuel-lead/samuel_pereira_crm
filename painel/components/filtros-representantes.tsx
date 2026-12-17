"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MenuSelect } from "@/components/menu-select";

// Filtros do painel de representantes: por representante e busca por nome/WhatsApp.
// O período é o FiltroPeriodo (o mesmo do resto do sistema). Aqui só mexemos nos parâmetros
// "rep" e "busca", mantendo todo o resto do endereço como está.
export function FiltrosRepresentantes({
  representantes,
  repAtual,
  buscaAtual,
}: {
  representantes: { id: string; nome: string }[];
  repAtual: string;
  buscaAtual: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [busca, setBusca] = useState(buscaAtual);
  const [carregando, iniciar] = useTransition();

  function ir(mudar: (p: URLSearchParams) => void) {
    const p = new URLSearchParams(params.toString());
    mudar(p);
    p.delete("limite");
    iniciar(() => {
      router.push(`/representantes?${p.toString()}`, { scroll: false });
    });
  }

  return (
    <div className="flex flex-wrap items-stretch gap-2" aria-busy={carregando}>
      <div className="inline-flex min-w-[220px] items-center rounded-xl border border-neutral-200 bg-white px-3 py-1 shadow-sm">
        <MenuSelect
          variante="sem-borda"
          value={repAtual}
          onChange={(valor) =>
            ir((p) => {
              if (valor) p.set("rep", valor);
              else p.delete("rep");
            })
          }
          options={[{ value: "", label: "Todos os representantes" }, ...representantes.map((r) => ({ value: r.id, label: r.nome }))]}
        />
      </div>
      <form
        className="flex items-stretch overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          ir((p) => {
            if (busca.trim()) p.set("busca", busca.trim());
            else p.delete("busca");
          });
        }}
      >
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar lead por nome ou WhatsApp"
          className="w-64 max-w-full border-0 bg-transparent px-3 py-2 text-sm outline-none focus:ring-0"
        />
        <button type="submit" className="border-l border-neutral-200 px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
          Buscar
        </button>
        {buscaAtual && (
          <button
            type="button"
            onClick={() => {
              setBusca("");
              ir((p) => p.delete("busca"));
            }}
            className="border-l border-neutral-200 px-3 text-sm text-neutral-500 hover:bg-neutral-50"
          >
            Limpar
          </button>
        )}
      </form>
      {carregando && <span className="self-center text-sm text-neutral-500">Atualizando…</span>}
    </div>
  );
}
