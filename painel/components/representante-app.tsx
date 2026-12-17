"use client";

import { useState, useTransition } from "react";
import {
  cadastrarLeadRepresentante,
  recarregarRepresentante,
  registrarVendaRepresentante,
  type DadosRepresentante,
  type LeadRepresentante,
} from "@/lib/representantes/publico-actions";

// Tela do representante no celular (sem login). Só duas coisas: cadastrar o lead e dizer "Vendi".
const SUGESTOES = ["Indicação", "Visita na loja", "Evento / feira", "Redes sociais", "Cliente antigo", "Outro"];

function paraNumero(texto: string): number {
  const limpo = texto.replace(/[^\d,.-]/g, "");
  if (!limpo) return NaN;
  // "1.500,50" (BR) ou "1500.50"
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  return Number(normal);
}

function dinheiro(v: number | null) {
  return (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dataCurta(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
}

function formatarTelefone(tel: string | null) {
  if (!tel) return "";
  const d = tel.replace(/\D/g, "").replace(/^55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return tel;
}

const campo =
  "w-full rounded-xl border border-neutral-300 bg-white px-4 py-3 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10";

export function RepresentanteApp({ token, inicial }: { token: string; inicial: DadosRepresentante }) {
  const [dados, setDados] = useState(inicial);
  const [nome, setNome] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [veioDe, setVeioDe] = useState("");
  const [observacao, setObservacao] = useState("");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  const vendidos = dados.leads.filter((l) => l.vendido);
  const totalVendido = vendidos.reduce((s, l) => s + (l.valor ?? 0), 0);

  async function atualizar() {
    const novos = await recarregarRepresentante(token);
    if (novos) setDados(novos);
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setAviso(null);
    iniciar(async () => {
      const r = await cadastrarLeadRepresentante(token, nome, whatsapp, veioDe, observacao);
      setAviso({ ok: r.ok, texto: r.mensagem });
      if (r.ok) {
        setNome("");
        setWhatsapp("");
        setVeioDe("");
        setObservacao("");
        await atualizar();
      }
    });
  }

  return (
    <div className="space-y-5">
      <header className="rounded-2xl bg-neutral-900 px-5 py-5 text-white">
        <p className="text-xs font-medium uppercase tracking-widest text-neutral-400">{dados.empresa}</p>
        <h1 className="mt-1 text-2xl font-semibold">Olá, {dados.nome.split(" ")[0]}</h1>
        <div className="mt-4 grid grid-cols-3 divide-x divide-white/15 text-center">
          <div>
            <p className="text-2xl font-semibold">{dados.leads.length}</p>
            <p className="text-xs text-neutral-400">leads</p>
          </div>
          <div>
            <p className="text-2xl font-semibold">{vendidos.length}</p>
            <p className="text-xs text-neutral-400">vendas</p>
          </div>
          <div>
            <p className="text-base font-semibold leading-8">{dinheiro(totalVendido)}</p>
            <p className="text-xs text-neutral-400">vendido</p>
          </div>
        </div>
      </header>

      <form onSubmit={salvar} className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-neutral-900">Novo lead</h2>
        <div>
          <label className="mb-1 block text-sm font-medium text-neutral-700">Nome</label>
          <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do cliente" autoComplete="off" />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-neutral-700">WhatsApp</label>
          <input
            className={campo}
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="(11) 99999-9999"
            inputMode="tel"
            autoComplete="off"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-neutral-700">De onde veio</label>
          <input className={campo} value={veioDe} onChange={(e) => setVeioDe(e.target.value)} placeholder="Ex.: indicação, visita..." autoComplete="off" />
          <div className="mt-2 flex flex-wrap gap-2">
            {SUGESTOES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setVeioDe(s)}
                className={`rounded-full border px-3 py-1.5 text-sm ${veioDe === s ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white text-neutral-700"}`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-neutral-700">Observação</label>
          <textarea
            className={`${campo} min-h-24`}
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            placeholder="O que ele precisa, quantas gôndolas, melhor horário..."
          />
        </div>
        {aviso && (
          <p className={`rounded-xl px-4 py-3 text-sm font-medium ${aviso.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
            {aviso.texto}
          </p>
        )}
        <button
          type="submit"
          disabled={pendente}
          className="w-full rounded-xl bg-neutral-900 px-4 py-3.5 text-base font-semibold text-white disabled:opacity-60"
        >
          {pendente ? "Salvando..." : "Cadastrar lead"}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="px-1 text-lg font-semibold text-neutral-900">Meus leads</h2>
        {dados.leads.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-neutral-300 bg-white px-5 py-8 text-center text-sm text-neutral-500">
            Nenhum lead ainda. Cadastre o primeiro acima.
          </p>
        ) : (
          dados.leads.map((l) => <CartaoLead key={l.id} lead={l} token={token} aoMudar={atualizar} />)
        )}
      </section>
    </div>
  );
}

function CartaoLead({ lead, token, aoMudar }: { lead: LeadRepresentante; token: string; aoMudar: () => Promise<void> }) {
  const [abrindo, setAbrindo] = useState(false);
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  function confirmar() {
    setErro(null);
    const n = paraNumero(valor);
    if (!Number.isFinite(n) || n <= 0) {
      setErro("Escreva o valor da venda.");
      return;
    }
    iniciar(async () => {
      const r = await registrarVendaRepresentante(token, lead.id, n);
      if (!r.ok) {
        setErro(r.mensagem);
        return;
      }
      setAbrindo(false);
      await aoMudar();
    });
  }

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-base font-semibold text-neutral-900">{lead.nome}</p>
          <p className="text-sm text-neutral-500">
            {formatarTelefone(lead.telefone)} · {dataCurta(lead.criado_em)}
          </p>
        </div>
        {lead.vendido ? (
          <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-700">
            Vendido {dinheiro(lead.valor)}
          </span>
        ) : (
          !abrindo && (
            <button
              type="button"
              onClick={() => setAbrindo(true)}
              className="shrink-0 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white"
            >
              Vendi
            </button>
          )
        )}
      </div>
      {abrindo && !lead.vendido && (
        <div className="mt-3 space-y-2 border-t border-neutral-100 pt-3">
          <label className="block text-sm font-medium text-neutral-700">Valor da venda (R$)</label>
          <input className={campo} value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="Ex.: 12.500" autoFocus />
          {erro && <p className="text-sm font-medium text-red-600">{erro}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={confirmar}
              disabled={pendente}
              className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-base font-semibold text-white disabled:opacity-60"
            >
              {pendente ? "Salvando..." : "Confirmar venda"}
            </button>
            <button
              type="button"
              onClick={() => {
                setAbrindo(false);
                setErro(null);
              }}
              className="rounded-xl border border-neutral-300 px-4 py-3 text-base text-neutral-700"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
