"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  alternarRepresentante,
  arquivarRepresentante,
  criarRepresentante,
  gerarNovoLinkRepresentante,
} from "@/lib/representantes/actions";

export type LinhaRepresentante = {
  id: string;
  nome: string;
  whatsapp: string | null;
  token: string;
  ativo: boolean;
  leads: number;
  vendas: number;
  valor: number;
};

function dinheiro(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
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

  const campo = "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none";

  return (
    <div className="space-y-6">
      <form onSubmit={cadastrar} className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-neutral-800">Cadastrar representante</h2>
        <p className="mt-1 text-xs text-neutral-500">
          Cada representante recebe um link próprio. Pelo link ele cadastra lead (nome, WhatsApp, de onde veio e observação) e registra a venda, direto no celular, sem senha.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do representante" />
          <input className={campo} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="WhatsApp (opcional)" inputMode="tel" />
          <button type="submit" disabled={pendente} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            Cadastrar
          </button>
        </div>
        {erro && <p className="mt-2 text-sm font-medium text-red-600">{erro}</p>}
      </form>

      {representantes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 bg-white px-5 py-10 text-center text-sm text-neutral-500">
          Nenhum representante cadastrado ainda.
        </p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {representantes.map((r) => (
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

              <div className="mt-3 grid grid-cols-3 divide-x divide-neutral-100 rounded-lg bg-neutral-50 py-2 text-center">
                <div>
                  <p className="text-lg font-semibold text-neutral-900">{r.leads}</p>
                  <p className="text-xs text-neutral-500">leads</p>
                </div>
                <div>
                  <p className="text-lg font-semibold text-neutral-900">{r.vendas}</p>
                  <p className="text-xs text-neutral-500">vendas</p>
                </div>
                <div>
                  <p className="text-sm font-semibold leading-7 text-neutral-900">{dinheiro(r.valor)}</p>
                  <p className="text-xs text-neutral-500">vendido</p>
                </div>
              </div>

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
