"use client";

import { useState, useTransition } from "react";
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
  type EtapaSucesso,
} from "@/lib/sucesso-cliente/etapas";
import { moverClienteSucesso, salvarDadosSucesso } from "@/lib/sucesso-cliente/actions";

// Sucesso do Cliente (Samuel, 15/12/26). Campos adaptados da planilha CS - SUCESSO DO CLIENTE:
// automáticos (cliente, data de entrada, produto, tempo de casa, mês atual, dias restantes,
// onboarding = coluna do quadro) e preenchíveis (prazo final, encontros, status geral, link da
// pasta, engajamento, depoimento, indicação, renovação, observação).
export type ClienteSucesso = {
  id: string;
  nome: string;
  foto_url: string | null;
  telefone_e164: string | null;
  produto: string | null;
  valor_venda: number | null;
  vendido_em: string | null;
  responsavel: string | null;
  // Só o Onboarding é exclusivo; depois dele fica sempre em Acompanhamento e pode ter cópias em
  // Renovação (em_renovacao) e Embaixador (embaixador).
  etapa: "onboarding" | "acompanhamento";
  em_renovacao: boolean;
  embaixador: boolean;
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

export function QuadroSucessoCliente({ clientes: clientesIniciais }: { clientes: ClienteSucesso[] }) {
  const [clientes, setClientes] = useState(clientesIniciais);
  const [colunaAlvo, setColunaAlvo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [, iniciarTransicao] = useTransition();

  function mover(leadId: string, destino: EtapaSucesso, origem: EtapaSucesso) {
    const atual = clientes.find((c) => c.id === leadId);
    if (!atual || destino === origem) return;
    const anterior = { etapa: atual.etapa, em_renovacao: atual.em_renovacao, embaixador: atual.embaixador };
    const novo = aplicarMovimento(anterior, destino, origem);
    if (novo.etapa === anterior.etapa && novo.em_renovacao === anterior.em_renovacao && novo.embaixador === anterior.embaixador) {
      return;
    }
    setErro(null);
    // Muda na tela na hora; se o servidor recusar, volta pro lugar de antes.
    setClientes((lista) => lista.map((c) => (c.id === leadId ? { ...c, ...novo } : c)));
    iniciarTransicao(async () => {
      const resultado = await moverClienteSucesso(leadId, destino, origem);
      if (resultado) {
        setErro(resultado);
        setClientes((lista) => lista.map((c) => (c.id === leadId ? { ...c, ...anterior } : c)));
      }
    });
  }

  const aberto = clientes.find((c) => c.id === abertoId) ?? null;

  return (
    <>
      {erro && (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>
      )}
      <div className="scrollbar-kanban flex h-full gap-5 overflow-x-auto pb-2 pl-1 pr-1">
        {ETAPAS_SUCESSO.map((etapa) => {
          const doNivel = clientes.filter((c) => abasDoCliente(c).includes(etapa.valor));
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
                try {
                  const { id, origem } = JSON.parse(e.dataTransfer.getData("text/plain")) as {
                    id: string;
                    origem: EtapaSucesso;
                  };
                  if (id && origem) mover(id, etapa.valor, origem);
                } catch {
                  // soltou algo que não é um cliente: ignora
                }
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
                    <CardCliente
                      key={`${etapa.valor}-${cliente.id}`}
                      cliente={cliente}
                      aba={etapa.valor}
                      aoAbrir={() => setAbertoId(cliente.id)}
                      aoMover={(destino) => mover(cliente.id, destino, etapa.valor)}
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
}: {
  cliente: ClienteSucesso;
  aba: EtapaSucesso;
  aoAbrir: () => void;
  aoMover: (etapa: EtapaSucesso) => void;
}) {
  const status = STATUS_SUCESSO.find((s) => s.valor === cliente.status);
  const engajamento = ENGAJAMENTO_SUCESSO.find((s) => s.valor === cliente.engajamento);
  const renovacao = RENOVACAO_SUCESSO.find((s) => s.valor === cliente.renovacao);
  const dias = diasRestantes(cliente.prazo_final);
  const mes = mesAtual(cliente.vendido_em, cliente.prazo_final);

  return (
    <div
      draggable
      onDragStart={(e) => e.dataTransfer.setData("text/plain", JSON.stringify({ id: cliente.id, origem: aba }))}
      onClick={aoAbrir}
      className="cursor-pointer rounded-xl border border-neutral-200 bg-white p-3.5 shadow-sm transition hover:shadow-md active:cursor-grabbing"
    >
      <div className="flex items-start gap-3">
        <AvatarLead nome={cliente.nome} fotoUrl={cliente.foto_url} tamanho="h-10 w-10 text-xs" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {status && <span title={`Status: ${status.nome}`} className={`h-2.5 w-2.5 shrink-0 rounded-full ${status.ponto}`} />}
            <p className="truncate text-sm font-semibold text-neutral-900">{cliente.nome}</p>
          </div>
          {cliente.produto && <p className="truncate text-xs text-neutral-500">{cliente.produto}</p>}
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
        {cliente.depoimento && (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700">Depoimento ✓</span>
        )}
        {cliente.indicacao && (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700">Indicou ✓</span>
        )}
      </div>

      {/* Cópia (Renovação / Embaixador): o cliente continua em Acompanhamento; aqui só tira a cópia. */}
      {(aba === "renovacao" || aba === "fidelizacao") && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            aoMover("acompanhamento");
          }}
          className="mt-2 text-[11px] font-medium text-neutral-400 hover:text-neutral-600"
        >
          Tirar desta aba
        </button>
      )}

      {/* Pra quem não consegue arrastar (celular): mandar o cliente pra outra aba pela lista. */}
      {(aba === "onboarding" || aba === "acompanhamento") && (
        <select
          value={aba}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => aoMover(e.target.value as EtapaSucesso)}
          className="mt-2.5 w-full rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-xs text-neutral-700 md:hidden"
        >
          {ETAPAS_SUCESSO.map((e) => (
            <option key={e.valor} value={e.valor}>
              {e.valor === "renovacao" || e.valor === "fidelizacao" ? `Copiar para ${e.nome}` : e.nome}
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
}: {
  cliente: ClienteSucesso;
  aoFechar: () => void;
  aoSalvar: (c: ClienteSucesso) => void;
}) {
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
  const [emRenovacao, setEmRenovacao] = useState(cliente.em_renovacao);
  const [embaixador, setEmbaixador] = useState(cliente.embaixador);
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
        // Quem ainda está em Onboarding não tem cópias.
        em_renovacao: cliente.etapa === "acompanhamento" && emRenovacao,
        embaixador: cliente.etapa === "acompanhamento" && embaixador,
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
            <h3 className="truncate text-base font-semibold text-neutral-900">{cliente.nome}</h3>
            <p className="text-xs text-neutral-500">
              {[cliente.produto, cliente.valor_venda != null ? formatarMoeda(cliente.valor_venda) : null]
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

          {cliente.etapa === "acompanhamento" && (
            <div>
              <label className={rotulo}>Também aparece em</label>
              <div className="flex gap-5">
                <label className="flex items-center gap-2 text-sm text-neutral-700">
                  <input type="checkbox" checked={emRenovacao} onChange={(e) => setEmRenovacao(e.target.checked)} className="h-4 w-4" />
                  Renovação
                </label>
                <label className="flex items-center gap-2 text-sm text-neutral-700">
                  <input type="checkbox" checked={embaixador} onChange={(e) => setEmbaixador(e.target.checked)} className="h-4 w-4" />
                  Embaixador
                </label>
              </div>
              <p className="mt-1 text-[11px] text-neutral-400">O cliente continua em Acompanhamento.</p>
            </div>
          )}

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
