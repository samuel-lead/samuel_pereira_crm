"use client";

import { useState, useTransition } from "react";
import { alternarAtividadeRotina } from "@/lib/rotina/actions";
import type { AtividadeRotina } from "@/lib/rotina/atividades";
import { IconeCheck } from "@/components/icons";

const CORES: Record<string, string> = {
  blue: "bg-blue-50 text-blue-600",
  violet: "bg-violet-50 text-violet-600",
  amber: "bg-amber-50 text-amber-600",
  teal: "bg-teal-50 text-teal-600",
  pink: "bg-pink-50 text-pink-600",
  indigo: "bg-indigo-50 text-indigo-600",
  emerald: "bg-emerald-50 text-emerald-600",
};

function dataDeHojeFormatada() {
  return new Date().toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "long",
  });
}

// Rotina pessoal do dono (só o Samuel vê). Mesmo visual da rotina do SDR:
// cada atividade é um cartão que se marca como feita.
export function RotinaDono({
  concluidasIniciais,
  atividades,
}: {
  concluidasIniciais: string[];
  atividades: readonly AtividadeRotina[];
}) {
  const [concluidas, setConcluidas] = useState(new Set(concluidasIniciais));
  const [, iniciarTransicao] = useTransition();

  function alternar(id: string) {
    const novaConcluida = !concluidas.has(id);
    setConcluidas((atual) => {
      const novo = new Set(atual);
      if (novaConcluida) novo.add(id);
      else novo.delete(id);
      return novo;
    });
    iniciarTransicao(() => {
      alternarAtividadeRotina(id, novaConcluida);
    });
  }

  const total = atividades.length;
  const feitas = concluidas.size;
  const percentual = total === 0 ? 0 : Math.round((feitas / total) * 100);

  return (
    <div className="flex flex-wrap items-start gap-6 px-6 py-8">
      <div className="max-w-xs space-y-1">
        <h1 className="text-xl font-bold text-neutral-900">Minha rotina de dono</h1>
        <p className="text-sm capitalize text-neutral-500">{dataDeHojeFormatada()}</p>
        <p className="pt-2 text-2xl font-bold text-neutral-900">
          {feitas} <span className="text-base font-normal text-neutral-400">de {total}</span>
        </p>
        <p className="text-xs text-neutral-400">concluídas</p>
        <p className="pt-3 text-sm text-neutral-500">Só você vê esta aba.</p>
      </div>

      <div className="ml-auto w-full max-w-2xl flex-1 space-y-4">
        <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100">
          <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${percentual}%` }} />
        </div>

        <div className="space-y-3">
          {atividades.map((atividade) => {
            const feita = concluidas.has(atividade.id);
            return (
              <button
                key={atividade.id}
                type="button"
                onClick={() => alternar(atividade.id)}
                className={`flex w-full items-start gap-4 rounded-xl border p-4 text-left transition ${
                  feita
                    ? "border-neutral-200 bg-neutral-50"
                    : "border-neutral-200 bg-white hover:border-blue-300 hover:shadow-sm"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                    feita ? "border-blue-600 bg-blue-600" : "border-neutral-300"
                  }`}
                >
                  {feita && <IconeCheck className="h-3.5 w-3.5 text-white" />}
                </span>

                <div className={`min-w-0 flex-1 ${feita ? "opacity-50" : ""}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-base font-semibold text-neutral-900 ${feita ? "line-through" : ""}`}
                    >
                      {atividade.titulo}
                    </span>
                    {atividade.hora && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          feita ? "bg-neutral-100 text-neutral-400" : CORES[atividade.cor]
                        }`}
                      >
                        {atividade.hora}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-neutral-500">{atividade.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
