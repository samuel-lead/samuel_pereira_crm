"use client";

import { useState, useTransition } from "react";
import { AvatarLead } from "@/components/avatar-lead";
import { LinkLead } from "@/components/link-lead";
import { BotaoWhatsapp } from "@/components/botao-whatsapp";
import { ETAPAS_SUCESSO, type EtapaSucesso } from "@/lib/sucesso-cliente/etapas";
import { moverClienteSucesso } from "@/lib/sucesso-cliente/actions";

export type ClienteSucesso = {
  id: string;
  nome: string;
  foto_url: string | null;
  telefone_e164: string | null;
  produto: string | null;
  valor_venda: number | null;
  vendido_em: string | null;
  responsavel: string | null;
  etapa: string;
};

function formatarMoeda(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarData(iso: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export function QuadroSucessoCliente({ clientes: clientesIniciais }: { clientes: ClienteSucesso[] }) {
  const [clientes, setClientes] = useState(clientesIniciais);
  const [colunaAlvo, setColunaAlvo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [, iniciarTransicao] = useTransition();

  function mover(leadId: string, etapa: EtapaSucesso) {
    const atual = clientes.find((c) => c.id === leadId);
    if (!atual || atual.etapa === etapa) return;
    const anterior = atual.etapa;
    setErro(null);
    // Muda na tela na hora; se o servidor recusar, volta pro lugar de antes.
    setClientes((lista) => lista.map((c) => (c.id === leadId ? { ...c, etapa } : c)));
    iniciarTransicao(async () => {
      const resultado = await moverClienteSucesso(leadId, etapa);
      if (resultado) {
        setErro(resultado);
        setClientes((lista) => lista.map((c) => (c.id === leadId ? { ...c, etapa: anterior } : c)));
      }
    });
  }

  return (
    <>
      {erro && (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>
      )}
      <div className="scrollbar-kanban flex h-full gap-5 overflow-x-auto pb-2 pl-1 pr-1">
        {ETAPAS_SUCESSO.map((etapa) => {
          const doNivel = clientes.filter((c) => c.etapa === etapa.valor);
          const recebendo = colunaAlvo === etapa.valor;
          return (
            <section
              key={etapa.valor}
              onDragOver={(e) => {
                e.preventDefault();
                setColunaAlvo(etapa.valor);
              }}
              onDragLeave={() => setColunaAlvo((atual) => (atual === etapa.valor ? null : atual))}
              onDrop={(e) => {
                e.preventDefault();
                setColunaAlvo(null);
                const leadId = e.dataTransfer.getData("text/plain");
                if (leadId) mover(leadId, etapa.valor);
              }}
              className={`flex h-full w-80 shrink-0 flex-col rounded-xl border bg-neutral-50 shadow-sm transition ${
                recebendo ? "border-2 border-blue-400 ring-2 ring-blue-200" : "border-neutral-300"
              }`}
            >
              <div className="shrink-0 rounded-t-xl border-b border-neutral-100 bg-white px-4 py-3">
                <div className="flex items-center justify-between gap-1.5">
                  <h2 className="whitespace-nowrap text-sm font-semibold tracking-tight text-neutral-900">
                    {etapa.nome}
                  </h2>
                  <span className="shrink-0 rounded-full bg-neutral-200 px-1.5 py-0.5 text-xs font-semibold text-neutral-700">
                    {doNivel.length}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[10px] text-neutral-400">{etapa.descricao}</p>
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
                {doNivel.length === 0 ? (
                  <p
                    className={`rounded-lg border border-dashed px-3 py-6 text-center text-xs ${
                      recebendo
                        ? "border-blue-300 bg-blue-50 text-blue-500"
                        : "border-neutral-300 bg-white/50 text-neutral-400"
                    }`}
                  >
                    {recebendo ? "Solta aqui" : "Nenhum cliente aqui"}
                  </p>
                ) : (
                  doNivel.map((cliente) => (
                    <div
                      key={cliente.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", cliente.id)}
                      className="cursor-grab rounded-xl border border-neutral-200 bg-white p-3.5 shadow-sm transition hover:shadow-md active:cursor-grabbing"
                    >
                      <div className="flex items-start gap-3">
                        <AvatarLead nome={cliente.nome} fotoUrl={cliente.foto_url} tamanho="h-10 w-10 text-xs" />
                        <div className="min-w-0 flex-1">
                          <LinkLead
                            leadId={cliente.id}
                            className="block truncate text-sm font-semibold text-neutral-900 hover:underline"
                          >
                            {cliente.nome}
                          </LinkLead>
                          {cliente.produto && (
                            <p className="truncate text-xs text-neutral-500">{cliente.produto}</p>
                          )}
                          <p className="mt-0.5 text-xs text-neutral-400">
                            {cliente.valor_venda != null ? formatarMoeda(cliente.valor_venda) : ""}
                            {cliente.valor_venda != null && cliente.vendido_em ? " · " : ""}
                            {cliente.vendido_em ? `Cliente desde ${formatarData(cliente.vendido_em)}` : ""}
                          </p>
                          {cliente.responsavel && (
                            <p className="truncate text-[11px] text-neutral-400">{cliente.responsavel}</p>
                          )}
                        </div>
                        {cliente.telefone_e164 && <BotaoWhatsapp telefone={cliente.telefone_e164} />}
                      </div>
                      {/* Pra quem não consegue arrastar (celular): escolher a etapa na lista. */}
                      <select
                        value={cliente.etapa}
                        onChange={(e) => mover(cliente.id, e.target.value as EtapaSucesso)}
                        className="mt-2.5 w-full rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-xs text-neutral-700 md:hidden"
                      >
                        {ETAPAS_SUCESSO.map((e) => (
                          <option key={e.valor} value={e.valor}>
                            {e.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
