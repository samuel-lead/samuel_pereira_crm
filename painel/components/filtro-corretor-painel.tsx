"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useTransition } from "react";
import { MenuSelect } from "@/components/menu-select";

// Filtros da Visão geral por equipe, gerente e corretor (Samuel, 08/12/26) — CRM
// imobiliário. A escolha fica na própria URL (?equipe= &gerente= &corretor=), junto
// com o filtro de período. Os três se combinam (só entra quem atende a todos).
export function FiltroCorretorPainel({
  equipes,
  gerentes,
  corretores,
  equipeAtual,
  gerenteAtual,
  corretorAtual,
  totalCorretores,
  totalSelecionados,
  filtrando,
}: {
  equipes: { id: string; nome: string }[];
  gerentes: { id: string; nome: string }[];
  corretores: { id: string; nome: string }[];
  equipeAtual: string;
  gerenteAtual: string;
  corretorAtual: string;
  totalCorretores: number;
  totalSelecionados: number;
  filtrando: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [atualizando, iniciarTransicao] = useTransition();

  function escolher(chave: string, valor: string) {
    const novo = new URLSearchParams(params.toString());
    if (valor) novo.set(chave, valor);
    else novo.delete(chave);
    const texto = novo.toString();
    iniciarTransicao(() => router.push(texto ? `${pathname}?${texto}` : pathname));
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {equipes.length > 0 && (
        <div className="min-w-[44%] flex-1 sm:w-36 sm:min-w-0 sm:flex-none">
          <MenuSelect
            compacto
            titulo="Equipe"
            disabled={atualizando}
            value={equipeAtual}
            onChange={(v) => escolher("equipe", v)}
            options={[{ value: "", label: "Todas as equipes" }, ...equipes.map((e) => ({ value: e.id, label: e.nome }))]}
          />
        </div>
      )}
      {gerentes.length > 0 && (
        <div className="min-w-[44%] flex-1 sm:w-40 sm:min-w-0 sm:flex-none">
          <MenuSelect
            compacto
            titulo="Gerente"
            disabled={atualizando}
            value={gerenteAtual}
            onChange={(v) => escolher("gerente", v)}
            options={[{ value: "", label: "Todos os gerentes" }, ...gerentes.map((g) => ({ value: g.id, label: g.nome }))]}
          />
        </div>
      )}
      <div className="min-w-[44%] flex-1 sm:w-40 sm:min-w-0 sm:flex-none">
        <MenuSelect
            compacto
          titulo="Corretor"
          disabled={atualizando}
          value={corretorAtual}
          onChange={(v) => escolher("corretor", v)}
          options={[{ value: "", label: "Todos os corretores" }, ...corretores.map((c) => ({ value: c.id, label: c.nome }))]}
        />
      </div>
      <span className="text-xs font-normal text-neutral-400">
        {filtrando ? (
          <>
            <strong className="font-semibold text-neutral-600 dark:text-neutral-300">{totalSelecionados}</strong> de {totalCorretores} corretores
          </>
        ) : (
          <>
            <strong className="font-semibold text-neutral-600 dark:text-neutral-300">{totalCorretores}</strong> corretores
          </>
        )}
        {equipes.length > 0 && <> · {equipes.length} {equipes.length === 1 ? "equipe" : "equipes"}</>}
        {gerentes.length > 0 && <> · {gerentes.length} {gerentes.length === 1 ? "gerente" : "gerentes"}</>}
      </span>
      {atualizando && <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" />}
    </div>
  );
}
