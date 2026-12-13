"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlternarStatusOrgButton } from "@/components/alternar-status-org-button";
import { CopiarLinkLoginButton } from "@/components/copiar-link-login-button";
import { IconeBusca, IconeCasa, IconeEmpresa, IconeX } from "@/components/icons";
import { calcularStatusCobranca } from "@/lib/cobranca";
import { diasDesde } from "@/lib/datas";
import { removerAcento } from "@/lib/texto";

export type EmpresaLinha = {
  id: string;
  nome: string;
  status: string;
  publico: string;
  criado_em: string;
  admin_nome: string | null;
  admin_email: string | null;
  ultima_atividade_em: string | null;
  dia_vencimento: number | null;
  mensalidade_valor: number | null;
  ultimo_pagamento_em: string | null;
  total_usuarios: number;
  total_leads: number;
};

type FiltroStatus = "todas" | "ativo" | "suspenso";
type FiltroPublico = "todos" | "imobiliario" | "servico";
type Ordem = "recentes" | "nome" | "usuarios" | "leads" | "atividade" | "parados";

const ORDENS: { valor: Ordem; rotulo: string }[] = [
  { valor: "recentes", rotulo: "Mais recentes" },
  { valor: "nome", rotulo: "Nome (A–Z)" },
  { valor: "usuarios", rotulo: "Mais usuários" },
  { valor: "leads", rotulo: "Mais leads" },
  { valor: "atividade", rotulo: "Usou mais recentemente" },
  { valor: "parados", rotulo: "Parados há mais tempo" },
];

function formatarData(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[1][0]).toUpperCase();
}

// Número grande do resumo (mais destaque que o StatCell comum): rótulo pequeno + número em negrito.
function Numero({
  label,
  value,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
}) {
  return (
    <div className="min-w-fit flex-1 px-4 py-2.5">
      <p className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{label}</p>
      <p className="mt-0.5 text-2xl font-black leading-none tabular-nums text-neutral-900">{value}</p>
      {sub && <p className="mt-1 whitespace-nowrap text-[10px] leading-none text-neutral-400">{sub}</p>}
    </div>
  );
}

// Segmento de filtro: botões lado a lado dentro de um único cartão (padrão premium do painel).
function Segmentos<T extends string>({
  rotulo,
  valor,
  opcoes,
  onChange,
}: {
  rotulo: string;
  valor: T;
  opcoes: { valor: T; rotulo: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-col justify-center gap-1 px-3 py-2">
      <span className="text-[10px] font-medium text-neutral-500">{rotulo}</span>
      <div className="flex gap-0.5 rounded-lg bg-neutral-100 p-0.5">
        {opcoes.map((o) => (
          <button
            key={o.valor}
            type="button"
            onClick={() => onChange(o.valor)}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${
              valor === o.valor ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500 hover:text-neutral-800"
            }`}
          >
            {o.rotulo}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ListaEmpresas({ empresas }: { empresas: EmpresaLinha[] }) {
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState<FiltroStatus>("todas");
  const [publico, setPublico] = useState<FiltroPublico>("todos");
  const [ordem, setOrdem] = useState<Ordem>("recentes");

  const resumo = useMemo(() => {
    const ativas = empresas.filter((e) => e.status === "ativo").length;
    return {
      total: empresas.length,
      ativas,
      suspensas: empresas.length - ativas,
      imobiliario: empresas.filter((e) => e.publico === "imobiliario").length,
      servico: empresas.filter((e) => e.publico !== "imobiliario").length,
      usuarios: empresas.reduce((s, e) => s + Number(e.total_usuarios ?? 0), 0),
      leads: empresas.reduce((s, e) => s + Number(e.total_leads ?? 0), 0),
      parados: empresas.filter(
        (e) => e.status === "ativo" && (!e.ultima_atividade_em || diasDesde(e.ultima_atividade_em) >= 14)
      ).length,
    };
  }, [empresas]);

  const visiveis = useMemo(() => {
    const termo = removerAcento(busca.trim().toLowerCase());
    const diasParado = (e: EmpresaLinha) => (e.ultima_atividade_em ? diasDesde(e.ultima_atividade_em) : 99999);
    const lista = empresas.filter((e) => {
      if (status !== "todas" && e.status !== status) return false;
      if (publico === "imobiliario" && e.publico !== "imobiliario") return false;
      if (publico === "servico" && e.publico === "imobiliario") return false;
      if (!termo) return true;
      const alvo = removerAcento(`${e.nome} ${e.admin_nome ?? ""} ${e.admin_email ?? ""}`.toLowerCase());
      return alvo.includes(termo);
    });
    const copia = [...lista];
    switch (ordem) {
      case "nome":
        copia.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
        break;
      case "usuarios":
        copia.sort((a, b) => Number(b.total_usuarios) - Number(a.total_usuarios));
        break;
      case "leads":
        copia.sort((a, b) => Number(b.total_leads) - Number(a.total_leads));
        break;
      case "atividade":
        copia.sort((a, b) => diasParado(a) - diasParado(b));
        break;
      case "parados":
        copia.sort((a, b) => diasParado(b) - diasParado(a));
        break;
      default:
        copia.sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1));
    }
    return copia;
  }, [empresas, busca, status, publico, ordem]);

  const filtrando = busca.trim() !== "" || status !== "todas" || publico !== "todos";

  function limpar() {
    setBusca("");
    setStatus("todas");
    setPublico("todos");
  }

  return (
    <div>
      {/* Resumo + busca + filtros ficam FIXOS no topo enquanto a lista rola (Samuel, 12/12/26). */}
      <div className="z-20 -mx-6 space-y-3 bg-[#f4f5f7] px-6 pb-3 pt-2 md:sticky md:top-[var(--page-header-altura,64px)]">
      {/* Resumo: um cartão único com as estatísticas separadas por linhas finas, em destaque. */}
      <div className="flex flex-wrap divide-x divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 border-t-[3px] border-t-blue-600 bg-white shadow-md">
        <Numero label="Empresas" value={resumo.total} />
        <Numero label="Ativas" value={<span className="text-green-600">{resumo.ativas}</span>} />
        <Numero
          label="Suspensas"
          value={<span className={resumo.suspensas > 0 ? "text-red-600" : ""}>{resumo.suspensas}</span>}
        />
        <Numero label="Imobiliário" value={resumo.imobiliario} />
        <Numero label="Serviço/Mentoria" value={resumo.servico} />
        <Numero label="Usuários" value={resumo.usuarios.toLocaleString("pt-BR")} />
        <Numero label="Leads ativos" value={resumo.leads.toLocaleString("pt-BR")} />
        <Numero
          label="Sem uso 14+ dias"
          value={<span className={resumo.parados > 0 ? "text-amber-600" : ""}>{resumo.parados}</span>}
          sub="só empresas ativas"
        />
      </div>

      {/* Busca e filtros: outro cartão único. */}
      <div className="flex flex-wrap items-stretch divide-x divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-md">
        <div className="flex min-w-[240px] flex-1 flex-col justify-center gap-0.5 px-4 py-2">
          <label htmlFor="busca-empresa" className="text-[10px] font-medium text-neutral-500">
            Buscar cliente
          </label>
          <div className="flex items-center gap-2">
            <IconeBusca className="h-4 w-4 shrink-0 text-neutral-400" />
            <input
              id="busca-empresa"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Nome da empresa, responsável ou e-mail"
              className="w-full border-0 bg-transparent p-0 text-sm text-neutral-900 outline-none placeholder:text-neutral-400 focus:ring-0"
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca("")}
                title="Limpar busca"
                className="text-neutral-400 hover:text-neutral-700"
              >
                <IconeX className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        <Segmentos
          rotulo="Situação"
          valor={status}
          onChange={setStatus}
          opcoes={[
            { valor: "todas", rotulo: "Todas" },
            { valor: "ativo", rotulo: "Ativas" },
            { valor: "suspenso", rotulo: "Suspensas" },
          ]}
        />
        <Segmentos
          rotulo="Tipo"
          valor={publico}
          onChange={setPublico}
          opcoes={[
            { valor: "todos", rotulo: "Todos" },
            { valor: "imobiliario", rotulo: "Imobiliário" },
            { valor: "servico", rotulo: "Serviço" },
          ]}
        />
        <div className="flex flex-col justify-center gap-0.5 px-3 py-2">
          <label htmlFor="ordem-empresa" className="text-[10px] font-medium text-neutral-500">
            Ordenar por
          </label>
          <select
            id="ordem-empresa"
            value={ordem}
            onChange={(e) => setOrdem(e.target.value as Ordem)}
            className="cursor-pointer border-0 bg-transparent p-0 pr-4 text-sm font-medium text-neutral-800 outline-none focus:ring-0"
          >
            {ORDENS.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.rotulo}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between px-1 text-xs text-neutral-500">
        <span>
          {filtrando ? (
            <>
              Mostrando <b className="text-neutral-800">{visiveis.length}</b> de {empresas.length} empresas
            </>
          ) : (
            <>
              <b className="text-neutral-800">{empresas.length}</b> empresas
            </>
          )}
        </span>
        {filtrando && (
          <button type="button" onClick={limpar} className="font-medium text-blue-600 hover:text-blue-700">
            Limpar filtros
          </button>
        )}
      </div>
      </div>

      {visiveis.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-300 bg-white px-4 py-12 text-center">
          <p className="text-sm font-medium text-neutral-700">
            {empresas.length === 0 ? "Nenhuma empresa cadastrada ainda" : "Nenhuma empresa encontrada"}
          </p>
          {filtrando && (
            <button type="button" onClick={limpar} className="mt-2 text-sm font-medium text-blue-600 hover:text-blue-700">
              Limpar filtros
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5 pt-1">
          {visiveis.map((e) => {
            const imob = e.publico === "imobiliario";
            const ativa = e.status === "ativo";
            const dias = e.ultima_atividade_em ? diasDesde(e.ultima_atividade_em) : null;
            const corAtividade =
              dias === null ? "bg-neutral-300" : dias <= 2 ? "bg-green-500" : dias < 14 ? "bg-amber-400" : "bg-red-500";
            const textoAtividade =
              dias === null
                ? "Nenhuma atividade ainda"
                : dias === 0
                  ? "Ativo hoje"
                  : dias === 1
                    ? "Ativo ontem"
                    : `Ativo há ${dias} dias`;
            const cobranca = calcularStatusCobranca(e.dia_vencimento, e.ultimo_pagamento_em);
            const corCobranca = !cobranca
              ? ""
              : cobranca.cor === "verde"
                ? "text-green-700"
                : cobranca.cor === "ambar"
                  ? "text-amber-600"
                  : cobranca.cor === "vermelho"
                    ? "font-semibold text-red-600"
                    : "text-neutral-500";

            return (
              <div
                key={e.id}
                className={`group flex flex-col gap-3 rounded-xl border bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md md:flex-row md:items-center md:gap-4 ${
                  ativa ? "border-neutral-200" : "border-red-200 bg-red-50/30"
                }`}
              >
                <Link href={`/empresas/${e.id}`} className="flex min-w-0 flex-1 items-center gap-3.5">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
                      imob ? "bg-violet-100 text-violet-700" : "bg-sky-100 text-sky-700"
                    } ${ativa ? "" : "opacity-60"}`}
                  >
                    {iniciais(e.nome)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <span className="truncate text-[15px] font-semibold text-neutral-900 group-hover:text-blue-700">
                        {e.nome}
                      </span>
                      <span
                        className={`flex items-center gap-1 text-xs font-medium ${ativa ? "text-green-600" : "text-red-600"}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${ativa ? "bg-green-500" : "bg-red-500"}`} />
                        {ativa ? "Ativo" : "Suspenso"}
                      </span>
                    </div>
                    <p className="truncate text-sm text-neutral-500">
                      {e.admin_nome ?? "Sem admin"}
                      {e.admin_email ? ` · ${e.admin_email}` : ""}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-neutral-400">
                      {imob ? <IconeCasa className="h-3 w-3" /> : <IconeEmpresa className="h-3 w-3" />}
                      <span>{imob ? "Imobiliário" : "Serviço/Mentoria/Consultoria"}</span>
                      <span>·</span>
                      <span>Cliente desde {formatarData(e.criado_em)}</span>
                    </p>
                  </div>
                </Link>

                {/* Números do cliente: usuários, leads, atividade e mensalidade. */}
                <div className="flex shrink-0 divide-x divide-neutral-100 rounded-lg border border-neutral-100 bg-neutral-50/60 md:min-w-[400px]">
                  <div className="flex-1 px-3 py-1.5 text-center">
                    <p className="text-[10px] text-neutral-500">Usuários</p>
                    <p className="text-base font-bold leading-tight text-neutral-900">{Number(e.total_usuarios)}</p>
                  </div>
                  <div className="flex-1 px-3 py-1.5 text-center">
                    <p className="text-[10px] text-neutral-500">Leads</p>
                    <p className="text-base font-bold leading-tight text-neutral-900">
                      {Number(e.total_leads).toLocaleString("pt-BR")}
                    </p>
                  </div>
                  <div className="flex-[1.6] px-3 py-1.5">
                    <p className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-neutral-700">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${corAtividade}`} />
                      <span className={dias !== null && dias >= 14 ? "text-red-600" : ""}>{textoAtividade}</span>
                    </p>
                    <p className={`mt-0.5 whitespace-nowrap text-xs ${cobranca ? corCobranca : "text-neutral-400"}`}>
                      {cobranca ? `Mensalidade: ${cobranca.rotulo}` : "Sem mensalidade"}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {e.admin_email && (
                    <a
                      href={`/login?trocar=1&email=${encodeURIComponent(e.admin_email)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Abrir o login de ${e.nome} em uma nova aba`}
                      className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"
                    >
                      Abrir CRM ↗
                    </a>
                  )}
                  <CopiarLinkLoginButton />
                  <AlternarStatusOrgButton orgId={e.id} status={e.status} nome={e.nome} />
                  <Link href={`/empresas/${e.id}`} title="Abrir empresa" className="px-1 text-lg text-neutral-300 hover:text-neutral-600">
                    ›
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
