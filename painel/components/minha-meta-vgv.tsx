"use client";

import { useActionState, useEffect, useState } from "react";
import { definirMinhaMetaVgv, type EstadoMeta } from "@/lib/metas/actions";

const estadoInicial: EstadoMeta = { erro: null };

function formatarMoeda(valor: number) {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

function nomeDoMesAtual() {
  const nome = new Date().toLocaleDateString("pt-BR", { month: "long" });
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

// Meta PESSOAL de VGV do corretor no mês (Samuel, 11/12/26): cada corretor
// coloca a sua, separada da meta da empresa. Só aparece pra quem está logado
// (cada um vê a própria).
export function MinhaMetaVgv({ meta, vgvAtual }: { meta: number | null; vgvAtual: number }) {
  const [estado, acaoFormulario] = useActionState(definirMinhaMetaVgv, estadoInicial);
  const [editando, setEditando] = useState(false);

  useEffect(() => {
    if (estado !== estadoInicial && !estado.erro) {
      setEditando(false);
    }
  }, [estado]);

  const formulario = (
    <form action={acaoFormulario} className="flex flex-wrap items-center gap-2">
      <input
        type="text"
        inputMode="decimal"
        name="meta_vgv"
        required
        autoFocus
        placeholder="Ex: 500000 ou 500.000,00"
        defaultValue={meta ?? ""}
        className="w-64 rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
      />
      <button
        type="submit"
        className="shrink-0 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
      >
        Salvar meta
      </button>
      {meta !== null && (
        <button
          type="button"
          onClick={() => setEditando(false)}
          className="shrink-0 text-sm text-neutral-500 hover:text-neutral-700"
        >
          Cancelar
        </button>
      )}
      {estado.erro && <p className="w-full text-xs text-red-600">{estado.erro}</p>}
    </form>
  );

  if (meta === null || editando) {
    return (
      <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-neutral-800">
          <span className="h-4 w-1 shrink-0 rounded-full bg-blue-600" />
          Minha meta de VGV de {nomeDoMesAtual()}
        </h2>
        <p className="mb-3 text-sm text-neutral-500">
          {meta === null
            ? "Defina quanto você quer vender de VGV neste mês. Só você vê esta meta."
            : "Altere o valor da sua meta pessoal deste mês."}
        </p>
        {formulario}
      </div>
    );
  }

  const falta = Math.max(0, meta - vgvAtual);
  const bateu = falta === 0;
  const pct = meta > 0 ? Math.min(100, Math.round((vgvAtual / meta) * 100)) : 0;

  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold tracking-tight text-neutral-900">
          <span className="h-4 w-1 shrink-0 rounded-full bg-blue-600" />
          Minha meta de VGV de {nomeDoMesAtual()}: {formatarMoeda(meta)}
        </h2>
        <button
          type="button"
          onClick={() => setEditando(true)}
          className="text-xs font-medium text-blue-600 hover:text-blue-700"
        >
          Editar
        </button>
      </div>

      <div className="relative mt-5 h-3 w-full">
        <div className="h-full w-full overflow-hidden rounded-full bg-neutral-100">
          <div
            className={`h-full rounded-full transition-all ${
              bateu
                ? "bg-gradient-to-r from-green-500 to-green-400"
                : "bg-gradient-to-r from-blue-600 to-blue-400"
            }`}
            style={{ width: `${Math.max(pct, 3)}%` }}
          />
        </div>
        <span
          className="absolute -top-5 -translate-x-1/2 text-[11px] font-bold text-neutral-500"
          style={{ left: `${Math.min(Math.max(pct, 4), 96)}%` }}
        >
          {pct}%
        </span>
      </div>
      <div className="mt-1.5 flex justify-between text-xs font-medium text-neutral-400">
        <span>Vendido: {formatarMoeda(vgvAtual)}</span>
        <span>{formatarMoeda(meta)}</span>
      </div>
      <p className="mt-3 text-xs text-neutral-500">
        {bateu ? "Meta batida! 🎉" : `Falta ${formatarMoeda(falta)} pra bater a sua meta.`}
      </p>
    </div>
  );
}
