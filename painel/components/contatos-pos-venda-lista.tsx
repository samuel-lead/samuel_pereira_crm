"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { resolverContatoPosVenda } from "@/lib/leads/actions";

export type ContatoPosVenda = { id: string; dia: string; motivo: string };

function formatarDia(dia: string) {
  const [a, m, d] = dia.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

// Lista dos contatos de pós-venda agendados de UM cliente (imobiliário). Cada linha mostra
// o dia e o motivo; quem pode editar vê "Feito" e "Cancelar". Nada é apagado — só marcado.
export function ContatosPosVendaLista({
  contatos,
  hoje,
  podeEditar,
}: {
  contatos: ContatoPosVenda[];
  hoje: string;
  podeEditar: boolean;
}) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  function resolver(id: string, acao: "feito" | "cancelado") {
    setErro(null);
    setOcupado(id);
    iniciar(async () => {
      const r = await resolverContatoPosVenda(id, acao);
      setOcupado(null);
      if (r.erro) {
        setErro(r.erro);
        return;
      }
      router.refresh();
    });
  }

  if (contatos.length === 0) return <span className="text-neutral-400">Sem novo contato</span>;

  return (
    <ul className="space-y-1.5">
      {contatos.map((c) => {
        const atrasado = c.dia < hoje;
        const ehHoje = c.dia === hoje;
        return (
          <li
            key={c.id}
            className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 ${
              atrasado ? "border-red-200 bg-red-50" : ehHoje ? "border-amber-200 bg-amber-50" : "border-neutral-200 bg-neutral-50"
            } ${ocupado === c.id && pendente ? "opacity-50" : ""}`}
          >
            <div className="min-w-0 flex-1">
              <p
                className={`text-xs font-semibold tabular-nums ${
                  atrasado ? "text-red-600" : ehHoje ? "text-amber-600" : "text-neutral-700"
                }`}
              >
                {formatarDia(c.dia)}
                {atrasado ? " · atrasado" : ehHoje ? " · hoje" : ""}
              </p>
              <p className="whitespace-pre-wrap break-words text-xs leading-snug text-neutral-600">{c.motivo}</p>
            </div>
            {podeEditar && (
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  disabled={pendente}
                  onClick={() => resolver(c.id, "feito")}
                  title="Marcar como feito"
                  className="rounded-md bg-green-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-green-700 disabled:opacity-60"
                >
                  Feito
                </button>
                <button
                  type="button"
                  disabled={pendente}
                  onClick={() => resolver(c.id, "cancelado")}
                  title="Cancelar este contato"
                  className="rounded-md px-1.5 py-1 text-[11px] font-medium text-neutral-400 hover:text-red-600 disabled:opacity-60"
                >
                  ✕
                </button>
              </div>
            )}
          </li>
        );
      })}
      {erro && <li className="text-xs text-red-600">{erro}</li>}
    </ul>
  );
}
