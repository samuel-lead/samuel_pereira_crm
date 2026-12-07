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
    <div className="space-y-6 overflow-x-clip">
      {/* Botão de ligação grande no topo, à direita, com anel em volta — igual ao
          exemplo do reel (Samuel, 07/12/26). */}
      {/* Faixa laranja no topo, acima do botão de ligação, como no vídeo de exemplo
          ("ATENÇÃO: FIQUE COM O CELULAR NA MÃO"). Botão redondo grande logo abaixo, à direita. */}
      <div className="space-y-4 pt-2">
        <div className="rounded-xl bg-orange-500 px-4 py-3 text-center text-sm font-extrabold uppercase tracking-wide text-white shadow-md">
          Atenção: fique com o celular na mão
        </div>
        <div className="flex justify-end pr-2" aria-hidden="true">
          <div className="relative flex h-32 w-32 items-center justify-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-[rgb(var(--cor-rgb)/0.25)]" />
            <span className="absolute inset-0 rounded-full border-2 border-[rgb(var(--cor-rgb)/0.45)]" />
            <span className="relative flex h-24 w-24 items-center justify-center rounded-full bg-[var(--cor)] text-[var(--cor-texto)] shadow-[0_0_40px_rgb(var(--cor-rgb)/0.45)]">
              <IconeTelefone className="h-11 w-11" />
            </span>
          </div>
        </div>
      </div>

      <h1 className="text-5xl font-black uppercase leading-[1.05] tracking-tight text-[#eef1f6]">
        Vamos te ligar <span className="text-[var(--cor)]">agora.</span>
      </h1>

      <p className="text-base leading-relaxed text-[#c4cad3]">
        Um especialista da {config.empresa} vai te ligar{" "}
        <strong className="font-bold text-[var(--cor)]">no próximo minuto</strong> no WhatsApp{" "}
        <strong className="font-bold text-[#eef1f6]">{telefone}</strong> que você deixou.{" "}
        <strong className="font-bold text-[#eef1f6]">Atenda, mesmo se for número desconhecido.</strong>
      </p>

      <div>
        {restante > 0 ? (
          <>
            <p className="text-sm text-[#8b94a3]">A ligação sai em</p>
            <p className="mt-1 text-5xl font-black tabular-nums text-[var(--cor)]" aria-live="off">
              {mmss(restante)}
            </p>
          </>
        ) : (
          <p className="text-2xl font-black text-[var(--cor)]">Estamos te ligando agora… atenda!</p>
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
