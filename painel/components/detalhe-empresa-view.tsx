import { PageHeader } from "@/components/page-header";
import { BotaoVoltar } from "@/components/botao-voltar";
import { AlternarStatusOrgButton } from "@/components/alternar-status-org-button";
import { RedefinirSenhaOrgButton } from "@/components/redefinir-senha-org-button";
import { AlterarEmailOrgButton } from "@/components/alterar-email-org-button";
import { CopiarLinkLoginButton } from "@/components/copiar-link-login-button";
import { CobrancaOrgForm } from "@/components/cobranca-org-form";
import { ListaPessoasEmpresa, type PessoaEmpresa } from "@/components/lista-pessoas-empresa";
import { Numero } from "@/components/numero-resumo";
import { IconeCasa, IconeEmpresa } from "@/components/icons";
import { calcularStatusCobranca } from "@/lib/cobranca";
import { diasDesde } from "@/lib/datas";
import { Sdr, ehImobiliario } from "@/lib/terminologia";

type Org = {
  id: string;
  nome: string;
  status: string;
  publico: string;
  criado_em: string;
  ultima_atividade_em: string | null;
  dia_vencimento: number | null;
  mensalidade_valor: number | null;
  ultimo_pagamento_em: string | null;
  total_leads: number;
};

type UsuarioOrg = {
  id: string;
  nome: string;
  email: string;
  papel: string;
  funcao: string | null;
  criado_em: string;
  ultimo_acesso_em: string | null;
  total_leads: number;
};

function formatarData(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[1][0]).toUpperCase();
}

export type { Org, UsuarioOrg };

export function DetalheEmpresaView({ org, usuarios }: { org: Org; usuarios: UsuarioOrg[] }) {
  const admin = usuarios.find((u) => u.papel === "admin");

  const imob = ehImobiliario(org.publico);
  const ativa = org.status === "ativo";
  const dias = org.ultima_atividade_em ? diasDesde(org.ultima_atividade_em) : null;
  const corAtividade =
    dias === null ? "bg-neutral-300" : dias <= 2 ? "bg-green-500" : dias < 7 ? "bg-amber-400" : "bg-red-500";
  const textoAtividade =
    dias === null ? "Nenhuma" : dias === 0 ? "Hoje" : dias === 1 ? "Ontem" : `Há ${dias} dias`;
  const cobranca = calcularStatusCobranca(org.dia_vencimento, org.ultimo_pagamento_em);
  const corCobranca = !cobranca
    ? "text-neutral-400"
    : cobranca.cor === "verde"
      ? "text-green-600"
      : cobranca.cor === "ambar"
        ? "text-amber-600"
        : cobranca.cor === "vermelho"
          ? "text-red-600"
          : "text-neutral-500";

  const rotuloDe = (u: UsuarioOrg) =>
    imob
      ? u.papel === "admin"
        ? "Administrador"
        : "Corretor"
      : u.papel === "admin"
        ? "Admin"
        : u.funcao === "sdr"
          ? Sdr(org.publico)
          : u.funcao === "closer"
            ? "Closer"
            : "Membro";

  const pessoas: PessoaEmpresa[] = usuarios.map((u) => ({
    id: u.id,
    nome: u.nome,
    email: u.email,
    papel: u.papel,
    rotulo: rotuloDe(u),
    criado_em: u.criado_em,
    ultimo_acesso_em: u.ultimo_acesso_em,
    total_leads: Number(u.total_leads ?? 0),
  }));

  return (
    <>
      <PageHeader
        titulo={org.nome}
        acao={
          <BotaoVoltar
            fallbackHref="/empresas"
            className="text-sm text-neutral-500 hover:text-neutral-700"
          />
        }
      />

      <main className="max-w-6xl space-y-4 px-6 py-6">
        {/* Cabeçalho da empresa: quem é, situação e as ações principais. */}
        <div
          className={`rounded-xl border border-t-[3px] bg-white p-5 shadow-md ${
            ativa ? "border-neutral-200 border-t-blue-600" : "border-red-200 border-t-red-500 bg-red-50/30"
          }`}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <span
                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-bold ${
                  imob ? "bg-violet-100 text-violet-700" : "bg-sky-100 text-sky-700"
                } ${ativa ? "" : "opacity-60"}`}
              >
                {iniciais(org.nome)}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h1 className="truncate text-xl font-bold text-neutral-900">{org.nome}</h1>
                  <span className={`flex items-center gap-1.5 text-sm font-medium ${ativa ? "text-green-600" : "text-red-600"}`}>
                    <span className={`h-2 w-2 rounded-full ${ativa ? "bg-green-500" : "bg-red-500"}`} />
                    {ativa ? "Ativo" : "Suspenso"}
                  </span>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-neutral-500">
                  {imob ? <IconeCasa className="h-3.5 w-3.5" /> : <IconeEmpresa className="h-3.5 w-3.5" />}
                  <span>{imob ? "Imobiliário" : "Serviço/Mentoria/Consultoria"}</span>
                  <span>·</span>
                  <span>Cliente desde {formatarData(org.criado_em)}</span>
                </p>
                {admin && (
                  <p className="mt-0.5 truncate text-sm text-neutral-500">
                    {admin.nome} · {admin.email}
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {admin?.email && (
                <a
                  href={`/login?trocar=1&email=${encodeURIComponent(admin.email)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Abrir o login de ${org.nome} em uma nova aba`}
                  className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
                >
                  Abrir CRM ↗
                </a>
              )}
              <CopiarLinkLoginButton />
              <AlternarStatusOrgButton orgId={org.id} status={org.status} nome={org.nome} />
            </div>
          </div>

          {admin && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-4">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                Conta do administrador
              </span>
              <RedefinirSenhaOrgButton orgId={org.id} nome={admin.nome} />
              <AlterarEmailOrgButton orgId={org.id} emailAtual={admin.email} />
            </div>
          )}
        </div>

        {/* Números da empresa, em cartão único. */}
        <div className="flex flex-wrap divide-x divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-md">
          <Numero label="Pessoas" value={usuarios.length} />
          <Numero label="Leads totais" value={Number(org.total_leads ?? 0).toLocaleString("pt-BR")} />
          <Numero
            label="Última atividade"
            value={
              <span className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${corAtividade}`} />
                <span className={dias !== null && dias >= 7 ? "text-red-600" : ""}>{textoAtividade}</span>
              </span>
            }
          />
          <Numero
            label="Mensalidade"
            value={<span className={`text-xl ${corCobranca}`}>{cobranca ? cobranca.rotulo : "Não definida"}</span>}
            sub={
              org.mensalidade_valor != null
                ? `${Number(org.mensalidade_valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}${
                    org.dia_vencimento ? ` · vence dia ${org.dia_vencimento}` : ""
                  }`
                : undefined
            }
          />
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-3">
          <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm lg:col-span-2">
            <h2 className="mb-3 text-base font-semibold text-neutral-900">
              Pessoas dessa empresa <span className="font-normal text-neutral-400">({usuarios.length})</span>
            </h2>
            <ListaPessoasEmpresa orgId={org.id} pessoas={pessoas} />
          </div>

          <CobrancaOrgForm
            orgId={org.id}
            diaVencimentoInicial={org.dia_vencimento}
            mensalidadeValorInicial={org.mensalidade_valor}
            ultimoPagamentoEm={org.ultimo_pagamento_em}
          />
        </div>
      </main>
    </>
  );
}
