"use client";

import { useState, useTransition } from "react";
import { enviarNotaJornada } from "@/lib/sucesso-cliente/jornada-publica-actions";

// Caixa de nota (0 a 10) no fim da página da jornada, pro cliente dizer como está sendo.
export function JornadaNota({ token, jaEnviouEm }: { token: string; jaEnviouEm: string | null }) {
  const [nota, setNota] = useState<number | null>(null);
  const [comentario, setComentario] = useState("");
  const [resposta, setResposta] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const [enviando, iniciar] = useTransition();

  function enviar() {
    if (nota === null) {
      setResposta({ ok: false, mensagem: "Escolha uma nota de 0 a 10." });
      return;
    }
    iniciar(async () => {
      setResposta(await enviarNotaJornada(token, nota, comentario));
    });
  }

  const enviado = resposta?.ok === true;

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm print:hidden sm:p-6">
      <h2 className="text-lg font-bold tracking-tight text-neutral-900">Como está sendo a sua experiência?</h2>
      <p className="mt-0.5 text-sm text-neutral-500">
        De 0 a 10, o quanto você recomendaria este acompanhamento a um amigo? Sua resposta nos ajuda a melhorar.
      </p>
      {enviado ? (
        <p className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{resposta.mensagem}</p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-11 gap-1 sm:gap-1.5">
            {Array.from({ length: 11 }, (_, n) => (
              <button
                key={n}
                type="button"
                onClick={() => setNota(n)}
                aria-pressed={nota === n}
                className={`rounded-lg border py-2.5 text-sm font-bold transition ${
                  nota === n
                    ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                    : "border-neutral-200 bg-white text-neutral-700 hover:border-blue-300 hover:bg-blue-50"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-neutral-400">
            <span>Nada provável</span>
            <span>Muito provável</span>
          </div>
          <textarea
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="Quer deixar um comentário? (opcional)"
            className="mt-4 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
          />
          {resposta && !resposta.ok && (
            <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{resposta.mensagem}</p>
          )}
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[11px] text-neutral-400">
              {jaEnviouEm ? "Você já respondeu antes. Pode responder de novo quando quiser." : ""}
            </p>
            <button
              type="button"
              onClick={enviar}
              disabled={enviando}
              className="rounded-lg bg-neutral-900 px-5 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-60"
            >
              {enviando ? "Enviando..." : "Enviar minha nota"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
