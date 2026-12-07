"use client";

import { useEffect, useState } from "react";
import { trechosDoRotulo } from "@/lib/iscas/perguntas";
import type { PaginaObrigado } from "@/lib/iscas/pagina-obrigado";

// Fone de ligação sólido, no estilo dos apps de chamada (Samuel, 07/12/26).
function IconeLigacao({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.01 15.38c-1.23 0-2.42-.2-3.53-.56a.98.98 0 0 0-1.01.24l-1.57 1.97c-2.83-1.35-5.48-3.9-6.89-6.83l1.95-1.66c.27-.28.35-.67.24-1.02-.37-1.11-.56-2.3-.56-3.53 0-.54-.45-.99-.99-.99H4.19C3.65 3 3 3.24 3 3.99 3 13.28 10.73 21 20.01 21c.71 0 .99-.63.99-1.18v-3.45c0-.54-.45-.99-.99-.99Z" />
    </svg>
  );
}

function mmss(total: number) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// Hora cheia (0–23) em Brasília. A equipe só liga das 9h às 22h (mesma janela da cobrança
// da Elizabeth); de madrugada a página não pode prometer ligação em 1 minuto (Samuel, 07/12/26).
function horaEmBrasilia(): number {
  const h = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    hour: "numeric",
    hourCycle: "h23",
  }).format(new Date());
  return Number(h) % 24;
}

// "VAMOS TE LIGAR AGORA" — página mostrada depois do cadastro (Samuel, 07/12/26).
// A cor de destaque vem das variáveis do formulário (--cor).
export function PaginaObrigadoLigacao({
  config,
  telefone,
  horaBrasilia,
}: {
  config: PaginaObrigado;
  telefone: string;
  /** Só pra teste visual: força a hora (0–23). Em produção fica vazio e usa a hora real. */
  horaBrasilia?: number;
}) {
  const [restante, setRestante] = useState(config.segundos);
  const [hora] = useState(() => horaBrasilia ?? horaEmBrasilia());
  const foraDoHorario = hora >= 22 || hora < 9;

  useEffect(() => {
    const id = setInterval(() => setRestante((r) => (r > 0 ? r - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, []);

  const passosLista = (
    <>
      {config.passos.length > 0 && (
        <ol className="space-y-[min(0.9rem,2dvh)]">
          {config.passos.map((passo, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[rgb(var(--cor-rgb)/0.5)] text-[10px] font-bold text-[#c4cad3]">
                {i + 1}
              </span>
              <p className="text-sm leading-snug text-[#c4cad3] sm:text-[15px]">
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
    </>
  );

  // Fora do horário (22h–9h): sem botão, sem contagem e sem prometer ligação agora.
  if (foraDoHorario) {
    const quando = hora >= 22 ? "Amanhã" : "Hoje";
    return (
      <div className="space-y-[min(1.75rem,3.8dvh)]">
        <h1 className="whitespace-nowrap text-[min(1.75rem,6vw)] font-extrabold uppercase leading-tight tracking-tight text-[#eef1f6]">
          Recebemos seu <span className="text-[var(--cor)]">cadastro.</span>
        </h1>
        <p className="text-sm leading-relaxed text-[#c4cad3] sm:text-[15px]">
          <strong className="font-bold text-[var(--cor)]">{quando} a partir das 9h</strong> um especialista da{" "}
          {config.empresa} vai te ligar no WhatsApp{" "}
          <strong className="font-bold text-[#eef1f6]">{telefone}</strong>.{" "}
          <strong className="font-bold text-[#eef1f6]">Atenda, mesmo se for número desconhecido.</strong>
        </p>
        {passosLista}
      </div>
    );
  }

  // A página inteira tem que caber na tela do celular sem rolar (Samuel, 07/12/26):
  // espaços e tamanhos encolhem junto com a altura da tela (dvh).
  return (
    <div className="space-y-[min(1.75rem,3.8dvh)]" style={{ ["--b" as string]: "min(6rem,11.5dvh)" }}>
      {/* Topo: faixa laranja de aviso e, logo abaixo, o botão de ligação grande e centralizado. */}
      <div className="space-y-[min(1.5rem,3.4dvh)]">
        <div className="rounded-xl bg-orange-500 px-4 py-[min(1.1rem,2.6dvh)] text-center text-[min(1rem,3.4vw)] font-extrabold uppercase leading-snug tracking-wide text-white whitespace-nowrap shadow-[0_6px_24px_rgba(249,115,22,0.35)]">
          Atenção: fique com o celular na mão
        </div>
        <div className="flex justify-center" aria-hidden="true">
          <div className="relative flex h-[calc(var(--b)*1.4)] w-[calc(var(--b)*1.4)] items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-[rgba(34,197,94,0.14)]" />
            <span className="absolute inset-[6%] rounded-full border-[3px] border-[rgba(34,197,94,0.75)]" />
            <span className="absolute h-[var(--b)] w-[var(--b)] animate-ping rounded-full border-4 border-[#22c55e] opacity-70" />
            <span className="absolute h-[var(--b)] w-[var(--b)] animate-ping rounded-full bg-[rgba(34,197,94,0.45)] [animation-delay:0.6s]" />
            <span className="relative flex h-[var(--b)] w-[var(--b)] items-center justify-center rounded-full bg-[#22c55e] text-white shadow-[0_0_48px_rgba(34,197,94,0.6)]">
              <span className="animate-bounce">
                <IconeLigacao className="h-[calc(var(--b)*0.5)] w-[calc(var(--b)*0.5)]" />
              </span>
            </span>
          </div>
        </div>
      </div>

      <h1 className="whitespace-nowrap text-[min(2rem,7.2vw)] font-extrabold uppercase leading-tight tracking-tight text-[#eef1f6]">
        Vamos te ligar <span className="text-[var(--cor)]">agora.</span>
      </h1>

      <p className="text-sm leading-relaxed text-[#c4cad3] sm:text-[15px]">
        Um especialista da {config.empresa} vai te ligar{" "}
        <strong className="font-bold text-[var(--cor)]">no próximo minuto</strong> no WhatsApp{" "}
        <strong className="font-bold text-[#eef1f6]">{telefone}</strong> que você deixou.{" "}
        <strong className="font-bold text-[#eef1f6]">Atenda, mesmo se for número desconhecido.</strong>
      </p>

      {/* Quando a contagem chega no zero, o número some (sem mensagem no lugar). */}
      {restante > 0 && (
        <div className="flex items-center gap-3 whitespace-nowrap">
          <p className="text-base font-medium text-[#8b94a3]">A ligação sai em</p>
          <p className="text-[min(3.25rem,11vw,8dvh)] font-extrabold leading-none tabular-nums text-[#22c55e]" aria-live="off">
            {mmss(restante)}
          </p>
        </div>
      )}

      {passosLista}
    </div>
  );
}
