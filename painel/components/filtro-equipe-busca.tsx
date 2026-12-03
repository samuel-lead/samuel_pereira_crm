"use client";

import { MenuSelect } from "@/components/menu-select";

// Filtro usado nas tabelas por corretor da Visão geral (Samuel, 04/12/26):
// busca pelo nome + seletor de equipe. Sem equipes cadastradas (ou pra quem não
// enxerga todas), só a busca aparece.
export type EquipeFiltro = { id: string; nome: string; usuarioIds: string[] };

export function normalizarTexto(t: string) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Aplica equipe ("todas" | "sem-equipe" | id da equipe) e busca pelo nome.
export function filtrarLinhas<T>(
  linhas: T[],
  pegarId: (l: T) => string | undefined,
  pegarNome: (l: T) => string,
  filtro: string,
  busca: string,
  equipes: EquipeFiltro[]
): T[] {
  const idsComEquipe = new Set(equipes.flatMap((e) => e.usuarioIds));
  const daEquipe =
    filtro === "todas"
      ? linhas
      : filtro === "sem-equipe"
        ? linhas.filter((l) => !idsComEquipe.has(pegarId(l) ?? ""))
        : linhas.filter((l) => equipes.find((e) => e.id === filtro)?.usuarioIds.includes(pegarId(l) ?? ""));
  const termo = normalizarTexto(busca.trim());
  return termo ? daEquipe.filter((l) => normalizarTexto(pegarNome(l)).includes(termo)) : daEquipe;
}

export function FiltroEquipeBusca({
  busca,
  onBusca,
  filtro,
  onFiltro,
  equipes,
  placeholder,
}: {
  busca: string;
  onBusca: (v: string) => void;
  filtro: string;
  onFiltro: (v: string) => void;
  equipes: EquipeFiltro[];
  placeholder: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        type="search"
        value={busca}
        onChange={(e) => onBusca(e.target.value)}
        placeholder={placeholder}
        className="w-60 rounded-lg border border-neutral-300 px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 dark:!border-neutral-500 dark:!bg-[#0b1220] dark:!text-white dark:placeholder:!text-neutral-300"
      />
      {equipes.length > 0 && (
        <div className="w-60">
          <MenuSelect
            value={filtro}
            onChange={onFiltro}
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
  );
}
