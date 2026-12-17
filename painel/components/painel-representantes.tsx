"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  alternarRepresentante,
  arquivarRepresentante,
  criarRepresentante,
  gerarNovoLinkRepresentante,
} from "@/lib/representantes/actions";

export type LeadDoRepresentante = {
  id: string;
  nome: string;
  telefone: string | null;
  cadastro: string;
  etapa: string;
  vendido: boolean;
  proposta: boolean;
  valor: number | null;
  dataValor: string | null;
  veioDe: string | null;
};

export type LinhaRepresentante = {
  id: string;
  nome: string;
  whatsapp: string | null;
  token: string;
  ativo: boolean;
  leads: number;
  propostas: number;
  vendas: number;
  valor: number;
  listaLeads: LeadDoRepresentante[];
};

function dinheiro(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const FUSO = "America/Sao_Paulo";
const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO });
function telefoneBR(t: string | null) {
  if (!t) return "";
  const d = t.replace(/\D/g, "").replace(/^55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t;
}

function ListaDeLeads({ leads }: { leads: LeadDoRepresentante[] }) {
  const [filtro, setFiltro] = useState<"todos" | "sem" | "propostas" | "vendidos">("todos");
  const [busca, setBusca] = useState("");
  const termo = busca.trim().toLowerCase();
  const digitos = termo.replace(/\D/g, "");
  const visiveis = leads.filter((l) => {
    if (filtro === "sem" && (l.vendido || l.proposta)) return false;
    if (filtro === "propostas" && !l.proposta) return false;
    if (filtro === "vendidos" && !l.vendido) return false;
    if (!termo) return true;
    return l.nome.toLowerCase().includes(termo) || (digitos.length >= 3 && (l.telefone ?? "").includes(digitos));
  });
  const chip = (ativo: boolean) =>
    `shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium ${ativo ? "bg-blue-600 text-white" : "bg-neutral-100 text-neutral-600"}`;
  return (
    <div className="mt-3 space-y-3 border-t border-neutral-100 pt-3">
      <input
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder="Buscar lead por nome ou WhatsApp"
        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
      />
      <div className="flex gap-1.5 overflow-x-auto">
        <button type="button" className={chip(filtro === "todos")} onClick={() => setFiltro("todos")}>Todos</button>
        <button type="button" className={chip(filtro === "sem")} onClick={() => setFiltro("sem")}>Sem proposta</button>
        <button type="button" className={chip(filtro === "propostas")} onClick={() => setFiltro("propostas")}>Propostas</button>
        <button type="button" className={chip(filtro === "vendidos")} onClick={() => setFiltro("vendidos")}>Vendidos</button>
      </div>
      {visiveis.length === 0 ? (
        <p className="py-4 text-center text-sm text-neutral-400">Nenhum lead.</p>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {visiveis.map((l) => (
            <li key={l.id} className="py-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <a href={`/leads/${l.id}`} className="break-words text-sm font-semibold text-neutral-900 hover:underline">{l.nome}</a>
                  <p className="text-xs text-neutral-500">{telefoneBR(l.telefone)}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    l.vendido ? "bg-emerald-50 text-emerald-700" : l.proposta ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700"
                  }`}
                >
                  {l.vendido ? "Vendido" : l.proposta ? "Proposta" : "Lead"}
                </span>
              </div>
              <p className="mt-1 text-xs text-neutral-500">
                Cadastrado em {dataBR(l.cadastro)}
                {l.veioDe ? ` · ${l.veioDe}` : ""}
                {l.valor !== null ? (
                  <span className={`font-semibold ${l.vendido ? "text-emerald-700" : "text-amber-700"}`}>
                    {" · "}
                    {dinheiro(l.valor)}
                    {l.dataValor ? ` em ${dataBR(l.dataValor)}` : ""}
                  </span>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function linkDe(token: string) {
  return `${window.location.origin}/representante/${token}`;
}

export function PainelRepresentantes({ representantes }: { representantes: LinhaRepresentante[] }) {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const [aberto, setAberto] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<"todos" | "ativos" | "desativados">("todos");
  const [ordem, setOrdem] = useState<"nome" | "leads" | "vendas" | "valor">("nome");

  function cadastrar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    iniciar(async () => {
      const r = await criarRepresentante(nome, whatsapp);
      if (r.erro) {
        setErro(r.erro);
        return;
      }
      setNome("");
      setWhatsapp("");
      router.refresh();
    });
  }

  function executar(fn: () => Promise<{ erro: string | null }>) {
    setErro(null);
    iniciar(async () => {
      const r = await fn();
      if (r.erro) setErro(r.erro);
      else router.refresh();
    });
  }

  async function copiar(rep: LinhaRepresentante) {
    await navigator.clipboard.writeText(linkDe(rep.token));
    setCopiado(rep.id);
    setTimeout(() => setCopiado(null), 2000);
  }

  function mandarWhatsApp(rep: LinhaRepresentante) {
    const texto = `Oi, ${rep.nome.split(" ")[0]}! Esse é o seu link pra cadastrar seus leads e registrar suas vendas direto no celular:\n\n${linkDe(rep.token)}\n\nSalve nos favoritos ou adicione à tela inicial.`;
    const tel = rep.whatsapp ? rep.whatsapp.replace(/\D/g, "") : "";
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(texto)}`, "_blank");
  }

  const termo = busca.trim().toLowerCase();
  const visiveis = representantes
    .filter((r) => (situacao === "todos" ? true : situacao === "ativos" ? r.ativo : !r.ativo))
    .filter((r) => !termo || r.nome.toLowerCase().includes(termo) || (r.whatsapp ?? "").replace(/\D/g, "").includes(termo.replace(/\D/g, "") || "§"))
    .sort((a, b) => (ordem === "nome" ? a.nome.localeCompare(b.nome, "pt-BR") : b[ordem] - a[ordem]));
  const totalAtivos = representantes.filter((r) => r.ativo).length;
  const chip = (ativo: boolean) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium transition ${ativo ? "bg-blue-600 text-white shadow-sm" : "text-neutral-600 hover:bg-neutral-100"}`;

  const campo = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none";

  return (
    <div className="space-y-6">
      <form onSubmit={cadastrar} className="md:sticky top-[var(--page-header-altura,0px)] z-20 rounded-xl border border-blue-200 border-t-4 border-t-blue-600 bg-white p-5 shadow-md">
        <h2 className="text-lg font-bold text-neutral-900">Cadastrar representante</h2>
        <p className="mt-1 text-sm text-neutral-500">
          Cada representante recebe um link próprio e, pelo celular, sem senha, cadastra lead e registra venda, inclusive com data antiga.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-[1.3fr_1fr_auto]">
          <input className="w-full rounded-lg border border-neutral-300 bg-white px-4 py-3 text-base focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do representante" />
          <input className="w-full rounded-lg border border-neutral-300 bg-white px-4 py-3 text-base focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="WhatsApp com DDD (obrigatório)" inputMode="tel" required />
          <button type="submit" disabled={pendente || !nome.trim() || !whatsapp.trim()} className="rounded-lg bg-blue-600 px-7 py-3 text-base font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50">
            {pendente ? "Cadastrando..." : "+ Cadastrar"}
          </button>
        </div>
        {erro && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{erro}</p>}
      </form>

      {representantes.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm">
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome ou WhatsApp"
            className="min-w-[200px] flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
          />
          <div className="inline-flex gap-1 rounded-xl border border-neutral-200 p-1">
            <button type="button" onClick={() => setSituacao("todos")} className={chip(situacao === "todos")}>Todos</button>
            <button type="button" onClick={() => setSituacao("ativos")} className={chip(situacao === "ativos")}>Ativos</button>
            <button type="button" onClick={() => setSituacao("desativados")} className={chip(situacao === "desativados")}>Desativados</button>
          </div>
          <div className="inline-flex gap-1 rounded-xl border border-neutral-200 p-1">
            <button type="button" onClick={() => setOrdem("nome")} className={chip(ordem === "nome")}>A–Z</button>
            <button type="button" onClick={() => setOrdem("leads")} className={chip(ordem === "leads")}>Mais leads</button>
            <button type="button" onClick={() => setOrdem("vendas")} className={chip(ordem === "vendas")}>Mais vendas</button>
            <button type="button" onClick={() => setOrdem("valor")} className={chip(ordem === "valor")}>Maior valor</button>
          </div>
          <div className="ml-auto flex items-baseline gap-2 rounded-xl bg-blue-50 px-4 py-2 text-blue-700">
            <span className="text-3xl font-extrabold leading-none">{visiveis.length}</span>
            <span className="text-sm font-semibold">
              {visiveis.length === representantes.length ? (representantes.length === 1 ? "representante" : "representantes") : `de ${representantes.length} representantes`}
            </span>
          </div>
        </div>
      )}

      {representantes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 bg-white px-5 py-10 text-center text-sm text-neutral-500">
          Nenhum representante cadastrado ainda.
        </p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {visiveis.length === 0 && <p className="rounded-xl border border-dashed border-neutral-300 bg-white px-5 py-8 text-center text-sm text-neutral-500 lg:col-span-2">Nenhum representante com esses filtros.</p>}
          {visiveis.map((r) => (
            <div key={r.id} className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words text-base font-semibold text-neutral-900">{r.nome}</p>
                  <p className="text-xs text-neutral-500">{r.whatsapp ? `WhatsApp ${r.whatsapp}` : "Sem WhatsApp cadastrado"}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${r.ativo ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-neutral-500"}`}>
                  {r.ativo ? "Link ativo" : "Link desativado"}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-4 divide-x divide-neutral-100 rounded-lg bg-neutral-50 py-2 text-center">
                <div>
                  <p className="text-lg font-semibold text-neutral-900">{r.leads}</p>
                  <p className="text-xs text-neutral-500">leads</p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-neutral-900">{r.propostas}</p>
                  <p className="text-xs text-neutral-500">propostas</p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-neutral-900">{r.vendas}</p>
                  <p className="text-xs text-neutral-500">vendas</p>
                </div>
                <div>
                  <p className="text-xs font-semibold leading-7 text-neutral-900">{dinheiro(r.valor)}</p>
                  <p className="text-xs text-neutral-500">vendido</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAberto(aberto === r.id ? null : r.id)}
                className="mt-3 flex w-full items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700"
              >
                <span>{aberto === r.id ? "Esconder leads" : `Ver leads (${r.listaLeads.length})`}</span>
                <span aria-hidden>{aberto === r.id ? "▲" : "▼"}</span>
              </button>
              {aberto === r.id && <ListaDeLeads leads={r.listaLeads} />}

              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => copiar(r)} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-800">
                  {copiado === r.id ? "Link copiado!" : "Copiar link"}
                </button>
                <button type="button" onClick={() => mandarWhatsApp(r)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white">
                  Mandar no WhatsApp
                </button>
                <a href={`/representante/${r.token}`} target="_blank" rel="noreferrer" className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-800">
                  Ver como ele vê
                </a>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-xs">
                <button type="button" disabled={pendente} onClick={() => executar(() => alternarRepresentante(r.id, !r.ativo))} className="text-neutral-600 underline">
                  {r.ativo ? "Desativar link" : "Reativar link"}
                </button>
                <button
                  type="button"
                  disabled={pendente}
                  onClick={() => {
                    if (confirm("Gerar um novo link? O link antigo deixa de funcionar na hora e você precisa mandar o novo.")) {
                      executar(() => gerarNovoLinkRepresentante(r.id));
                    }
                  }}
                  className="text-neutral-600 underline"
                >
                  Gerar novo link
                </button>
                <button
                  type="button"
                  disabled={pendente}
                  onClick={() => {
                    if (confirm("Remover esse representante? Os leads e vendas dele continuam no CRM.")) {
                      executar(() => arquivarRepresentante(r.id));
                    }
                  }}
                  className="text-red-600 underline"
                >
                  Remover
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
