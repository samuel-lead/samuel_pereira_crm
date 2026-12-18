"use client";

import { useMemo, useState, useTransition } from "react";
import { IconeBusca } from "@/components/icons";
import { AvatarLead } from "@/components/avatar-lead";
import { BotaoWhatsapp } from "@/components/botao-whatsapp";
import { StatCell } from "@/components/stat-cell";
import { JanelaClienteSucesso } from "@/components/janela-cliente-sucesso";
import { PainelChurnSucesso } from "@/components/painel-churn-sucesso";
import type { SaudeSugerida } from "@/lib/sucesso-cliente/saude";
import { hojeISO, diasEntre } from "@/lib/sucesso-cliente/jornada";
import {
  ETAPAS_SUCESSO,
  STATUS_SUCESSO,
  ENGAJAMENTO_SUCESSO,
  RENOVACAO_SUCESSO,
  diasRestantes,
  mesAtual,
  tempoDeCasa,
  abasDoCliente,
  aplicarMovimento,
  tirarCopia,
  type EtapaSucesso,
} from "@/lib/sucesso-cliente/etapas";
import { marcarSucesso, moverClienteSucesso, tirarCopiaSucesso } from "@/lib/sucesso-cliente/actions";

// Sucesso do Cliente (Samuel, 15/12/26). Campos adaptados da planilha CS - SUCESSO DO CLIENTE:
// automáticos (cliente, data de entrada, produto, tempo de casa, mês atual, dias restantes,
// onboarding = coluna do quadro) e preenchíveis (prazo final, encontros, status geral, link da
// pasta, engajamento, depoimento, indicação, renovação, observação).
export type ClienteSucesso = {
  id: string;
  nome: string;
  foto_url: string | null;
  telefone_e164: string | null;
  email: string | null;
  // Quantas vezes o cliente já comprou (a 1ª venda + as vendas extras).
  compras: number;
  produto: string | null;
  valor_venda: number | null;
  vendido_em: string | null;
  responsavel: string | null;
  // Cada cliente fica em UMA aba (etapa). Cópias em outras abas só quando o Samuel marca à mão.
  etapa: EtapaSucesso;
  tambem_em: EtapaSucesso[];
  prazo_final: string | null;
  // Jornada do cliente: encontros contados pela jornada quando ela existe.
  tem_jornada: boolean;
  encontros_feitos: number;
  encontros_total: number | null;
  encontros_atrasados: number;
  proximo_encontro: { data: string; titulo: string } | null;
  dias_sem_contato: number | null;
  // Última nota (0 a 10) que o cliente deu na página da jornada.
  nota: number | null;
  // Saúde sugerida pelo sistema (o status do Samuel continua sendo o que ele marcou).
  saude: SaudeSugerida;
  proximo_passo: string | null;
  proximo_contato: string | null;
  motivo_perda: string | null;
  // Dia em que o cliente cancelou (base da taxa de churn). null = não cancelou, ou cancelou sem data informada.
  churn_em: string | null;
  renovacoes: number;
  status: string | null;
  engajamento: string | null;
  link_pasta: string | null;
  depoimento: boolean;
  indicacao: boolean;
  renovacao: string | null;
  observacao: string | null;
};

function formatarMoeda(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarDataISO(dataISO: string) {
  const [a, m, d] = dataISO.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

function textoCompras(n: number) {
  return `${n} ${n === 1 ? "vez" : "vezes"}`;
}

function textoDias(dias: number) {
  if (dias < 0) return `venceu há ${Math.abs(dias)} ${Math.abs(dias) === 1 ? "dia" : "dias"}`;
  if (dias === 0) return "vence hoje";
  return `faltam ${dias} ${dias === 1 ? "dia" : "dias"}`;
}

function corDias(dias: number) {
  if (dias < 0) return "text-red-600";
  if (dias <= 30) return "text-amber-600";
  return "text-neutral-500";
}

// Tira acento e põe em minúscula pra busca achar "Jose" quando o nome é "José".
function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function soDigitos(texto: string) {
  return texto.replace(/\D/g, "");
}

// Busca por nome, e-mail, telefone (com ou sem DDD/máscara), produto e responsável.
function combinaComBusca(c: ClienteSucesso, busca: string) {
  const q = normalizar(busca);
  if (!q) return true;
  const campos = [c.nome, c.email, c.produto, c.responsavel].map((v) => normalizar(v ?? ""));
  if (campos.some((campo) => campo.includes(q))) return true;
  const digitos = soDigitos(busca);
  return digitos.length >= 3 && soDigitos(c.telefone_e164 ?? "").includes(digitos);
}

// Filtro "Precisa de atenção": os sinais que o Samuel precisa agir hoje.
function precisaDeAtencao(c: ClienteSucesso, tipo: string) {
  const hoje = hojeISO();
  if (tipo === "sem_contato") return (c.dias_sem_contato ?? 0) >= 5;
  if (tipo === "atrasado") return c.encontros_atrasados > 0;
  if (tipo === "contato_hoje") return !!c.proximo_contato && c.proximo_contato <= hoje;
  if (tipo === "vence_90") {
    const dias = c.prazo_final ? diasEntre(hoje, c.prazo_final) : null;
    return dias !== null && dias >= 0 && dias <= 90 && c.renovacao !== "renovou" && c.renovacao !== "nao_renovou";
  }
  if (tipo === "sistema") return c.saude.nivel !== "ok";
  return true;
}

const estiloCampo =
  "w-full cursor-pointer bg-transparent text-sm font-semibold text-neutral-900 outline-none";

export function QuadroSucessoCliente({ clientes: clientesIniciais }: { clientes: ClienteSucesso[] }) {
  const [clientes, setClientes] = useState(clientesIniciais);
  const [busca, setBusca] = useState("");
  const [filtroEtapa, setFiltroEtapa] = useState<EtapaSucesso | "todas">("todas");
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [filtroEngajamento, setFiltroEngajamento] = useState("todos");
  const [filtroDepoimento, setFiltroDepoimento] = useState("todos");
  const [filtroIndicacao, setFiltroIndicacao] = useState("todos");
  const [filtroRenovacao, setFiltroRenovacao] = useState("todos");
  const [filtroAtencao, setFiltroAtencao] = useState("todos");
  const [colunaAlvo, setColunaAlvo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [, iniciarTransicao] = useTransition();

  function mover(leadId: string, destino: EtapaSucesso) {
    const atual = clientes.find((c) => c.id === leadId);
    if (!atual || atual.etapa === destino) return;
    const anterior = { etapa: atual.etapa, tambem_em: atual.tambem_em };
    setErro(null);
    // Muda na tela na hora; se o servidor recusar, volta pro lugar de antes.
    setClientes((lista) => lista.map((c) => (c.id === leadId ? { ...c, ...aplicarMovimento(c, destino) } : c)));
    iniciarTransicao(async () => {
      const resultado = await moverClienteSucesso(leadId, destino);
      if (resultado) {
        setErro(resultado);
        setClientes((lista) => lista.map((c) => (c.id === leadId ? { ...c, ...anterior } : c)));
      }
    });
  }

  function marcar(leadId: string, campo: "depoimento" | "indicacao", valor: boolean) {
    setErro(null);
    setClientes((lista) => lista.map((c) => (c.id === leadId ? { ...c, [campo]: valor } : c)));
    iniciarTransicao(async () => {
      const resultado = await marcarSucesso(leadId, campo, valor);
      if (resultado) {
        setErro(resultado);
        setClientes((lista) => lista.map((c) => (c.id === leadId ? { ...c, [campo]: !valor } : c)));
      }
    });
  }

  function tirarDaAba(leadId: string, aba: EtapaSucesso) {
    const atual = clientes.find((c) => c.id === leadId);
    if (!atual) return;
    const anterior = atual.tambem_em;
    setErro(null);
    setClientes((lista) => lista.map((c) => (c.id === leadId ? { ...c, ...tirarCopia(c, aba) } : c)));
    iniciarTransicao(async () => {
      const resultado = await tirarCopiaSucesso(leadId, aba);
      if (resultado) {
        setErro(resultado);
        setClientes((lista) => lista.map((c) => (c.id === leadId ? { ...c, tambem_em: anterior } : c)));
      }
    });
  }

  const aberto = clientes.find((c) => c.id === abertoId) ?? null;

  // Filtros de busca, status e engajamento (a etapa é tratada à parte pra contar cada aba).
  const filtradosSemEtapa = useMemo(
    () =>
      clientes.filter((c) => {
        if (!combinaComBusca(c, busca)) return false;
        if (filtroStatus === "sem" ? c.status : filtroStatus !== "todos" && c.status !== filtroStatus) return false;
        if (filtroEngajamento === "sem" ? c.engajamento : filtroEngajamento !== "todos" && c.engajamento !== filtroEngajamento)
          return false;
        if (filtroDepoimento !== "todos" && c.depoimento !== (filtroDepoimento === "sim")) return false;
        if (filtroIndicacao !== "todos" && c.indicacao !== (filtroIndicacao === "sim")) return false;
        if (filtroRenovacao !== "todos" && (c.renovacao ?? "nao_iniciada") !== filtroRenovacao) return false;
        if (filtroAtencao !== "todos" && !precisaDeAtencao(c, filtroAtencao)) return false;
        return true;
      }),
    [clientes, busca, filtroStatus, filtroEngajamento, filtroDepoimento, filtroIndicacao, filtroRenovacao, filtroAtencao]
  );
  const visiveis = filtroEtapa === "todas" ? filtradosSemEtapa : filtradosSemEtapa.filter((c) => abasDoCliente(c).includes(filtroEtapa));
  const etapasMostradas = filtroEtapa === "todas" ? ETAPAS_SUCESSO : ETAPAS_SUCESSO.filter((e) => e.valor === filtroEtapa);
  const filtrando = busca.trim() !== "" || filtroEtapa !== "todas" || filtroStatus !== "todos" || filtroEngajamento !== "todos" || filtroDepoimento !== "todos" || filtroIndicacao !== "todos" || filtroRenovacao !== "todos" || filtroAtencao !== "todos";

  function limparFiltros() {
    setFiltroRenovacao("todos");
    setFiltroAtencao("todos");
    setBusca("");
    setFiltroEtapa("todas");
    setFiltroStatus("todos");
    setFiltroEngajamento("todos");
    setFiltroDepoimento("todos");
    setFiltroIndicacao("todos");
  }

  return (
    <>
      {erro && (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>
      )}
      <PainelCarteira clientes={clientes} />
      <PainelChurnSucesso clientes={clientes} aoAbrir={setAbertoId} />

      {/* Filtro (cartão único): busca + abas por etapa + status + engajamento */}
      <div className="mb-4 shrink-0 rounded-xl border border-neutral-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 border-b border-neutral-100 px-4 py-2.5">
          <div className="relative min-w-[14rem] flex-1">
            <IconeBusca className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar cliente por nome, e-mail ou telefone"
              className="w-full rounded-lg border border-neutral-200 bg-neutral-50 py-2 pl-9 pr-3 text-sm text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
            />
          </div>
          <p className="whitespace-nowrap text-xs text-neutral-500">
            <span className="font-bold text-neutral-900">{visiveis.length}</span>
            {filtrando ? ` de ${clientes.length}` : ""} {clientes.length === 1 ? "cliente" : "clientes"}
          </p>
          {filtrando && (
            <button
              type="button"
              onClick={limparFiltros}
              className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold text-blue-600 transition hover:bg-blue-50"
            >
              Limpar filtros
            </button>
          )}
        </div>

        <div className="border-b border-neutral-100">
          <div className="flex flex-wrap items-center gap-1 px-3 py-2">
            {[{ valor: "todas" as const, nome: "Todos" }, ...ETAPAS_SUCESSO].map((e) => {
              const qtd =
                e.valor === "todas"
                  ? filtradosSemEtapa.length
                  : filtradosSemEtapa.filter((c) => abasDoCliente(c).includes(e.valor)).length;
              const ativo = filtroEtapa === e.valor;
              return (
                <button
                  key={e.valor}
                  type="button"
                  onClick={() => setFiltroEtapa(e.valor)}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition ${
                    ativo ? "bg-blue-600 font-semibold text-white shadow-sm" : "font-medium text-neutral-600 hover:bg-neutral-100"
                  }`}
                >
                  {e.nome}
                  <span className={`text-xs ${ativo ? "text-blue-100" : "text-neutral-400"}`}>{qtd}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-px bg-neutral-100 sm:grid-cols-3 xl:grid-cols-6">
          {(
            [
              {
                rotulo: "Status geral",
                valor: filtroStatus,
                muda: setFiltroStatus,
                opcoes: [["todos", "Todos"], ...STATUS_SUCESSO.map((s) => [s.valor, s.nome]), ["sem", "Sem status"]],
              },
              {
                rotulo: "Engajamento",
                valor: filtroEngajamento,
                muda: setFiltroEngajamento,
                opcoes: [["todos", "Todos"], ...ENGAJAMENTO_SUCESSO.map((s) => [s.valor, s.nome]), ["sem", "Sem engajamento"]],
              },
              {
                rotulo: "Renovação",
                valor: filtroRenovacao,
                muda: setFiltroRenovacao,
                opcoes: [["todos", "Todas"], ...RENOVACAO_SUCESSO.map((s) => [s.valor, s.nome])],
              },
              {
                rotulo: "Precisa de atenção",
                valor: filtroAtencao,
                muda: setFiltroAtencao,
                opcoes: [
                  ["todos", "Todos"],
                  ["sem_contato", "Sem contato há 5+ dias"],
                  ["atrasado", "Com encontro atrasado"],
                  ["contato_hoje", "Falar hoje ou atrasado"],
                  ["vence_90", "Vence em 90 dias"],
                  ["sistema", "Sistema sugere atenção ou risco"],
                ],
              },
              {
                rotulo: "Depoimento",
                valor: filtroDepoimento,
                muda: setFiltroDepoimento,
                opcoes: [["todos", "Todos"], ["sim", "Já peguei"], ["nao", "Ainda não peguei"]],
              },
              {
                rotulo: "Indicação",
                valor: filtroIndicacao,
                muda: setFiltroIndicacao,
                opcoes: [["todos", "Todos"], ["sim", "Já indicou"], ["nao", "Ainda não indicou"]],
              },
            ] as const
          ).map((f) => (
            <label key={f.rotulo} className="bg-white px-4 py-2">
              <span className="block text-[10px] leading-tight text-neutral-500">{f.rotulo}</span>
              <select value={f.valor} onChange={(e) => f.muda(e.target.value)} className={estiloCampo}>
                {f.opcoes.map(([valor, nome]) => (
                  <option key={valor} value={valor}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>

      <div className="scrollbar-kanban flex min-h-0 flex-1 gap-5 overflow-x-auto pb-2 pl-1 pr-1">
        {etapasMostradas.map((etapa) => {
          const doNivel = visiveis.filter((c) => abasDoCliente(c).includes(etapa.valor));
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
                <p className="mt-0.5 text-[10px] leading-snug text-neutral-400">{etapa.descricao}</p>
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
                    {recebendo ? "Solta aqui" : filtrando ? "Nenhum cliente com esse filtro" : "Nenhum cliente aqui"}
                  </p>
                ) : (
                  doNivel.map((cliente) => (
                    <CardCliente
                      key={`${etapa.valor}-${cliente.id}`}
                      cliente={cliente}
                      aba={etapa.valor}
                      aoAbrir={() => setAbertoId(cliente.id)}
                      aoMover={(destino) => mover(cliente.id, destino)}
                      aoTirarCopia={() => tirarDaAba(cliente.id, etapa.valor)}
                      aoMarcar={(campo, valor) => marcar(cliente.id, campo, valor)}
                    />
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>

      {aberto && (
        <JanelaClienteSucesso
          key={aberto.id}
          cliente={aberto}
          aoFechar={() => setAbertoId(null)}
          aoSalvar={(novo) => setClientes((lista) => lista.map((c) => (c.id === novo.id ? novo : c)))}
          aoMudarCompras={(n) => setClientes((lista) => lista.map((c) => (c.id === aberto.id ? { ...c, compras: n } : c)))}
          aoMudarEncontros={(feitos, total) =>
            setClientes((lista) =>
              lista.map((c) => (c.id === aberto.id ? { ...c, encontros_feitos: feitos, encontros_total: total, tem_jornada: true } : c))
            )
          }
        />
      )}
    </>
  );
}

function CardCliente({
  cliente,
  aba,
  aoAbrir,
  aoMover,
  aoTirarCopia,
  aoMarcar,
}: {
  cliente: ClienteSucesso;
  aba: EtapaSucesso;
  aoAbrir: () => void;
  aoMover: (etapa: EtapaSucesso) => void;
  aoTirarCopia: () => void;
  aoMarcar: (campo: "depoimento" | "indicacao", valor: boolean) => void;
}) {
  // Cópia manual: o cliente mora em outra aba (cliente.etapa) e foi marcado pra aparecer aqui também.
  const ehCopia = aba !== cliente.etapa;
  const status = STATUS_SUCESSO.find((s) => s.valor === cliente.status);
  const engajamento = ENGAJAMENTO_SUCESSO.find((s) => s.valor === cliente.engajamento);
  const renovacao = RENOVACAO_SUCESSO.find((s) => s.valor === cliente.renovacao);
  const dias = diasRestantes(cliente.prazo_final);
  const mes = mesAtual(cliente.vendido_em, cliente.prazo_final);

  return (
    <div
      draggable={!ehCopia}
      onDragStart={(e) => e.dataTransfer.setData("text/plain", cliente.id)}
      onClick={aoAbrir}
      className="cursor-pointer rounded-xl border border-neutral-200 bg-white p-3.5 shadow-sm transition hover:shadow-md active:cursor-grabbing"
    >
      <div className="flex items-start gap-3">
        <AvatarLead nome={cliente.nome} fotoUrl={cliente.foto_url} tamanho="h-10 w-10 text-xs" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1.5">
            {status && <span title={`Status: ${status.nome}`} className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${status.ponto}`} />}
            <p className="break-words text-sm font-semibold leading-snug text-neutral-900">{cliente.nome}</p>
          </div>
          {cliente.produto && <p className="break-words text-xs text-neutral-500">{cliente.produto}</p>}
          <p className="mt-0.5 text-xs text-neutral-400">
            {[mes, tempoDeCasa(cliente.vendido_em)].filter(Boolean).join(" · ")}
          </p>
          {dias !== null && (
            <p className={`text-xs font-medium ${corDias(dias)}`}>
              Prazo {formatarDataISO(cliente.prazo_final!)} · {textoDias(dias)}
            </p>
          )}
          {cliente.proximo_encontro && (
            <p className="mt-0.5 break-words text-xs text-neutral-500">
              Próximo encontro {formatarDataISO(cliente.proximo_encontro.data).slice(0, 5)} · {cliente.proximo_encontro.titulo}
            </p>
          )}
          {cliente.proximo_contato && (
            <p className={`mt-0.5 break-words text-xs font-medium ${cliente.proximo_contato <= hojeISO() ? "text-amber-600" : "text-neutral-500"}`}>
              Falar {cliente.proximo_contato <= hojeISO() ? "agora" : `em ${formatarDataISO(cliente.proximo_contato).slice(0, 5)}`}
              {cliente.proximo_passo ? ` · ${cliente.proximo_passo}` : ""}
            </p>
          )}
          {cliente.dias_sem_contato !== null && cliente.dias_sem_contato >= 5 && (
            <p className="mt-0.5 text-xs font-medium text-amber-600">Sem contato há {cliente.dias_sem_contato} dias</p>
          )}
        </div>
        {cliente.telefone_e164 && (
          <span onClick={(e) => e.stopPropagation()}>
            <BotaoWhatsapp telefone={cliente.telefone_e164} />
          </span>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600">
          Encontros {cliente.encontros_feitos}
          {cliente.encontros_total != null ? `/${cliente.encontros_total}` : ""}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 font-medium ${
            cliente.compras > 1 ? "bg-blue-100 text-blue-700" : "bg-neutral-100 text-neutral-600"
          }`}
        >
          Comprou {textoCompras(cliente.compras)}
        </span>
        {engajamento && (
          <span className={`rounded-full px-2 py-0.5 font-medium ${engajamento.chip}`}>
            Engajamento {engajamento.nome.toLowerCase()}
          </span>
        )}
        {cliente.encontros_atrasados > 0 && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-700">
            {cliente.encontros_atrasados} {cliente.encontros_atrasados === 1 ? "encontro atrasado" : "encontros atrasados"}
          </span>
        )}
        {renovacao && cliente.renovacao !== "nao_iniciada" && cliente.renovacao !== "nao_renovou" && (
          <span className="rounded-full bg-blue-100 px-2 py-0.5 font-medium text-blue-700">
            Renovação: {renovacao.nome.toLowerCase()}
          </span>
        )}
        {cliente.renovacoes > 0 && (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700">
            Já renovou {textoCompras(cliente.renovacoes)}
          </span>
        )}
        {cliente.nota !== null && (
          <span
            className={`rounded-full px-2 py-0.5 font-medium ${
              cliente.nota >= 9 ? "bg-emerald-100 text-emerald-700" : cliente.nota >= 7 ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700"
            }`}
          >
            Nota {cliente.nota}
          </span>
        )}
        {cliente.saude.nivel !== "ok" && cliente.status !== cliente.saude.nivel && (
          <span
            title={cliente.saude.motivos.join(", ")}
            className={`rounded-full px-2 py-0.5 font-medium ${
              cliente.saude.nivel === "risco" ? "bg-red-50 text-red-600 ring-1 ring-red-200" : "bg-amber-50 text-amber-600 ring-1 ring-amber-200"
            }`}
          >
            Sistema sugere: {cliente.saude.nivel === "risco" ? "risco" : "atenção"}
          </span>
        )}
      </div>

      {cliente.renovacao === "nao_renovou" && (
        <p className="mt-2 break-words rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-700">
          Não renovou{cliente.motivo_perda ? ` · ${cliente.motivo_perda}` : ""}
        </p>
      )}

      {/* Depoimento e indicação: sempre visíveis; um clique marca ou desmarca. */}
      <div className="mt-2.5 grid grid-cols-2 divide-x divide-neutral-100 overflow-hidden rounded-lg border border-neutral-200 text-[11px]">
        {(
          [
            { campo: "depoimento", rotulo: "Depoimento", sim: "Já peguei", valor: cliente.depoimento },
            { campo: "indicacao", rotulo: "Indicação", sim: "Já indicou", valor: cliente.indicacao },
          ] as const
        ).map((m) => (
          <button
            key={m.campo}
            type="button"
            title={m.valor ? "Clique pra desmarcar" : "Clique pra marcar"}
            onClick={(e) => {
              e.stopPropagation();
              aoMarcar(m.campo, !m.valor);
            }}
            className={`flex flex-col items-start px-2.5 py-1.5 text-left transition ${
              m.valor ? "bg-emerald-50 hover:bg-emerald-100" : "bg-white hover:bg-neutral-50"
            }`}
          >
            <span className="leading-tight text-neutral-500">{m.rotulo}</span>
            <span className={`font-semibold leading-tight ${m.valor ? "text-emerald-700" : "text-neutral-400"}`}>
              {m.valor ? `✓ ${m.sim}` : "Ainda não"}
            </span>
          </button>
        ))}
      </div>

      {/* Cópia manual: o cliente mora em outra aba; aqui só tira a cópia. */}
      {ehCopia && (
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-neutral-400">
          <span className="truncate">
            Está em {ETAPAS_SUCESSO.find((e) => e.valor === cliente.etapa)?.nome}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              aoTirarCopia();
            }}
            className="shrink-0 font-medium hover:text-neutral-600"
          >
            Tirar desta aba
          </button>
        </div>
      )}

      {/* Pra quem não consegue arrastar (celular): mandar o cliente pra outra aba pela lista. */}
      {!ehCopia && (
        <select
          value={aba}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => aoMover(e.target.value as EtapaSucesso)}
          className="mt-2.5 w-full rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-xs text-neutral-700 md:hidden"
        >
          {ETAPAS_SUCESSO.map((e) => (
            <option key={e.valor} value={e.valor}>
              {e.nome}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

// Painel da carteira (cartão único): quanto dinheiro está em jogo e onde agir.
function PainelCarteira({ clientes }: { clientes: ClienteSucesso[] }) {
  const m = useMemo(() => {
    const hoje = hojeISO();
    const vence = clientes.filter((c) => {
      const dias = c.prazo_final ? diasEntre(hoje, c.prazo_final) : null;
      return dias !== null && dias >= 0 && dias <= 90 && c.renovacao !== "renovou" && c.renovacao !== "nao_renovou";
    });
    const risco = clientes.filter((c) => c.status === "risco");
    const renovaram = clientes.filter((c) => c.renovacao === "renovou").length;
    const perderam = clientes.filter((c) => c.renovacao === "nao_renovou").length;
    const notas = clientes.map((c) => c.nota).filter((n): n is number => n !== null);
    return {
      vence: vence.length,
      valorVence: vence.reduce((t, c) => t + (c.valor_venda ?? 0), 0),
      risco: risco.length,
      valorRisco: risco.reduce((t, c) => t + (c.valor_venda ?? 0), 0),
      renovaram,
      perderam,
      taxa: renovaram + perderam > 0 ? Math.round((renovaram / (renovaram + perderam)) * 100) : null,
      notaMedia: notas.length ? notas.reduce((t, n) => t + n, 0) / notas.length : null,
      notas: notas.length,
      atrasados: clientes.reduce((t, c) => t + c.encontros_atrasados, 0),
      semContato: clientes.filter((c) => (c.dias_sem_contato ?? 0) >= 5).length,
    };
  }, [clientes]);

  return (
    <div className="mb-3 grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 shadow-sm sm:grid-cols-3 xl:grid-cols-6">
      {[
        { label: "Clientes ativos", value: clientes.length, sub: `${clientes.filter((c) => c.etapa === "renovacao").length} em renovação` },
        { label: "Vencem em 90 dias", value: m.vence, sub: formatarMoeda(m.valorVence) },
        { label: "Em risco", value: m.risco, sub: formatarMoeda(m.valorRisco) },
        {
          label: "Taxa de renovação",
          value: m.taxa === null ? "—" : `${m.taxa}%`,
          sub: `${m.renovaram} renovaram · ${m.perderam} não`,
        },
        {
          label: "Nota média do cliente",
          value: m.notaMedia === null ? "—" : m.notaMedia.toFixed(1).replace(".", ","),
          sub: m.notas === 0 ? "sem respostas ainda" : `${m.notas} ${m.notas === 1 ? "resposta" : "respostas"}`,
        },
        { label: "Encontros atrasados", value: m.atrasados, sub: `${m.semContato} sem contato há 5+ dias` },
      ].map((c) => (
        <div key={c.label} className="bg-white">
          <StatCell label={c.label} value={c.value} sub={c.sub} />
        </div>
      ))}
    </div>
  );
}
