"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { registrarContatoPosVenda } from "@/lib/leads/actions";

// Botão "Registrar contato" da aba Pós-venda: abre um quadrinho pra escrever o
// que foi conversado e (opcional) marcar o dia do próximo contato.
export function RegistrarContatoPosVenda({
  leadId,
  nome,
  varios = false,
}: {
  leadId: string;
  nome: string;
  // Imobiliário: cada registro é um contato NOVO agendado — o painel fica aberto pra registrar outro.
  varios?: boolean;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [proximo, setProximo] = useState("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [registrados, setRegistrados] = useState(0);
  const [pendente, iniciar] = useTransition();
  // Painel desenhado por cima de tudo (fora da tabela, que corta o que passa da borda) e posicionado
  // pela medida da tela: abre embaixo do botão se couber, senão em cima (Samuel, 03/12/26 — nunca cortado).
  const botaoRef = useRef<HTMLButtonElement>(null);
  const painelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);

  const posicionar = useCallback(() => {
    const botao = botaoRef.current;
    const painel = painelRef.current;
    if (!botao || !painel) return;
    const margem = 8;
    const largura = painel.offsetWidth || 320;
    const altura = painel.scrollHeight;
    const b = botao.getBoundingClientRect();
    const abaixo = window.innerHeight - b.bottom - margem * 2;
    const acima = b.top - margem * 2;
    let top: number;
    let maxHeight: number;
    if (altura <= abaixo || abaixo >= acima) {
      top = b.bottom + margem;
      maxHeight = Math.max(abaixo, 160);
    } else {
      maxHeight = Math.max(acima, 160);
      top = b.top - margem - Math.min(altura, maxHeight);
    }
    const left = Math.min(Math.max(b.right - largura, margem), window.innerWidth - largura - margem);
    setPos({ top: Math.max(top, margem), left, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (!aberto) {
      setPos(null);
      return;
    }
    posicionar();
  }, [aberto, posicionar]);

  useEffect(() => {
    if (!aberto) return;
    const painel = painelRef.current;
    const observador = painel ? new ResizeObserver(() => posicionar()) : null; // a caixa de texto cresce enquanto digita
    if (painel) observador?.observe(painel);
    window.addEventListener("resize", posicionar);
    window.addEventListener("scroll", posicionar, true);
    return () => {
      observador?.disconnect();
      window.removeEventListener("resize", posicionar);
      window.removeEventListener("scroll", posicionar, true);
    };
  }, [aberto, posicionar]);

  function salvar() {
    setErro(null);
    if (!motivo.trim()) return setErro("Informe o motivo do próximo contato.");
    if (!proximo) return setErro("Informe a data do próximo contato.");
    iniciar(async () => {
      const r = await registrarContatoPosVenda(leadId, texto, proximo, motivo);
      if (r.erro) {
        setErro(r.erro);
        return;
      }
      if (!varios) setAberto(false);
      else setRegistrados((n) => n + 1);
      setTexto("");
      setProximo("");
      setMotivo("");
      router.refresh();
    });
  }

  return (
    <div className="relative">
      <button
        ref={botaoRef}
        type="button"
        onClick={() => {
          setAberto((v) => !v);
          setRegistrados(0);
        }}
        className="rounded-md bg-green-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-green-700"
      >
        {varios ? "Agendar contato" : "Registrar contato"}
      </button>
      {aberto &&
        createPortal(
        <div
          ref={painelRef}
          style={{
            position: "fixed",
            top: pos?.top ?? 0,
            left: pos?.left ?? 0,
            maxHeight: pos?.maxHeight,
            overflowY: "auto",
            visibility: pos ? "visible" : "hidden",
          }}
          className="z-50 w-80 max-w-[calc(100vw-1rem)] space-y-3 rounded-xl border border-neutral-200 bg-white p-4 text-left shadow-xl"
        >
          <p className="text-sm font-semibold text-neutral-800">Contato de pós-venda — {nome}</p>
          {varios && registrados > 0 && (
            <p className="rounded-md bg-green-50 px-3 py-2 text-xs font-medium text-green-700">
              ✓ {registrados === 1 ? "Contato agendado" : `${registrados} contatos agendados`}. Pode registrar outro, ou fechar.
            </p>
          )}
          <div className="space-y-1">
            <label className="text-xs font-medium text-neutral-600" htmlFor={`pv-motivo-${leadId}`}>
              Motivo do próximo contato *
            </label>
            {/* O texto quebra de linha e a caixa cresce pra baixo enquanto digita (Samuel, 18/11/26) —
                antes ficava numa linha só, andando pro lado. */}
            <textarea
              id={`pv-motivo-${leadId}`}
              required
              rows={2}
              maxLength={300}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                e.currentTarget.style.height = "auto";
                e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
              }}
              placeholder="Ex.: Comprovante de pagamento às 15h"
              className="w-full resize-none overflow-hidden rounded-md border border-neutral-300 px-3 py-2 text-sm leading-snug outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-neutral-600" htmlFor={`pv-prox-${leadId}`}>
              Data do próximo contato *
            </label>
            {/* Clicar em QUALQUER lugar do campo abre o calendário (não só no ícone). */}
            <input
              id={`pv-prox-${leadId}`}
              type="date"
              required
              value={proximo}
              onChange={(e) => setProximo(e.target.value)}
              onClick={(e) => e.currentTarget.showPicker?.()}
              className="w-full cursor-pointer rounded-md border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-neutral-600" htmlFor={`pv-texto-${leadId}`}>
              O que foi conversado neste contato (opcional)
            </label>
            <textarea
              id={`pv-texto-${leadId}`}
              rows={2}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
          </div>
          {erro && <p className="text-xs text-red-600">{erro}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAberto(false)}
              className="rounded-md px-3 py-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-700"
            >
              {varios && registrados > 0 ? "Fechar" : "Cancelar"}
            </button>
            <button
              type="button"
              disabled={pendente}
              onClick={salvar}
              className="rounded-md bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-60"
            >
              {pendente ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
