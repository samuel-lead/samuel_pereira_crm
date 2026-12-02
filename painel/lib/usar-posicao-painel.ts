"use client";

import { useLayoutEffect, useRef, useState } from "react";

// Painel flutuante que NUNCA fica cortado (Samuel, 03/12/26): quando o painel abre, mede o espaço
// que existe embaixo e em cima do botão — considerando a janela E as áreas com rolagem em volta
// (que cortam o que passa da borda) — e abre pra CIMA se embaixo não couber.
// Uso:  const { painelRef, paraCima } = usePosicaoPainel(aberto);
//       <div ref={painelRef} className={`absolute ${paraCima ? "bottom-full mb-1" : "top-full mt-1"} ...`}>
export function usePosicaoPainel(aberto: boolean) {
  const painelRef = useRef<HTMLDivElement>(null);
  const [paraCima, setParaCima] = useState(false);

  useLayoutEffect(() => {
    if (!aberto) {
      setParaCima(false);
      return;
    }
    const painel = painelRef.current;
    const ancora = painel?.offsetParent as HTMLElement | null;
    if (!painel || !ancora) return;

    const caixa = ancora.getBoundingClientRect();
    let limiteBaixo = window.innerHeight;
    let limiteCima = 0;
    // Áreas em volta que cortam o conteúdo (overflow auto/scroll/hidden): o painel não pode passar delas.
    for (let el = ancora.parentElement; el && el !== document.body; el = el.parentElement) {
      const estilo = getComputedStyle(el);
      if (/(auto|scroll|hidden|clip)/.test(estilo.overflowY)) {
        const r = el.getBoundingClientRect();
        limiteBaixo = Math.min(limiteBaixo, r.bottom);
        limiteCima = Math.max(limiteCima, r.top);
      }
    }

    const altura = painel.offsetHeight + 12;
    const abaixo = limiteBaixo - caixa.bottom;
    const acima = caixa.top - limiteCima;
    setParaCima(altura > abaixo && acima > abaixo);
  }, [aberto]);

  return { painelRef, paraCima };
}
