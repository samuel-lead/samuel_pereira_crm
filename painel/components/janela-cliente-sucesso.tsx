"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { NovasVendasCliente } from "@/components/novas-vendas-cliente";
import { ContextoLeadModalAtivo } from "@/components/contexto-lead-modal";
import { AvatarLead } from "@/components/avatar-lead";
import { LinkLead } from "@/components/link-lead";
import { JornadaCliente } from "@/components/jornada-cliente";
import type { VendaExtra } from "@/lib/leads/actions";
import type { ClienteSucesso } from "@/components/quadro-sucesso-cliente";
import {
  ETAPAS_SUCESSO,
  STATUS_SUCESSO,
  ENGAJAMENTO_SUCESSO,
  RENOVACAO_SUCESSO,
  tempoDeCasa,
  type EtapaSucesso,
} from "@/lib/sucesso-cliente/etapas";
import { MOTIVOS_NAO_RENOVOU, dataBR, primeiroNome, somarDias, hojeISO, type ItemJornada } from "@/lib/sucesso-cliente/jornada";
import { carregarComprasCliente, salvarDadosSucesso } from "@/lib/sucesso-cliente/actions";
import {
  alternarItemJornada,
  carregarJornadaCliente,
  criarJornadaCliente,
  registrarRenovacaoCliente,
  removerItemJornada,
  salvarItemJornada,
  salvarTextosJornada,
  type JornadaCarregada,
} from "@/lib/sucesso-cliente/jornada-actions";

function formatarMoeda(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarData(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function textoCompras(n: number) {
  return `${n} ${n === 1 ? "vez" : "vezes"}`;
}

const campo = "w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100";
const rotulo = "mb-1.5 block text-xs font-semibold text-neutral-700";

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

type Aba = "jornada" | "acompanhamento" | "compras";

export function JanelaClienteSucesso({
  cliente,
  aoFechar,
  aoSalvar,
  aoMudarCompras,
  aoMudarEncontros,
}: {
  cliente: ClienteSucesso;
  aoFechar: () => void;
  aoSalvar: (c: ClienteSucesso) => void;
  aoMudarCompras: (n: number) => void;
  aoMudarEncontros: (feitos: number, total: number) => void;
}) {
  const [aba, setAba] = useState<Aba>("jornada");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4" onClick={aoFechar}>
      <div
        className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 border-b border-neutral-100 px-5 pt-5">
          <div className="flex items-start gap-3">
            <AvatarLead nome={cliente.nome} fotoUrl={cliente.foto_url} tamanho="h-11 w-11 text-sm" />
            <div className="min-w-0 flex-1">
              <h3 className="break-words text-base font-semibold text-neutral-900">{cliente.nome}</h3>
              <p className="break-words text-xs text-neutral-500">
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
            <button
              type="button"
              onClick={aoFechar}
              aria-label="Fechar"
              className="-mr-1 -mt-1 shrink-0 rounded-lg px-2 py-1 text-lg leading-none text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
            >
              ×
            </button>
          </div>
          <div className="mt-4 flex gap-1">
            {(
              [
                { valor: "jornada", nome: "Jornada do cliente" },
                { valor: "acompanhamento", nome: "Acompanhamento" },
                { valor: "compras", nome: "Compras" },
              ] as const
            ).map((a) => (
              <button
                key={a.valor}
                type="button"
                onClick={() => setAba(a.valor)}
                className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm transition ${
                  aba === a.valor
                    ? "border-blue-600 font-semibold text-blue-700"
                    : "border-transparent font-medium text-neutral-500 hover:text-neutral-800"
                }`}
              >
                {a.nome}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {aba === "jornada" && <AbaJornada cliente={cliente} aoMudarEncontros={aoMudarEncontros} />}
          {aba === "acompanhamento" && <AbaAcompanhamento cliente={cliente} aoFechar={aoFechar} aoSalvar={aoSalvar} />}
          {aba === "compras" && <AbaCompras cliente={cliente} aoFechar={aoFechar} aoMudarCompras={aoMudarCompras} />}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Jornada
function AbaJornada({
  cliente,
  aoMudarEncontros,
}: {
  cliente: ClienteSucesso;
  aoMudarEncontros: (feitos: number, total: number) => void;
}) {
  const [j, setJ] = useState<JornadaCarregada | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ item: ItemJornada | null; tipo: "encontro" | "marco" } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [meta, setMeta] = useState("");
  const [resultado, setResultado] = useState("");
  const [salvandoTextos, iniciarTextos] = useTransition();
  const [, iniciar] = useTransition();

  const recarregar = useCallback(async () => {
    const r = await carregarJornadaCliente(cliente.id);
    setJ(r);
    if (r.dados) {
      const doCiclo = r.dados.itens.filter((i) => i.tipo === "encontro" && (!i.data || i.data >= r.dados!.inicio));
      aoMudarEncontros(doCiclo.filter((i) => i.feito).length, doCiclo.length);
    }
    return r;
  }, [cliente.id, aoMudarEncontros]);

  useEffect(() => {
    void recarregar().then((r) => {
      setMeta(r.dados?.meta ?? "");
      setResultado(r.dados?.resultado ?? "");
    });
    // carrega uma vez ao abrir a aba
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cliente.id]);

  if (!j) return <p className="px-5 py-8 text-sm text-neutral-500">Carregando a jornada…</p>;
  if (j.erro) return <p className="m-5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{j.erro}</p>;

  if (!j.dados) {
    return (
      <div className="px-5 py-10 text-center">
        <p className="text-sm font-semibold text-neutral-800">Este cliente ainda não tem jornada.</p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-neutral-500">
          A jornada mostra pro cliente o início e o fim, as fases, os encontros e o que esperar em cada etapa.
        </p>
        {erro && <p className="mx-auto mt-3 max-w-sm rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        <button
          type="button"
          onClick={() =>
            iniciar(async () => {
              const e = await criarJornadaCliente(cliente.id);
              if (e) setErro(e);
              else await recarregar();
            })
          }
          className="mt-4 rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800"
        >
          Criar jornada do cliente
        </button>
      </div>
    );
  }

  const dados = j.dados;
  const link = typeof window !== "undefined" && j.token ? `${window.location.origin}/jornada/${j.token}` : "";
  const telefone = (cliente.telefone_e164 ?? "").replace(/\D/g, "");
  const textoWhatsapp = `Olá, ${primeiroNome(cliente.nome)}! Preparei a sua jornada: como vai ser o acompanhamento, os encontros e o que esperar em cada etapa. Acesse por aqui: ${link}`;
  const ultimaNota = j.notas[0] ?? null;

  function copiar() {
    if (!link) return;
    void navigator.clipboard?.writeText(link).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    });
  }

  function salvarTextos(publicada = j!.publicada) {
    setErro(null);
    iniciarTextos(async () => {
      const e = await salvarTextosJornada(cliente.id, { meta, resultado, promessa: dados.promessa, publicada });
      if (e) setErro(e);
      else await recarregar();
    });
  }

  function alternar(item: ItemJornada) {
    if (!item.id) return;
    setErro(null);
    iniciar(async () => {
      const e = await alternarItemJornada(cliente.id, item.id!, !item.feito);
      if (e) setErro(e);
      await recarregar();
    });
  }

  return (
    <div className="space-y-6 bg-neutral-50 px-4 py-5 sm:px-6">
      {erro && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

      {/* Link do cliente */}
      <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-neutral-900">Link da jornada para o cliente</p>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-600">
            <input
              type="checkbox"
              checked={j.publicada}
              onChange={(e) => salvarTextos(e.target.checked)}
              className="h-4 w-4"
            />
            Link ativo
          </label>
        </div>
        <p className="mt-1 break-all rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-600">{link}</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" onClick={copiar} className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800">
            {copiado ? "Link copiado!" : "Copiar link"}
          </button>
          <a href={link} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">
            Ver como o cliente vê
          </a>
          {telefone && (
            <a
              href={`https://wa.me/${telefone}?text=${encodeURIComponent(textoWhatsapp)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              Mandar no WhatsApp
            </a>
          )}
        </div>
        {!j.publicada && <p className="mt-2 text-xs text-amber-700">O link está desativado: o cliente não consegue abrir.</p>}
        {ultimaNota && (
          <p className="mt-3 break-words rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">
            <span className="font-semibold">Última nota do cliente: {ultimaNota.nota} de 10</span> ({dataBR(ultimaNota.criado_em.slice(0, 10))})
            {ultimaNota.comentario ? ` — “${ultimaNota.comentario}”` : ""}
          </p>
        )}
      </section>

      {/* Meta e resultados */}
      <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
        <p className="text-sm font-semibold text-neutral-900">Meta e resultados</p>
        <p className="text-xs text-neutral-500">O cliente vê os dois na página dele.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className={rotulo}>Meta do cliente na jornada</label>
            <textarea value={meta} onChange={(e) => setMeta(e.target.value)} rows={3} className={campo} placeholder="Ex.: fechar 3 vendas por mês até o fim da jornada" />
          </div>
          <div>
            <label className={rotulo}>Resultados já conquistados</label>
            <textarea value={resultado} onChange={(e) => setResultado(e.target.value)} rows={3} className={campo} placeholder="Ex.: primeira venda no dia 20, agenda cheia" />
          </div>
        </div>
        <div className="mt-2.5 flex justify-end">
          <button
            type="button"
            onClick={() => salvarTextos()}
            disabled={salvandoTextos}
            className="rounded-lg bg-neutral-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-60"
          >
            {salvandoTextos ? "Salvando..." : "Salvar meta e resultados"}
          </button>
        </div>
      </section>

      <p className="text-xs font-semibold uppercase tracking-widest text-neutral-400">Como o cliente vê (você pode editar os encontros e marcos abaixo)</p>
      <div className="rounded-2xl bg-white p-4 shadow-sm sm:p-6">
        <JornadaCliente
          dados={{ ...dados, meta, resultado }}
          modo="editor"
          editor={{
            aoEditarItem: (item) => setEditando({ item, tipo: item.tipo }),
            aoAlternarItem: alternar,
            aoNovoItem: (tipo) => setEditando({ item: null, tipo }),
          }}
        />
      </div>

      {editando && (
        <EditorItem
          leadId={cliente.id}
          item={editando.item}
          tipo={editando.tipo}
          aoFechar={() => setEditando(null)}
          aoSalvar={async () => {
            setEditando(null);
            await recarregar();
          }}
        />
      )}
    </div>
  );
}

function EditorItem({
  leadId,
  item,
  tipo,
  aoFechar,
  aoSalvar,
}: {
  leadId: string;
  item: ItemJornada | null;
  tipo: "encontro" | "marco";
  aoFechar: () => void;
  aoSalvar: () => void | Promise<void>;
}) {
  const [titulo, setTitulo] = useState(item?.titulo ?? "");
  const [objetivo, setObjetivo] = useState(item?.objetivo ?? "");
  const [data, setData] = useState(item?.data ?? "");
  const [hora, setHora] = useState(item?.hora ?? "");
  const [resumo, setResumo] = useState(item?.resumo ?? "");
  const [link, setLink] = useState(item?.link ?? "");
  const [feito, setFeito] = useState(item?.feito ?? false);
  // Itens novos criados pelo Samuel já nascem com a data combinada; os do modelo, não.
  const [confirmado, setConfirmado] = useState(item ? item.confirmado : true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  function salvar() {
    setErro(null);
    iniciar(async () => {
      const e = await salvarItemJornada(leadId, {
        id: item?.id,
        tipo,
        titulo,
        objetivo: objetivo || null,
        data: data || null,
        hora: hora || null,
        resumo: resumo || null,
        link: link || null,
        feito,
        confirmado,
      });
      if (e) setErro(e);
      else await aoSalvar();
    });
  }

  function remover() {
    if (!item?.id) return;
    if (!window.confirm("Remover este item da jornada?")) return;
    iniciar(async () => {
      const e = await removerItemJornada(leadId, item.id!);
      if (e) setErro(e);
      else await aoSalvar();
    });
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-3 sm:p-4" onClick={aoFechar}>
      <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h4 className="text-base font-semibold text-neutral-900">
          {item ? "Editar" : "Novo"} {tipo === "encontro" ? "encontro" : "marco"}
        </h4>
        <div className="mt-4 space-y-3.5">
          <div>
            <label className={rotulo}>Título</label>
            <input value={titulo} onChange={(e) => setTitulo(e.target.value)} className={campo} maxLength={200} />
          </div>
          <div>
            <label className={rotulo}>Objetivo (o cliente vê)</label>
            <textarea value={objetivo} onChange={(e) => setObjetivo(e.target.value)} rows={2} className={campo} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={rotulo}>Data</label>
              <input type="date" value={data} onChange={(e) => setData(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} className={campo} />
            </div>
            <div>
              <label className={rotulo}>Hora (opcional)</label>
              <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={campo} />
            </div>
          </div>
          <div>
            <label className={rotulo}>O que foi trabalhado e próximos passos (o cliente vê quando estiver feito)</label>
            <textarea value={resumo} onChange={(e) => setResumo(e.target.value)} rows={4} className={campo} placeholder="Resumo do encontro" />
          </div>
          <div>
            <label className={rotulo}>Link do material ou da gravação (opcional)</label>
            <input value={link} onChange={(e) => setLink(e.target.value)} className={campo} placeholder="Cole o link" />
          </div>
          <label className="flex items-start gap-2 text-sm text-neutral-700">
            <input type="checkbox" checked={confirmado || feito} disabled={feito} onChange={(e) => setConfirmado(e.target.checked)} className="mt-0.5 h-4 w-4" />
            <span>
              Data combinada com o cliente
              <span className="block text-[11px] text-neutral-400">
                Só a data combinada gera aviso de atraso e aparece pro cliente como “seu próximo encontro”.
              </span>
            </span>
          </label>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input type="checkbox" checked={feito} onChange={(e) => setFeito(e.target.checked)} className="h-4 w-4" />
            Já foi feito
          </label>
        </div>
        {erro && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        <div className="mt-5 flex items-center justify-between gap-2">
          {item?.id ? (
            <button type="button" onClick={remover} disabled={salvando} className="rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50">
              Remover
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={aoFechar} className="rounded-lg border border-neutral-200 px-4 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-50">
              Cancelar
            </button>
            <button type="button" onClick={salvar} disabled={salvando} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-60">
              {salvando ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Acompanhamento
function AbaAcompanhamento({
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
  const [tambemEm, setTambemEm] = useState<EtapaSucesso[]>(cliente.tambem_em);
  const [proximoPasso, setProximoPasso] = useState(cliente.proximo_passo ?? "");
  const [proximoContato, setProximoContato] = useState(cliente.proximo_contato ?? "");
  const motivoAtual = cliente.motivo_perda ?? "";
  const motivoBase = MOTIVOS_NAO_RENOVOU.find((m) => motivoAtual.startsWith(m)) ?? "";
  const [motivo, setMotivo] = useState<string>(motivoBase);
  const [motivoDetalhe, setMotivoDetalhe] = useState(motivoBase ? motivoAtual.slice(motivoBase.length).replace(/^\s*[—-]\s*/, "") : motivoAtual);
  // Data do cancelamento (base do churn): cliente novo em "não renovou" começa em hoje; quem já estava
  // marcado sem data começa vazio, pra Samuel informar a data real.
  const [churnEm, setChurnEm] = useState(cliente.churn_em ?? (cliente.renovacao === "nao_renovou" ? "" : hojeISO()));
  const [novoPrazo, setNovoPrazo] = useState(() => somarDias(cliente.prazo_final && cliente.prazo_final > hojeISO() ? cliente.prazo_final : hojeISO(), 180));
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const [renovando, iniciarRenovacao] = useTransition();

  const sugestao = cliente.saude;
  const nomeSugestao = STATUS_SUCESSO.find((s) => s.valor === sugestao.nivel);
  const difere = status !== sugestao.nivel;

  function salvar() {
    setErro(null);
    const feitosNum = Number(feitos || 0);
    const totalNum = total.trim() === "" ? null : Number(total);
    if (renovacao === "nao_renovou" && !motivo) {
      setErro("Escolha o motivo de o cliente não ter renovado.");
      return;
    }
    if (renovacao === "nao_renovou" && !churnEm) {
      setErro("Informe a data em que o cliente cancelou.");
      return;
    }
    const motivoFinal = renovacao === "nao_renovou" ? [motivo, motivoDetalhe.trim()].filter(Boolean).join(" — ") : null;
    iniciar(async () => {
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
        proximo_passo: proximoPasso.trim() || null,
        proximo_contato: proximoContato || null,
        motivo_perda: motivoFinal,
        churn_em: renovacao === "nao_renovou" ? churnEm : null,
      };
      const resultado = await salvarDadosSucesso(cliente.id, dados);
      if (resultado) {
        setErro(resultado);
        return;
      }
      aoSalvar({
        ...cliente,
        ...dados,
        link_pasta: dados.link_pasta ? (/^https?:\/\//i.test(dados.link_pasta) ? dados.link_pasta : `https://${dados.link_pasta}`) : null,
      });
      aoFechar();
    });
  }

  function confirmarRenovacao() {
    setErro(null);
    iniciarRenovacao(async () => {
      const e = await registrarRenovacaoCliente(cliente.id, novoPrazo);
      if (e) {
        setErro(e);
        return;
      }
      // A renovação muda aba, prazo e jornada: recarrega a tela pra mostrar tudo certo.
      window.location.reload();
    });
  }

  return (
    <div className="px-5 py-5">
      <div className="space-y-4">
        {/* Saúde sugerida pelo sistema */}
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${nomeSugestao?.ponto}`} />
              <p className="text-sm font-semibold text-neutral-900">Sugestão do sistema: {nomeSugestao?.nome}</p>
              <span className="text-xs text-neutral-400">{sugestao.pontos}/100</span>
            </div>
            {difere && (
              <button
                type="button"
                onClick={() => setStatus(sugestao.nivel)}
                className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
              >
                Usar esta sugestão
              </button>
            )}
          </div>
          <p className="mt-1 break-words text-xs text-neutral-500">
            {sugestao.motivos.length > 0 ? `Por causa de: ${sugestao.motivos.join(", ")}.` : "Nenhum sinal de alerta: contato em dia, encontros em dia e bom engajamento."}
          </p>
        </div>

        <div>
          <label className={rotulo}>Status geral</label>
          <Opcoes opcoes={STATUS_SUCESSO} valor={status as never} aoEscolher={(v) => setStatus(v)} />
        </div>

        <div>
          <label className={rotulo}>Engajamento</label>
          <Opcoes opcoes={ENGAJAMENTO_SUCESSO} valor={engajamento as never} aoEscolher={(v) => setEngajamento(v)} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={rotulo}>Próximo passo com o cliente</label>
            <input value={proximoPasso} onChange={(e) => setProximoPasso(e.target.value)} className={campo} maxLength={200} placeholder="Ex.: Marcar o encontro 3" />
          </div>
          <div>
            <label className={rotulo}>Falar com ele em</label>
            <input type="date" value={proximoContato} onChange={(e) => setProximoContato(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} className={campo} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-3 sm:col-span-1">
            <label className={rotulo}>Prazo final</label>
            <input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} className={campo} />
          </div>
          {cliente.tem_jornada ? (
            <div className="col-span-3 sm:col-span-2">
              <label className={rotulo}>Encontros</label>
              <p className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-700">
                {cliente.encontros_feitos} de {cliente.encontros_total ?? "—"} feitos · contados pela jornada
              </p>
            </div>
          ) : (
            <>
              <div>
                <label className={rotulo}>Encontros feitos</label>
                <input type="number" min={0} value={feitos} onChange={(e) => setFeitos(e.target.value)} className={campo} />
              </div>
              <div>
                <label className={rotulo}>Total combinado</label>
                <input type="number" min={0} value={total} onChange={(e) => setTotal(e.target.value)} placeholder="—" className={campo} />
              </div>
            </>
          )}
        </div>

        <div>
          <label className={rotulo}>Link da pasta</label>
          <input type="text" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Cole o link da pasta do cliente" className={campo} />
          {cliente.link_pasta && (
            <a href={cliente.link_pasta} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs font-medium text-blue-600 hover:underline">
              Abrir pasta
            </a>
          )}
        </div>

        <div>
          <label className={rotulo}>
            Renovação{cliente.renovacoes > 0 ? ` · já renovou ${textoCompras(cliente.renovacoes)}` : ""}
          </label>
          <Opcoes opcoes={RENOVACAO_SUCESSO} valor={renovacao as never} aoEscolher={(v) => setRenovacao(v)} />

          {renovacao === "renovou" && (
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
              <p className="text-sm font-semibold text-emerald-900">Registrar a renovação</p>
              <p className="mt-0.5 text-xs text-emerald-800">
                Abre um novo ciclo da jornada (o histórico do ciclo anterior fica guardado), volta o cliente pra aba Acompanhamento e zera os avisos de renovação.
              </p>
              <div className="mt-2.5 flex flex-wrap items-end gap-2">
                <div>
                  <label className={rotulo}>Novo prazo final</label>
                  <input type="date" value={novoPrazo} onChange={(e) => setNovoPrazo(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} className={campo} />
                </div>
                <button
                  type="button"
                  onClick={confirmarRenovacao}
                  disabled={renovando}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {renovando ? "Registrando..." : "Confirmar renovação"}
                </button>
              </div>
            </div>
          )}

          {renovacao === "nao_renovou" && (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3.5">
              <p className="text-sm font-semibold text-red-900">Por que o cliente não renovou?</p>
              <p className="mt-0.5 text-xs text-red-800">Esse motivo é o que mais ensina a melhorar o produto.</p>
              <label className={`${rotulo} mt-2.5`}>Data em que cancelou (entra na taxa de churn)</label>
              <input
                type="date"
                value={churnEm}
                onChange={(e) => setChurnEm(e.target.value)}
                onClick={(e) => e.currentTarget.showPicker?.()}
                className={campo}
              />
              <select value={motivo} onChange={(e) => setMotivo(e.target.value)} className={`${campo} mt-2.5`}>
                <option value="">Escolha o motivo</option>
                {MOTIVOS_NAO_RENOVOU.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <textarea
                value={motivoDetalhe}
                onChange={(e) => setMotivoDetalhe(e.target.value)}
                rows={2}
                className={`${campo} mt-2`}
                placeholder="Detalhe, se quiser (opcional)"
              />
            </div>
          )}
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
                  onChange={(ev) => setTambemEm((lista) => (ev.target.checked ? [...lista, e.valor] : lista.filter((a) => a !== e.valor)))}
                  className="h-4 w-4"
                />
                {e.nome}
              </label>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-neutral-400">O cliente continua na aba dele e aparece aqui também, só quando você marcar.</p>
        </div>

        <div>
          <label className={rotulo}>Observação (só você vê)</label>
          <textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={3} className={campo} placeholder="Anotações sobre o cliente" />
        </div>
      </div>

      {erro && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={aoFechar} className="rounded-lg border border-neutral-200 px-4 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-50">
          Cancelar
        </button>
        <button type="button" onClick={salvar} disabled={salvando} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-60">
          {salvando ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Compras
function AbaCompras({
  cliente,
  aoFechar,
  aoMudarCompras,
}: {
  cliente: ClienteSucesso;
  aoFechar: () => void;
  aoMudarCompras: (n: number) => void;
}) {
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
    // carrega uma vez ao abrir a aba
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cliente.id]);

  return (
    <div className="px-5 py-5">
      <div className="rounded-xl border border-green-200 bg-green-50 p-3">
        <p className="text-sm font-semibold text-green-900">Compras deste cliente · {textoCompras(cliente.compras)}</p>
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
    </div>
  );
}
