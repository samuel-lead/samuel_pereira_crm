"use client";

import { useEffect, useState } from "react";
import { IconeTelefone } from "@/components/icons";
import { trechosDoRotulo } from "@/lib/iscas/perguntas";
import type { PaginaObrigado } from "@/lib/iscas/pagina-obrigado";

function mmss(total: number) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// "VAMOS TE LIGAR AGORA" — página mostrada depois do cadastro (Samuel, 07/12/26).
// A cor de destaque vem das variáveis do formulário (--cor).
export function PaginaObrigadoLigacao({
  config,
  telefone,
}: {
  config: PaginaObrigado;
  telefone: string;
}) {
  const [restante, setRestante] = useState(config.segundos);

  useEffect(() => {
    const id = setInterval(() => setRestante((r) => (r > 0 ? r - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="space-y-6">
      {/* Botão de ligação pulsando, no estilo do exemplo (Samuel, 07/12/26). */}
      <div className="relative flex h-20 w-20 items-center justify-center" aria-hidden="true">
        <span className="absolute inset-0 animate-ping rounded-full bg-[rgb(var(--cor-rgb)/0.35)]" />
        <span className="absolute inset-[-6px] rounded-full border border-[rgb(var(--cor-rgb)/0.35)]" />
        <span className="relative flex h-20 w-20 items-center justify-center rounded-full bg-[var(--cor)] text-[var(--cor-texto)] shadow-lg">
          <IconeTelefone className="h-9 w-9" />
        </span>
      </div>

      <h1 className="text-4xl font-extrabold uppercase leading-tight tracking-tight text-[#eef1f6]">
        Vamos te ligar <span className="text-[var(--cor)]">agora.</span>
      </h1>

      <p className="text-base leading-relaxed text-[#c4cad3]">
        Um especialista da {config.empresa} vai te ligar{" "}
        <strong className="font-bold text-[var(--cor)]">no próximo minuto</strong> no WhatsApp{" "}
        <strong className="font-bold text-[#eef1f6]">{telefone}</strong> que você deixou.{" "}
        <strong className="font-bold text-[#eef1f6]">Atenda, mesmo se for número desconhecido.</strong>
      </p>

      <div className="rounded-xl border border-[#262f3d] bg-[#10141b] px-5 py-4">
        {restante > 0 ? (
          <>
            <p className="text-sm text-[#8b94a3]">A ligação sai em</p>
            <p className="mt-1 text-4xl font-extrabold tabular-nums text-[var(--cor)]" aria-live="off">
              {mmss(restante)}
            </p>
          </>
        ) : (
          <p className="text-lg font-bold text-[var(--cor)]">Estamos te ligando agora… atenda!</p>
        )}
      </div>

      {config.passos.length > 0 && (
        <ol className="space-y-4">
          {config.passos.map((passo, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-[#3a4556] text-[10px] font-bold text-[#8b94a3]">
                {i + 1}
              </span>
              <p className="text-base leading-relaxed text-[#c4cad3]">
                {trechosDoRotulo(passo).map((parte, j) =>
                  parte.destaque ? (
                    <strong key={j} className="font-bold text-[#eef1f6]">
                      {parte.texto}
                    </strong>
                  ) : (
                    <span key={j}>{parte.texto}</span>
                  )
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
