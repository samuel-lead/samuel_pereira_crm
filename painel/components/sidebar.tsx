"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { AvatarUsuario } from "@/components/avatar-usuario";
import { ThemeToggle } from "@/components/theme-toggle";
import { ORG_ID_VEEND_DANILO, ORG_ID_SAMUEL } from "@/lib/scripts-sdr";
import { IconeFunil, IconeAtividade, IconeMetricas, IconeUsuarios, IconeConfig, IconeAlvo, IconeMoeda, IconeEstrela, IconeClientePagante, IconeLixeira, IconeCasa, IconeFoguete, IconeIma, IconeCalendario, IconeX } from "@/components/icons";

type ItemMenu = {
  href: string;
  label: string;
  Icone: (props: React.SVGProps<SVGSVGElement>) => React.ReactElement;
  pagina: string;
  somenteImobiliario?: boolean;
  somenteMentoria?: boolean;
  // Só pra empresa do mercado de gôndolas (orgs.mercado_gondolas, ":gond").
  somenteGondolas?: boolean;
  // Esconde da empresa do mercado de gôndolas (Inove).
  semGondolas?: boolean;
  // Aparece pra todo mundo da empresa (SDR/Closer também), sem depender de
  // admin nem das páginas liberadas por usuário.
  paraTodos?: boolean;
  // Só aparece pra essas empresas (ids) — ex.: Farm, por enquanto só do Samuel.
  somenteOrgs?: string[];
};

const GRUPOS: { titulo: string; itens: ItemMenu[] }[] = [
  {
    // Sem título — fica isolado, em destaque, antes do resto do menu
    // (Samuel pediu pra virar a primeira coisa que a pessoa vê).
    titulo: "",
    itens: [
      { href: "/dashboard", label: "Visão geral", Icone: IconeMetricas, pagina: "metricas" },
      // Histórico da planilha de pedidos (Inove Gôndolas). Só admin.
      { href: "/dashboard/historico", label: "Histórico de vendas", Icone: IconeCalendario, pagina: "admin", somenteGondolas: true },
      // Relatório de leads de tráfego (origem até reunião e venda). Só admin;
      // Samuel (03/12/26): só no CRM do Danilo (Veend). Nenhuma outra empresa vê.
      { href: "/dashboard/trafego", label: "Leads de tráfego", Icone: IconeAlvo, pagina: "admin", somenteMentoria: true, semGondolas: true, paraTodos: true, somenteOrgs: [ORG_ID_VEEND_DANILO] },
    ],
  },
  {
    titulo: "Funil",
    itens: [
      { href: "/leads", label: "Pré-vendas", Icone: IconeFunil, pagina: "funil" },
      { href: "/reunioes", label: "Vendas", Icone: IconeMoeda, pagina: "reunioes" },
      { href: "/leads/vendas", label: "Clientes", Icone: IconeClientePagante, pagina: "funil" },
      // Farming (13/12/26): saiu do menu e voltou a ser coluna da Base de leads. Se precisar do funil
      // de volta: item { href: "/farming", ..., somenteOrgs: [ORG_ID_SAMUEL] } + trocar o redirect de app/(app)/farming/page.tsx.
      { href: "/leads/base", label: "Base de leads", Icone: IconeAlvo, pagina: "funil" },
    ],
  },
  {
    titulo: "Gestão",
    itens: [
      // Representantes (Samuel, 17/12/26): quem manda lead e venda pelo link no celular. Só Inove Gôndolas. Primeiro item do grupo Gestão (pedido dele).
      { href: "/representantes", label: "Representantes", Icone: IconeUsuarios, pagina: "admin", somenteGondolas: true },
      // Sucesso do Cliente (Samuel, 15/12/26): Onboarding, Acompanhamento, Renovação e Embaixador.
      // Por enquanto só no CRM do Samuel, só admin. Primeiro item do grupo Gestão.
      { href: "/sucesso-do-cliente", label: "Sucesso do Cliente", Icone: IconeEstrela, pagina: "admin", somenteMentoria: true, somenteOrgs: [ORG_ID_SAMUEL] },
      { href: "/rotina", label: "Minha rotina", Icone: IconeCalendario, pagina: "admin", somenteMentoria: true },
      { href: "/atividades", label: "Atividades", Icone: IconeAtividade, pagina: "atividades" },
      { href: "/imoveis", label: "Imóveis", Icone: IconeCasa, pagina: "imoveis", somenteImobiliario: true },
      { href: "https://bankerbr.com.br/inicio", label: "Banker", Icone: IconeFoguete, pagina: "cartas_contempladas", somenteImobiliario: true },
      { href: "/bonus-sdr", label: "Bônus SDR", Icone: IconeEstrela, pagina: "admin" },
    ],
  },
  {
    titulo: "Admin",
    itens: [
      { href: "/configuracoes", label: "Configurações", Icone: IconeConfig, pagina: "admin" },
      { href: "/usuarios", label: "Usuários", Icone: IconeUsuarios, pagina: "admin" },
      { href: "/iscas", label: "Captura de leads", Icone: IconeIma, pagina: "admin" },
      { href: "/leads/excluidos", label: "Excluídos", Icone: IconeLixeira, pagina: "admin" },
    ],
  },
];

export function Sidebar({
  isAdmin = true,
  paginasPermitidas = [],
  nomeUsuario = "",
  fotoUsuario = null,
  cargo = "Membro",
  funcao = null,
  publicoOrg = "mentoria",
  paginasOcultas = [],
  capturaLeads = false,
  ehGerente = false,
  orgId = "",
  abertoMobile = false,
  onFecharMobile,
}: {
  isAdmin?: boolean;
  paginasPermitidas?: string[];
  nomeUsuario?: string;
  fotoUsuario?: string | null;
  cargo?: string;
  funcao?: string | null;
  publicoOrg?: string;
  paginasOcultas?: string[];
  // Empresa imobiliária liberada pra ter "Captura de leads" (orgs.captura_leads).
  capturaLeads?: boolean;
  // Gerente de equipe: vê "Configurações" (só as Origens).
  ehGerente?: boolean;
  orgId?: string;
  abertoMobile?: boolean;
  onFecharMobile?: () => void;
}) {
  const pathname = usePathname();
  const [colapsado, setColapsado] = useState(false);
  const gruposVisiveis = GRUPOS.map((grupo) => ({
    ...grupo,
    itens: grupo.itens.filter((item) => {
      // Imóveis é exclusivo do público imobiliário — vale pra admin
      // também, diferente do resto (que admin sempre vê tudo).
      if (item.somenteOrgs && !item.somenteOrgs.includes(orgId)) return false;
      if (item.somenteImobiliario && publicoOrg !== "imobiliario") return false;
      if (item.somenteMentoria && publicoOrg === "imobiliario") return false;
      if (item.somenteGondolas && !publicoOrg.split(":").includes("gond")) return false;
      if (item.semGondolas && publicoOrg.split(":").includes("gond")) return false;
      // Captura de leads: agora em todas as empresas (Samuel, 02/12/26). No
      // imobiliário até o corretor vê (cada um cria os formulários dele).
      // Bônus SDR não existe no imobiliário — vale pra admin também.
      if (item.href === "/bonus-sdr" && publicoOrg === "imobiliario") return false;
      // Banker fora do menu de todo CRM imobiliário, por enquanto (Samuel, 12/12/26).
      // Pra voltar: apagar essa linha (o item e a permissão "Banker" continuam cadastrados).
      if (item.pagina === "cartas_contempladas") return false;
      // Páginas que a empresa escondeu (orgs.paginas_ocultas) — vale pra admin.
      if (paginasOcultas.includes(item.href)) return false;
      if (isAdmin) return true;
      if (item.paraTodos) return true;
      if (item.href === "/iscas" && publicoOrg.startsWith("imobiliario")) return true;
      if (item.href === "/configuracoes" && ehGerente) return true;
      // Bônus SDR e "Minha rotina" são automáticos pra quem tem função
      // SDR, não dependem das páginas liberadas manualmente — Closer não
      // vê nenhuma das duas.
      if (item.href === "/bonus-sdr" || item.href === "/rotina") return funcao === "sdr";
      return item.pagina !== "admin" && paginasPermitidas.includes(item.pagina);
    }),
  })).filter((grupo) => grupo.itens.length > 0);

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 flex h-full shrink-0 flex-col rounded-r-2xl bg-slate-900 shadow-lg shadow-slate-900/10 transition-all duration-200 md:static md:rounded-2xl md:transition-none ${
        abertoMobile ? "translate-x-0" : "-translate-x-full md:translate-x-0"
      } ${colapsado ? "w-16" : "w-60"}`}
    >
      <div className="flex items-center justify-between px-3 py-5">
        <Link href="/leads" className="flex min-w-0 items-center gap-2" onClick={onFecharMobile}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563eb] text-sm font-bold text-white shadow-sm">
            MV
          </span>
          {!colapsado && (
            <span className="truncate text-base font-semibold text-white">
              Meu Vendedor
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={onFecharMobile}
          title="Fechar menu"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-800 hover:text-white md:hidden"
        >
          <IconeX className="h-5 w-5" />
        </button>
        {!colapsado && (
          <button
            type="button"
            onClick={() => setColapsado(true)}
            title="Recolher menu"
            className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-800 hover:text-white md:flex"
          >
            «
          </button>
        )}
      </div>

      {colapsado && (
        <div className="hidden px-3 pb-2 md:block">
          <button
            type="button"
            onClick={() => setColapsado(false)}
            title="Expandir menu"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            »
          </button>
        </div>
      )}

      <nav className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3">
        {gruposVisiveis.map((grupo, indiceGrupo) => (
          <div key={grupo.titulo || indiceGrupo} className="space-y-1">
            {!colapsado && grupo.titulo && (
              <p className="px-3 text-xs font-bold uppercase tracking-wider text-slate-400">
                {grupo.titulo}
              </p>
            )}
            {grupo.itens.map(({ href, label: rotuloPadrao, Icone }) => {
              // Inove Gôndolas (Samuel, 26/11/26): sem "Pré-vendas" — é só "Leads".
              const label =
                href === "/leads" && publicoOrg.split(":").includes("gond") ? "Leads" : rotuloPadrao;
              const ativo = pathname === href;
              const classe = `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
                colapsado ? "justify-center" : ""
              } ${
                ativo
                  ? "bg-[#2563eb] text-white shadow-sm"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`;
              // Banker é um site de fora — abre em outra aba em vez de
              // navegar dentro do CRM.
              if (href.startsWith("https://")) {
                return (
                  <a
                    key={href}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={onFecharMobile}
                    title={colapsado ? label : undefined}
                    className={classe}
                  >
                    <Icone className="h-4 w-4 shrink-0" />
                    {!colapsado && label}
                  </a>
                );
              }
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={onFecharMobile}
                  title={colapsado ? label : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
                    colapsado ? "justify-center" : ""
                  } ${
                    ativo
                      ? "bg-[#2563eb] text-white shadow-sm"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  <Icone className="h-4 w-4 shrink-0" />
                  {!colapsado && label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-slate-800 p-3">
        <Link
          href="/perfil"
          title={colapsado ? nomeUsuario : undefined}
          className={`mb-3 flex items-center gap-2 rounded-xl px-1 py-1 transition hover:bg-slate-800 ${
            colapsado ? "justify-center" : ""
          }`}
        >
          <AvatarUsuario nome={nomeUsuario} fotoUrl={fotoUsuario} tamanho="h-9 w-9 text-sm" />
          {!colapsado && (
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{nomeUsuario}</p>
              <p className="text-xs text-slate-400">{cargo}</p>
            </div>
          )}
        </Link>

        <div className="mb-3">
          <ThemeToggle colapsado={colapsado} />
        </div>

        {!colapsado && (
          <Link
            href="/perfil"
            className="mb-2 flex w-full items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
          >
            Meu perfil
          </Link>
        )}

        <LogoutButton compacto={colapsado} escuro />
      </div>
    </aside>
  );
}
