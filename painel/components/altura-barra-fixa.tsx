"use client";

import { useEffect } from "react";

// Mede a barra de filtros que fica presa no topo e guarda a altura dela numa variável
// de CSS (--barra-filtros-altura). Assim o cabeçalho de uma tabela consegue grudar
// logo ABAIXO da barra, sem ficar escondido atrás dela (Samuel, 10/12/26 — Clientes).
export function AlturaBarraFixa({ alvoId }: { alvoId: string }) {
  useEffect(() => {
    const alvo = document.getElementById(alvoId);
    if (!alvo) return;
    const raiz = document.documentElement;
    const medir = () => raiz.style.setProperty("--barra-filtros-altura", `${alvo.offsetHeight}px`);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(alvo);
    return () => {
      observador.disconnect();
      raiz.style.removeProperty("--barra-filtros-altura");
    };
  }, [alvoId]);
  return null;
}
