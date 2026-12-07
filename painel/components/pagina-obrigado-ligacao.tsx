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
    <div className="space-y-8">
      {/* Topo (Samuel, 07/12/26): faixa laranja de aviso e, logo abaixo, o botão de
          ligação grande e centralizado, como no vídeo de exemplo. */}
      <div className="space-y-8">
        <div className="rounded-xl bg-orange-500 px-4 py-5 text-center text-[15px] font-extrabold uppercase leading-snug tracking-wide text-white shadow-[0_6px_24px_rgba(249,115,22,0.35)] sm:text-base">
          Atenção: fique com o celular na mão
        </div>
        {/* Botão de ligação grande e centralizado: ondas redondas se abrindo em volta e o
            telefone pulando, como numa chamada chegando. */}
        <div className="flex justify-center py-4" aria-hidden="true">
          <div className="relative flex h-40 w-40 items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-[rgba(34,197,94,0.14)]" />
            <span className="absolute inset-2 rounded-full border-[3px] border-[rgba(34,197,94,0.75)]" />
            <span className="absolute h-28 w-28 animate-ping rounded-full border-4 border-[#22c55e] opacity-70" />
            <span className="absolute h-28 w-28 animate-ping rounded-full bg-[rgba(34,197,94,0.45)] [animation-delay:0.6s]" />
            <span className="relative flex h-28 w-28 items-center justify-center rounded-full bg-[#22c55e] text-white shadow-[0_0_48px_rgba(34,197,94,0.6)]">
              <span className="animate-bounce">
                <IconeTelefone className="h-12 w-12" />
              </span>
            </span>
          </div>
        </div>
      </div>

      <h1 className="whitespace-nowrap text-[min(2rem,7.2vw)] font-extrabold uppercase leading-tight tracking-tight text-[#eef1f6]">
        Vamos te ligar <span className="text-[var(--cor)]">agora.</span>
      </h1>

      <p className="text-[15px] leading-relaxed text-[#c4cad3]">
        Um especialista da {config.empresa} vai te ligar{" "}
        <strong className="font-bold text-[var(--cor)]">no próximo minuto</strong> no WhatsApp{" "}
        <strong className="font-bold text-[#eef1f6]">{telefone}</strong> que você deixou.{" "}
        <strong className="font-bold text-[#eef1f6]">Atenda, mesmo se for número desconhecido.</strong>
      </p>

      <div>
        {restante > 0 ? (
          <>
            <p className="text-base font-medium text-[#8b94a3]">A ligação sai em</p>
            <p className="mt-1 text-[min(4.5rem,17vw)] font-extrabold leading-none tabular-nums text-[var(--cor)]" aria-live="off">
              {mmss(restante)}
            </p>
          </>
        ) : (
          <p className="text-2xl font-extrabold text-[var(--cor)]">Estamos te ligando agora… atenda!</p>
        )}
      </div>

      {config.passos.length > 0 && (
        <ol className="space-y-4">
          {config.passos.map((passo, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[rgb(var(--cor-rgb)/0.5)] text-[10px] font-bold text-[#c4cad3]">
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
