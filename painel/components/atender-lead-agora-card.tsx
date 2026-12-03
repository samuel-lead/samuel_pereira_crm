"use client";

// Samuel (05/12/26): lead do formulário de tráfego (Veend) precisa ser atendido o
// mais rápido possível. Enquanto a responsável não clicar aqui, ela recebe WhatsApp
// a cada 2 minutos (migration 20261205100000). Depois do clique, o aviso para.

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmarAtendimentoLead, type EstadoFormulario } from "@/lib/leads/actions";
import { useLeadModalAtivo } from "@/components/contexto-lead-modal";

const estadoInicial: EstadoFormulario = { erro: null };

function formatarHora(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AtenderLeadAgoraCard({
  leadId,
  atendimentoRapido,
  primeiroContatoEm,
  podeConfirmar,
  aindaNovo,
}: {
  leadId: string;
  atendimentoRapido: boolean;
  primeiroContatoEm: string | null;
  podeConfirmar: boolean;
  aindaNovo: boolean;
}) {
  const modalAtivo = useLeadModalAtivo();
  const acaoComId = confirmarAtendimentoLead.bind(null, leadId);
  const [estado, acao, pendente] = useActionState(acaoComId, estadoInicial);
  const [confirmado, setConfirmado] = useState(false);
  const enviandoRef = useRef(false);

  useEffect(() => {
    if (pendente) {
      enviandoRef.current = true;
      return;
    }
    if (enviandoRef.current) {
      enviandoRef.current = false;
      if (estado.erro === null) {
        setConfirmado(true);
        modalAtivo?.recarregar();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendente, estado]);

  if (!atendimentoRapido) return null;

  if (primeiroContatoEm || confirmado) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 dark:!border-emerald-400/40 dark:!bg-emerald-500/15 dark:!text-emerald-100">
        <span aria-hidden>✓</span>
        {primeiroContatoEm
          ? `Atendimento confirmado em ${formatarHora(primeiroContatoEm)}`
          : "Atendimento confirmado"}
      </div>
    );
  }

  // Lead já saiu de "novo" (ou foi arquivado): o aviso de 2 em 2 min já parou sozinho.
  if (!aindaNovo || !podeConfirmar) {
    return null;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-orange-300 bg-orange-50 shadow-sm dark:!border-orange-400/50 dark:!bg-orange-500/15">
      <div className="h-1.5 w-full bg-orange-500 dark:!bg-orange-400" />
      <form action={acao} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
        <div className="min-w-0">
          <p className="text-sm font-bold text-orange-900 dark:!text-orange-100">
            ⏰ Lead de tráfego — atenda o mais rápido possível
          </p>
          <p className="mt-0.5 text-xs text-orange-800 dark:!text-orange-200">
            Você recebe um aviso no WhatsApp a cada 2 minutos até clicar no botão.
          </p>
          {estado.erro && <p className="mt-1 text-xs font-medium text-red-600">{estado.erro}</p>}
        </div>
        <button
          type="submit"
          disabled={pendente}
          className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-70"
        >
          {pendente ? "Confirmando..." : "Vou falar com o lead agora"}
        </button>
      </form>
    </div>
  );
}

// Versão compacta, direto no cartão do lead no funil — a pessoa clica sem abrir o lead.
export function BotaoAtenderLeadAgora({ leadId }: { leadId: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [feito, setFeito] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function confirmar(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    iniciar(async () => {
      const r = await confirmarAtendimentoLead(leadId, { erro: null }, new FormData());
      if (r.erro) {
        setErro(r.erro);
        return;
      }
      setFeito(true);
      router.refresh();
    });
  }

  if (feito) {
    return (
      <p className="mb-2 rounded-lg bg-emerald-50 px-3 py-2 text-center text-xs font-bold text-emerald-800 dark:!bg-emerald-500/15 dark:!text-emerald-100">
        ✓ Atendimento confirmado
      </p>
    );
  }

  return (
    <div className="mb-2" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        draggable={false}
        disabled={pendente}
        onClick={confirmar}
        className="w-full rounded-lg bg-orange-600 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-70"
      >
        {pendente ? "Confirmando..." : "⏰ Vou falar com o lead agora"}
      </button>
      {erro && <p className="mt-1 text-[11px] font-medium text-red-600">{erro}</p>}
    </div>
  );
}
