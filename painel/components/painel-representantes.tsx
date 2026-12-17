"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  alternarRepresentante,
  arquivarRepresentante,
  criarRepresentante,
  gerarNovoLinkRepresentante,
} from "@/lib/representantes/actions";
import { abrirWhatsApp } from "@/lib/whatsapp";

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
};

function dinheiro(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function telefoneBR(t: string | null) {
  if (!t) return "";
  const d = t.replace(/\D/g, "").replace(/^55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t;
}

function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? (p[p.length - 1][0] ?? "") : "")).toUpperCase();
}

function dinheiroCurto(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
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
  const [maisAberto, setMaisAberto] = useState<string | null>(null);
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
    if (!rep.whatsapp) {
      setErro("Esse representante está sem WhatsApp cadastrado.");
      return;
    }
    // Abre só o que está escolhido em Meu Perfil (aplicativo ou navegador), igual ao resto do CRM.
    abrirWhatsApp(rep.whatsapp, texto);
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
            <div
              key={r.id}
              role="link"
              tabIndex={0}
              onClick={() => router.push(`/representantes/${r.id}`)}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) router.push(`/representantes/${r.id}`);
              }}
              className={`group cursor-pointer overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-lg ${r.ativo ? "border-neutral-200" : "border-neutral-200 opacity-80"}`}
            >
              <div className={`h-1.5 ${r.ativo ? "bg-gradient-to-r from-blue-600 to-blue-400" : "bg-neutral-300"}`} />
              <div className="p-5">
                {/* Identificação */}
                <div className="flex items-center gap-4">
                  <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-lg font-bold text-white shadow-sm ${r.ativo ? "bg-gradient-to-br from-blue-600 to-blue-500" : "bg-neutral-400"}`}>
                    {iniciais(r.nome)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-xl font-bold leading-tight text-neutral-900">{r.nome}</p>
                    <p className="mt-0.5 text-sm text-neutral-500">{r.whatsapp ? telefoneBR(r.whatsapp) : "Sem WhatsApp cadastrado"}</p>
                  </div>
                  <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${r.ativo ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-neutral-500"}`}>
                    <span className={`h-2 w-2 rounded-full ${r.ativo ? "bg-emerald-500" : "bg-neutral-400"}`} />
                    {r.ativo ? "Ativo" : "Desativado"}
                  </span>
                </div>

                {/* Números */}
                <div className="mt-5 grid grid-cols-4 gap-2">
                  <div className="rounded-xl bg-neutral-50 px-2 py-3 text-center">
                    <p className="text-2xl font-extrabold leading-none text-neutral-900">{r.leads}</p>
                    <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Leads</p>
                  </div>
                  <div className="rounded-xl bg-amber-50 px-2 py-3 text-center">
                    <p className="text-2xl font-extrabold leading-none text-amber-600">{r.propostas}</p>
                    <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700">Propostas</p>
                  </div>
                  <div className="rounded-xl bg-emerald-50 px-2 py-3 text-center">
                    <p className="text-2xl font-extrabold leading-none text-emerald-600">{r.vendas}</p>
                    <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Vendas</p>
                  </div>
                  <div className="rounded-xl bg-blue-50 px-2 py-3 text-center">
                    <p className="break-words text-base font-extrabold leading-6 text-blue-700">{dinheiroCurto(r.valor)}</p>
                    <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-blue-700">Vendido</p>
                  </div>
                </div>

                {/* Ações (não abrem o cartão) */}
                <div className="mt-5 border-t border-neutral-100 pt-4" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => mandarWhatsApp(r)} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700">
                      Mandar link no WhatsApp
                    </button>
                    <button type="button" onClick={() => copiar(r)} className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">
                      {copiado === r.id ? "Link copiado!" : "Copiar link"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMaisAberto(maisAberto === r.id ? null : r.id)}
                      className="ml-auto rounded-lg px-3 py-2 text-sm font-semibold text-neutral-500 hover:bg-neutral-100"
                      aria-expanded={maisAberto === r.id}
                    >
                      Mais {maisAberto === r.id ? "▲" : "▼"}
                    </button>
                  </div>
                  {maisAberto === r.id && (
                    <div className="mt-3 flex flex-wrap gap-2 rounded-xl bg-neutral-50 p-3">
                      <a href={`/representante/${r.token}`} target="_blank" rel="noreferrer" className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
                        Ver como ele vê
                      </a>
                      <button type="button" disabled={pendente} onClick={() => executar(() => alternarRepresentante(r.id, !r.ativo))} className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
                        {r.ativo ? "Desativar link" : "Reativar link"}
                      </button>
                      <button
                        type="button"
                        disabled={pendente}
                        onClick={() => {
                          if (confirm("Gerar um novo link? O link antigo deixa de funcionar na hora e você precisa mandar o novo. Os leads dele continuam.")) {
                            executar(() => gerarNovoLinkRepresentante(r.id));
                          }
                        }}
                        className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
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
                        className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50"
                      >
                        Remover
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
