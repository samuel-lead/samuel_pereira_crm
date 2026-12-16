"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { NovasVendasCliente } from "@/components/novas-vendas-cliente";
import { ContextoLeadModalAtivo } from "@/components/contexto-lead-modal";
import type { VendaExtra } from "@/lib/leads/actions";
import { IconeBusca } from "@/components/icons";
import { AvatarLead } from "@/components/avatar-lead";
import { LinkLead } from "@/components/link-lead";
import { BotaoWhatsapp } from "@/components/botao-whatsapp";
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
import { carregarComprasCliente, marcarSucesso, moverClienteSucesso, salvarDadosSucesso, tirarCopiaSucesso } from "@/lib/sucesso-cliente/actions";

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
  encontros_feitos: number;
  encontros_total: number | null;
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

function formatarData(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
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
        return true;
      }),
    [clientes, busca, filtroStatus, filtroEngajamento, filtroDepoimento, filtroIndicacao]
  );
  const visiveis = filtroEtapa === "todas" ? filtradosSemEtapa : filtradosSemEtapa.filter((c) => abasDoCliente(c).includes(filtroEtapa));
  const etapasMostradas = filtroEtapa === "todas" ? ETAPAS_SUCESSO : ETAPAS_SUCESSO.filter((e) => e.valor === filtroEtapa);
  const filtrando = busca.trim() !== "" || filtroEtapa !== "todas" || filtroStatus !== "todos" || filtroEngajamento !== "todos" || filtroDepoimento !== "todos" || filtroIndicacao !== "todos";

  function limparFiltros() {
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

        <div className="grid grid-cols-2 divide-neutral-100 lg:grid-cols-4 lg:divide-x">
          <label className="px-4 py-2">
            <span className="block text-[10px] leading-tight text-neutral-500">Status geral</span>
            <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)} className={estiloCampo}>
              <option value="todos">Todos</option>
              {STATUS_SUCESSO.map((s) => (
                <option key={s.valor} value={s.valor}>
                  {s.nome}
                </option>
              ))}
              <option value="sem">Sem status</option>
            </select>
          </label>
          <label className="px-4 py-2">
            <span className="block text-[10px] leading-tight text-neutral-500">Engajamento</span>
            <select value={filtroEngajamento} onChange={(e) => setFiltroEngajamento(e.target.value)} className={estiloCampo}>
              <option value="todos">Todos</option>
              {ENGAJAMENTO_SUCESSO.map((s) => (
                <option key={s.valor} value={s.valor}>
                  {s.nome}
                </option>
              ))}
              <option value="sem">Sem engajamento</option>
            </select>
          </label>
          <label className="px-4 py-2">
            <span className="block text-[10px] leading-tight text-neutral-500">Depoimento</span>
            <select value={filtroDepoimento} onChange={(e) => setFiltroDepoimento(e.target.value)} className={estiloCampo}>
              <option value="todos">Todos</option>
              <option value="sim">Já peguei</option>
              <option value="nao">Ainda não peguei</option>
            </select>
          </label>
          <label className="px-4 py-2">
            <span className="block text-[10px] leading-tight text-neutral-500">Indicação</span>
            <select value={filtroIndicacao} onChange={(e) => setFiltroIndicacao(e.target.value)} className={estiloCampo}>
              <option value="todos">Todos</option>
              <option value="sim">Já indicou</option>
              <option value="nao">Ainda não indicou</option>
            </select>
          </label>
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
        <JanelaCliente
          key={aberto.id}
          cliente={aberto}
          aoFechar={() => setAbertoId(null)}
          aoSalvar={(novo) => setClientes((lista) => lista.map((c) => (c.id === novo.id ? novo : c)))}
          aoMudarCompras={(n) => setClientes((lista) => lista.map((c) => (c.id === aberto.id ? { ...c, compras: n } : c)))}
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
        {renovacao && cliente.renovacao !== "nao_iniciada" && (
          <span className="rounded-full bg-blue-100 px-2 py-0.5 font-medium text-blue-700">
            Renovação: {renovacao.nome.toLowerCase()}
          </span>
        )}
      </div>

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

function Opcoes<T extends string>({
  opcoes,
  valor,
  aoEscolher,
}: {
  opcoes: readonly { valor: T; nome: string }[];
  valor: T | null;
  aoEscolher: (v: T | null) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          onClick={() => aoEscolher(valor === o.valor ? null : o.valor)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
            valor === o.valor
              ? "border-neutral-900 bg-neutral-900 text-white"
              : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
          }`}
        >
          {o.nome}
        </button>
      ))}
    </div>
  );
}

function JanelaCliente({
  cliente,
  aoFechar,
  aoSalvar,
  aoMudarCompras,
}: {
  cliente: ClienteSucesso;
  aoFechar: () => void;
  aoSalvar: (c: ClienteSucesso) => void;
  aoMudarCompras: (n: number) => void;
}) {
  // Compras do cliente ("comprou novamente"): carrega as vendas extras e os produtos do CRM.
  const [compras, setCompras] = useState<{ vendasExtras: VendaExtra[]; produtos: string[] } | null>(null);
  const recarregarCompras = useCallback(async () => {
    const r = await carregarComprasCliente(cliente.id);
    if (!r.erro) {
      setCompras({ vendasExtras: r.vendasExtras, produtos: r.produtos });
      aoMudarCompras(1 + r.vendasExtras.length);
    }
  }, [cliente.id, aoMudarCompras]);
  useEffect(() => {
    void recarregarCompras();
    // carrega uma vez ao abrir a janela
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cliente.id]);

  const [prazo, setPrazo] = useState(cliente.prazo_final ?? "");
  const [feitos, setFeitos] = useState(String(cliente.encontros_feitos));
  const [total, setTotal] = useState(cliente.encontros_total != null ? String(cliente.encontros_total) : "");
  const [status, setStatus] = useState(cliente.status);
  const [engajamento, setEngajamento] = useState(cliente.engajamento);
  const [link, setLink] = useState(cliente.link_pasta ?? "");
  const [depoimento, setDepoimento] = useState(cliente.depoimento);
  const [indicacao, setIndicacao] = useState(cliente.indicacao);
  const [renovacao, setRenovacao] = useState(cliente.renovacao);
  const [observacao, setObservacao] = useState(cliente.observacao ?? "");
  const [tambemEm, setTambemEm] = useState<EtapaSucesso[]>(cliente.tambem_em);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciarTransicao] = useTransition();

  function salvar() {
    setErro(null);
    const feitosNum = Number(feitos || 0);
    const totalNum = total.trim() === "" ? null : Number(total);
    iniciarTransicao(async () => {
      const dados = {
        prazo_final: prazo || null,
        encontros_feitos: feitosNum,
        encontros_total: totalNum,
        status,
        engajamento,
        link_pasta: link.trim() || null,
        depoimento,
        indicacao,
        renovacao,
        observacao: observacao.trim() || null,
        tambem_em: tambemEm.filter((a) => a !== cliente.etapa),
      };
      const resultado = await salvarDadosSucesso(cliente.id, dados);
      if (resultado) {
        setErro(resultado);
        return;
      }
      aoSalvar({
        ...cliente,
        ...dados,
        link_pasta: dados.link_pasta
          ? /^https?:\/\//i.test(dados.link_pasta)
            ? dados.link_pasta
            : `https://${dados.link_pasta}`
          : null,
      });
      aoFechar();
    });
  }

  const campo = "w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-800";
  const rotulo = "mb-1.5 block text-xs font-semibold text-neutral-700";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={aoFechar}
    >
      <div
        className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start gap-3">
          <AvatarLead nome={cliente.nome} fotoUrl={cliente.foto_url} tamanho="h-11 w-11 text-sm" />
          <div className="min-w-0 flex-1">
            <h3 className="break-words text-base font-semibold text-neutral-900">{cliente.nome}</h3>
            <p className="text-xs text-neutral-500">
              {[cliente.produto, cliente.valor_venda != null ? formatarMoeda(cliente.valor_venda) : null, `Comprou ${textoCompras(cliente.compras)}`]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <p className="text-xs text-neutral-400">
              Entrou em {formatarData(cliente.vendido_em)}
              {tempoDeCasa(cliente.vendido_em) ? ` · ${tempoDeCasa(cliente.vendido_em)}` : ""}
            </p>
          </div>
          <LinkLead leadId={cliente.id} className="shrink-0 text-xs font-medium text-blue-600 hover:underline">
            Abrir lead
          </LinkLead>
        </div>

        <div className="space-y-4">
          <div>
            <label className={rotulo}>Status geral</label>
            <Opcoes opcoes={STATUS_SUCESSO} valor={status as never} aoEscolher={(v) => setStatus(v)} />
          </div>

          <div>
            <label className={rotulo}>Engajamento</label>
            <Opcoes opcoes={ENGAJAMENTO_SUCESSO} valor={engajamento as never} aoEscolher={(v) => setEngajamento(v)} />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-3 sm:col-span-1">
              <label className={rotulo}>Prazo final</label>
              <input
                type="date"
                value={prazo}
                onChange={(e) => setPrazo(e.target.value)}
                onClick={(e) => e.currentTarget.showPicker?.()}
                className={campo}
              />
            </div>
            <div>
              <label className={rotulo}>Encontros feitos</label>
              <input type="number" min={0} value={feitos} onChange={(e) => setFeitos(e.target.value)} className={campo} />
            </div>
            <div>
              <label className={rotulo}>Total combinado</label>
              <input
                type="number"
                min={0}
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                placeholder="—"
                className={campo}
              />
            </div>
          </div>

          <div>
            <label className={rotulo}>Link da pasta</label>
            <input
              type="text"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="Cole o link da pasta do cliente"
              className={campo}
            />
            {cliente.link_pasta && (
              <a
                href={cliente.link_pasta}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block text-xs font-medium text-blue-600 hover:underline"
              >
                Abrir pasta
              </a>
            )}
          </div>

          <div>
            <label className={rotulo}>Renovação</label>
            <Opcoes opcoes={RENOVACAO_SUCESSO} valor={renovacao as never} aoEscolher={(v) => setRenovacao(v)} />
          </div>

          <div className="flex gap-5">
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <input type="checkbox" checked={depoimento} onChange={(e) => setDepoimento(e.target.checked)} className="h-4 w-4" />
              Já deu depoimento
            </label>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <input type="checkbox" checked={indicacao} onChange={(e) => setIndicacao(e.target.checked)} className="h-4 w-4" />
              Já indicou alguém
            </label>
          </div>

          <div>
            <label className={rotulo}>Também mostrar em outras abas (opcional)</label>
            <div className="flex flex-wrap gap-x-5 gap-y-1.5">
              {ETAPAS_SUCESSO.filter((e) => e.valor !== cliente.etapa).map((e) => (
                <label key={e.valor} className="flex items-center gap-2 text-sm text-neutral-700">
                  <input
                    type="checkbox"
                    checked={tambemEm.includes(e.valor)}
                    onChange={(ev) =>
                      setTambemEm((lista) =>
                        ev.target.checked ? [...lista, e.valor] : lista.filter((a) => a !== e.valor)
                      )
                    }
                    className="h-4 w-4"
                  />
                  {e.nome}
                </label>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-neutral-400">
              O cliente continua na aba dele e aparece aqui também, só quando você marcar.
            </p>
          </div>

          <div className="rounded-xl border border-green-200 bg-green-50 p-3">
            <p className="text-sm font-semibold text-green-900">
              Compras deste cliente · {textoCompras(cliente.compras)}
            </p>
            {compras ? (
              <ContextoLeadModalAtivo.Provider value={{ recarregar: recarregarCompras, fechar: aoFechar }}>
                <NovasVendasCliente
                  leadId={cliente.id}
                  vendasExtras={compras.vendasExtras}
                  produtos={compras.produtos}
                  publicoOrg="mentoria"
                  podeEditar
                  permitirCriarProduto
                />
              </ContextoLeadModalAtivo.Provider>
            ) : (
              <p className="mt-1 text-xs text-green-700">Carregando…</p>
            )}
          </div>

          <div>
            <label className={rotulo}>Observação</label>
            <textarea
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              rows={3}
              className={campo}
              placeholder="Anotações sobre o cliente"
            />
          </div>
        </div>

        {erro && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={aoFechar}
            className="rounded-lg border border-neutral-200 px-4 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={salvar}
            disabled={salvando}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-60"
          >
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
