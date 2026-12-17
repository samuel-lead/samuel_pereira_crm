"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  adicionarNotaRepresentante,
  cadastrarLeadRepresentante,
  carregarLeadRepresentante,
  desfazerPropostaRepresentante,
  desfazerVendaRepresentante,
  registrarPropostaRepresentante,
  editarLeadRepresentante,
  recarregarRepresentante,
  registrarVendaRepresentante,
  type DadosRepresentante,
  type FichaLead,
  type LeadRepresentante,
} from "@/lib/representantes/publico-actions";

// Tela do representante no celular (sem login): quase um CRM de bolso. Lista dos leads dele,
// cadastro (com data retroativa), ficha do lead (dados, etapa, anotações) e venda (também com data).
const SUGESTOES = ["Indicação", "Visita na loja", "Evento / feira", "Redes sociais", "Cliente antigo"];
const FUSO = "America/Sao_Paulo";

const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: FUSO });
const mesSP = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: FUSO }).slice(0, 7);
const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO });
const dataInput = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: FUSO });
const dataHoraBR = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

function paraNumero(texto: string): number {
  const limpo = texto.replace(/[^\d,.-]/g, "");
  if (!limpo) return NaN;
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  return Number(normal);
}

function dinheiro(v: number | null) {
  return (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarTelefone(tel: string | null) {
  if (!tel) return "";
  const d = tel.replace(/\D/g, "").replace(/^55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return tel;
}

const campo =
  "w-full rounded-xl border border-neutral-300 bg-white px-4 py-3 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200";
const rotulo = "mb-1 block text-sm font-medium text-neutral-700";
const botaoPrincipal = "w-full rounded-xl bg-blue-600 px-4 py-3.5 text-base font-semibold text-white shadow-sm active:bg-blue-700 disabled:opacity-60";
const botaoSecundario = "rounded-xl border border-neutral-300 bg-white px-4 py-3 text-base font-medium text-neutral-700";

// "De onde veio": escolhe uma opção ou toca em "Outro" e digita qual é (Samuel, 17/12/26).
function CampoOrigem({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  const [outro, setOutro] = useState(!!valor && !SUGESTOES.includes(valor));
  const chip = (ativo: boolean) =>
    `rounded-full border px-4 py-2 text-sm font-medium ${ativo ? "border-blue-600 bg-blue-600 text-white" : "border-neutral-300 bg-white text-neutral-700"}`;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {SUGESTOES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setOutro(false);
              aoMudar(s);
            }}
            className={chip(!outro && valor === s)}
          >
            {s}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setOutro(true);
            if (SUGESTOES.includes(valor)) aoMudar("");
          }}
          className={chip(outro)}
        >
          Outro
        </button>
      </div>
      {outro && (
        <input
          className={`${campo} mt-3`}
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
          placeholder="Digite de onde veio esse lead"
          autoComplete="off"
          autoFocus
          maxLength={80}
        />
      )}
    </div>
  );
}

function CampoData({ valor, aoMudar, minimo }: { valor: string; aoMudar: (v: string) => void; minimo?: string }) {
  return (
    <input
      type="date"
      className={campo}
      value={valor}
      max={hojeSP()}
      min={minimo}
      onChange={(e) => aoMudar(e.target.value)}
      onClick={(e) => {
        try {
          (e.currentTarget as HTMLInputElement).showPicker?.();
        } catch {
          /* navegador sem calendário próprio */
        }
      }}
    />
  );
}

function Aviso({ aviso }: { aviso: { ok: boolean; texto: string } | null }) {
  if (!aviso) return null;
  return (
    <p className={`rounded-xl px-4 py-3 text-sm font-medium ${aviso.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
      {aviso.texto}
    </p>
  );
}

type Tela = { v: "lista" } | { v: "novo" } | { v: "ficha"; id: string };

export function RepresentanteApp({ token, inicial }: { token: string; inicial: DadosRepresentante }) {
  const [dados, setDados] = useState(inicial);
  const [tela, setTela] = useState<Tela>({ v: "lista" });
  const [aviso, setAviso] = useState<string | null>(null);

  const atualizar = useCallback(async () => {
    const novos = await recarregarRepresentante(token);
    if (novos) setDados(novos);
  }, [token]);

  // Botão "voltar" do celular volta pra lista, em vez de sair do app.
  useEffect(() => {
    function aoVoltar(e: PopStateEvent) {
      const s = e.state as Tela | null;
      setTela(s && (s.v === "novo" || s.v === "ficha") ? s : { v: "lista" });
    }
    window.addEventListener("popstate", aoVoltar);
    return () => window.removeEventListener("popstate", aoVoltar);
  }, []);

  function abrir(t: Tela) {
    window.history.pushState(t, "");
    setTela(t);
    window.scrollTo({ top: 0 });
  }

  function voltar() {
    if (window.history.state) window.history.back();
    else setTela({ v: "lista" });
  }

  function mostrarAviso(texto: string) {
    setAviso(texto);
    setTimeout(() => setAviso(null), 4000);
  }

  return (
    <div className="space-y-4">
      {aviso && (
        <div className="fixed inset-x-4 top-4 z-50 mx-auto max-w-md rounded-xl bg-blue-700 px-4 py-3 text-center text-sm font-medium text-white shadow-lg">
          {aviso}
        </div>
      )}
      {tela.v === "lista" && <Lista token={token} dados={dados} aoNovo={() => abrir({ v: "novo" })} aoAbrir={(id) => abrir({ v: "ficha", id })} />}
      {tela.v === "novo" && (
        <NovoLead
          token={token}
          aoVoltar={voltar}
          aoSalvar={async (m) => {
            await atualizar();
            voltar();
            mostrarAviso(m);
          }}
        />
      )}
      {tela.v === "ficha" && (
        <Ficha
          token={token}
          leadId={tela.id}
          aoVoltar={voltar}
          aoMudar={async (m) => {
            await atualizar();
            if (m) mostrarAviso(m);
          }}
        />
      )}
    </div>
  );
}

// ───────────────────────────── Lista ─────────────────────────────

function Lista({
  token: _token,
  dados,
  aoNovo,
  aoAbrir,
}: {
  token: string;
  dados: DadosRepresentante;
  aoNovo: () => void;
  aoAbrir: (id: string) => void;
}) {
  const [filtro, setFiltro] = useState<"todos" | "sem" | "propostas" | "vendidos">("todos");
  const [busca, setBusca] = useState("");

  const resumo = useMemo(() => {
    const mes = hojeSP().slice(0, 7);
    const doMes = dados.leads.filter((l) => mesSP(l.criado_em) === mes);
    const vendasMes = dados.leads.filter((l) => l.vendido && l.vendido_em && mesSP(l.vendido_em) === mes);
    const vendidos = dados.leads.filter((l) => l.vendido);
    const propostasMes = dados.leads.filter((l) => l.proposta_em && mesSP(l.proposta_em) === mes);
    return {
      leadsMes: doMes.length,
      propostasMes: propostasMes.length,
      propostas: dados.leads.filter((l) => l.proposta_em).length,
      vendasMes: vendasMes.length,
      valorMes: vendasMes.reduce((s, l) => s + (l.valor ?? 0), 0),
      leads: dados.leads.length,
      vendas: vendidos.length,
      valor: vendidos.reduce((s, l) => s + (l.valor ?? 0), 0),
    };
  }, [dados.leads]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, "");
    return dados.leads.filter((l) => {
      if (filtro === "sem" && (l.vendido || l.proposta)) return false;
      if (filtro === "propostas" && !l.proposta) return false;
      if (filtro === "vendidos" && !l.vendido) return false;
      if (!termo) return true;
      return l.nome.toLowerCase().includes(termo) || (digitos.length >= 3 && (l.telefone ?? "").includes(digitos));
    });
  }, [dados.leads, filtro, busca]);

  const chip = (ativo: boolean) =>
    `rounded-full border px-4 py-2 text-sm font-medium ${ativo ? "border-blue-600 bg-blue-600 text-white" : "border-neutral-300 bg-white text-neutral-700"}`;

  return (
    <>
      <header className="rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 px-5 py-5 text-white shadow-md">
        <p className="text-xs font-medium uppercase tracking-widest text-blue-100">{dados.empresa}</p>
        <h1 className="mt-1 text-2xl font-semibold">Olá, {dados.nome.split(" ")[0]}</h1>
        <p className="mt-4 text-xs font-medium uppercase tracking-wider text-blue-100">Este mês</p>
        <div className="mt-1 grid grid-cols-3 divide-x divide-white/15 text-center">
          <div>
            <p className="text-2xl font-semibold">{resumo.leadsMes}</p>
            <p className="text-xs text-blue-100">leads</p>
          </div>
          <div>
            <p className="text-2xl font-semibold">{resumo.propostasMes}</p>
            <p className="text-xs text-blue-100">propostas</p>
          </div>
          <div>
            <p className="text-2xl font-semibold">{resumo.vendasMes}</p>
            <p className="text-xs text-blue-100">vendas</p>
          </div>
        </div>
        <p className="mt-3 text-center text-sm text-blue-100">
          Vendido no mês: <span className="font-semibold text-white">{dinheiro(resumo.valorMes)}</span>
        </p>
        <p className="mt-4 border-t border-white/15 pt-3 text-center text-xs text-blue-100">
          Total: {resumo.leads} lead{resumo.leads === 1 ? "" : "s"} · {resumo.propostas} proposta{resumo.propostas === 1 ? "" : "s"} · {resumo.vendas} venda{resumo.vendas === 1 ? "" : "s"} · {dinheiro(resumo.valor)}
        </p>
      </header>

      <button type="button" onClick={aoNovo} className={botaoPrincipal}>
        + Novo lead
      </button>

      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-lg font-semibold text-neutral-900">Meus leads</h2>
          <span className="text-sm text-neutral-500">{filtrados.length}</span>
        </div>
        <input className={campo} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou WhatsApp" />
        <div className="flex gap-2 overflow-x-auto pb-1 [&>button]:shrink-0">
          <button type="button" className={chip(filtro === "todos")} onClick={() => setFiltro("todos")}>
            Todos
          </button>
          <button type="button" className={chip(filtro === "sem")} onClick={() => setFiltro("sem")}>
            Sem proposta
          </button>
          <button type="button" className={chip(filtro === "propostas")} onClick={() => setFiltro("propostas")}>
            Propostas
          </button>
          <button type="button" className={chip(filtro === "vendidos")} onClick={() => setFiltro("vendidos")}>
            Vendidos
          </button>
        </div>

        {filtrados.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-neutral-300 bg-white px-5 py-8 text-center text-sm text-neutral-500">
            {dados.leads.length === 0 ? "Nenhum lead ainda. Toque em “Novo lead” para cadastrar o primeiro." : "Nenhum lead encontrado."}
          </p>
        ) : (
          filtrados.map((l) => <CartaoLead key={l.id} lead={l} aoAbrir={() => aoAbrir(l.id)} />)
        )}
      </section>
    </>
  );
}

function CartaoLead({ lead, aoAbrir }: { lead: LeadRepresentante; aoAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={aoAbrir}
      className="block w-full rounded-2xl border border-neutral-200 bg-white p-4 text-left shadow-sm active:bg-neutral-50"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-base font-semibold text-neutral-900">{lead.nome}</p>
          <p className="text-sm text-neutral-500">{formatarTelefone(lead.telefone)}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
            lead.vendido ? "bg-emerald-50 text-emerald-700" : lead.proposta ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700"
          }`}
        >
          {lead.etapa}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-neutral-500">
        <span>Cadastrado em {dataBR(lead.criado_em)}</span>
        {lead.vendido ? (
          <span className="font-semibold text-emerald-700">
            {dinheiro(lead.valor)}
            {lead.vendido_em ? ` · ${dataBR(lead.vendido_em)}` : ""}
          </span>
        ) : lead.proposta ? (
          <span className="font-semibold text-amber-700">
            Proposta {dinheiro(lead.proposta_valor)}
            {lead.proposta_em ? ` · ${dataBR(lead.proposta_em)}` : ""}
          </span>
        ) : lead.veio_de ? (
          <span>{lead.veio_de}</span>
        ) : null}
      </div>
    </button>
  );
}

// ───────────────────────────── Novo lead ─────────────────────────────

function NovoLead({ token, aoVoltar, aoSalvar }: { token: string; aoVoltar: () => void; aoSalvar: (mensagem: string) => Promise<void> }) {
  const [nome, setNome] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [veioDe, setVeioDe] = useState("");
  const [observacao, setObservacao] = useState("");
  const [data, setData] = useState(hojeSP());
  const [situacao, setSituacao] = useState<"lead" | "proposta" | "venda">("lead");
  const [valor, setValor] = useState("");
  const [dataVenda, setDataVenda] = useState(hojeSP());
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setAviso(null);
    let valorNum = NaN;
    if (situacao !== "lead") {
      valorNum = paraNumero(valor);
      if (!Number.isFinite(valorNum) || valorNum <= 0) {
        setAviso({ ok: false, texto: situacao === "venda" ? "Escreva o valor da venda." : "Escreva o valor da proposta." });
        return;
      }
    }
    iniciar(async () => {
      const r = await cadastrarLeadRepresentante(token, nome, whatsapp, veioDe, observacao, data);
      if (!r.ok) {
        setAviso({ ok: false, texto: r.mensagem });
        return;
      }
      if (situacao !== "lead" && r.leadId) {
        const v =
          situacao === "venda"
            ? await registrarVendaRepresentante(token, r.leadId, valorNum, dataVenda)
            : await registrarPropostaRepresentante(token, r.leadId, valorNum, dataVenda, "");
        if (!v.ok) {
          setAviso({ ok: false, texto: `Lead cadastrado, mas a ${situacao === "venda" ? "venda" : "proposta"} não foi registrada: ${v.mensagem} Abra o lead na lista para registrar.` });
          return;
        }
        await aoSalvar(situacao === "venda" ? "Lead e venda cadastrados!" : "Lead e proposta cadastrados!");
        return;
      }
      await aoSalvar(r.mensagem);
    });
  }

  return (
    <form onSubmit={salvar} className="space-y-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={aoVoltar} className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-base text-neutral-700" aria-label="Voltar">
          ←
        </button>
        <h1 className="text-xl font-semibold text-neutral-900">Novo lead</h1>
      </div>

      <div className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
        <div>
          <label className={rotulo}>Nome</label>
          <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do cliente" autoComplete="off" />
        </div>
        <div>
          <label className={rotulo}>WhatsApp</label>
          <input className={campo} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(11) 99999-9999" inputMode="tel" autoComplete="off" />
        </div>
        <div>
          <label className={rotulo}>De onde veio</label>
          <CampoOrigem valor={veioDe} aoMudar={setVeioDe} />
        </div>
        <div>
          <label className={rotulo}>Data de cadastro</label>
          <CampoData valor={data} aoMudar={(v) => setData(v || hojeSP())} />
          <p className="mt-1 text-xs text-neutral-500">Hoje, ou uma data anterior se o lead é mais antigo.</p>
        </div>
        <div>
          <label className={rotulo}>Observação</label>
          <textarea className={`${campo} min-h-24`} value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="O que ele precisa, quantas gôndolas, melhor horário..." />
        </div>
      </div>

      <div className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
        <div>
          <p className="text-base font-semibold text-neutral-900">Em que pé está esse lead?</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {(
              [
                ["lead", "Só cadastrar"],
                ["proposta", "Já enviei proposta"],
                ["venda", "Já vendi"],
              ] as const
            ).map(([k, rot]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSituacao(k)}
                className={`rounded-xl border px-2 py-3 text-sm font-semibold leading-tight ${
                  situacao === k
                    ? k === "venda"
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : k === "proposta"
                        ? "border-amber-500 bg-amber-500 text-white"
                        : "border-blue-600 bg-blue-600 text-white"
                    : "border-neutral-300 bg-white text-neutral-700"
                }`}
              >
                {rot}
              </button>
            ))}
          </div>
        </div>
        {situacao !== "lead" && (
          <>
            <div>
              <label className={rotulo}>{situacao === "venda" ? "Valor da venda (R$)" : "Valor da proposta (R$)"}</label>
              <input className={campo} value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="Ex.: 12.500" />
            </div>
            <div>
              <label className={rotulo}>{situacao === "venda" ? "Data da venda" : "Data da proposta"}</label>
              <CampoData valor={dataVenda} aoMudar={(v) => setDataVenda(v || hojeSP())} />
              <p className="mt-1 text-xs text-neutral-500">Se foi em outro mês, escolha a data em que aconteceu.</p>
            </div>
          </>
        )}
      </div>

      <Aviso aviso={aviso} />
      <button type="submit" disabled={pendente} className={botaoPrincipal}>
        {pendente ? "Salvando..." : situacao === "venda" ? "Cadastrar lead e venda" : situacao === "proposta" ? "Cadastrar lead e proposta" : "Cadastrar lead"}
      </button>
    </form>
  );
}

// ───────────────────────────── Ficha do lead ─────────────────────────────

function Ficha({ token, leadId, aoVoltar, aoMudar }: { token: string; leadId: string; aoVoltar: () => void; aoMudar: (mensagem?: string) => Promise<void> }) {
  const [ficha, setFicha] = useState<FichaLead | null>(null);
  const [erro, setErro] = useState(false);
  const [editando, setEditando] = useState(false);
  const [modo, setModo] = useState<null | "proposta" | "venda">(null);

  const carregar = useCallback(async () => {
    const f = await carregarLeadRepresentante(token, leadId);
    if (f) setFicha(f);
    else setErro(true);
  }, [token, leadId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function depoisDeMudar(mensagem?: string) {
    setEditando(false);
    setModo(null);
    await carregar();
    await aoMudar(mensagem);
  }

  const topo = (
    <div className="flex items-center gap-3">
      <button type="button" onClick={aoVoltar} className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-base text-neutral-700" aria-label="Voltar">
        ←
      </button>
      <h1 className="min-w-0 break-words text-xl font-semibold text-neutral-900">{ficha?.nome ?? "Lead"}</h1>
    </div>
  );

  if (erro) {
    return (
      <div className="space-y-4">
        {topo}
        <p className="rounded-2xl bg-white px-5 py-8 text-center text-sm text-neutral-500">Não consegui abrir esse lead.</p>
      </div>
    );
  }
  if (!ficha) {
    return (
      <div className="space-y-4">
        {topo}
        <p className="px-1 text-sm text-neutral-500">Carregando...</p>
      </div>
    );
  }

  const tel = (ficha.telefone ?? "").replace(/\D/g, "");

  return (
    <div className="space-y-4">
      {topo}

      <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-lg font-semibold text-neutral-900">{formatarTelefone(ficha.telefone)}</p>
            <p className="text-sm text-neutral-500">Cadastrado em {dataBR(ficha.criado_em)}</p>
          </div>
          <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${ficha.vendido ? "bg-emerald-50 text-emerald-700" : ficha.proposta ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700"}`}>
            {ficha.etapa}
          </span>
        </div>
        {tel && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <a href={`https://wa.me/${tel}`} target="_blank" rel="noreferrer" className="rounded-xl bg-emerald-600 px-4 py-3 text-center text-base font-semibold text-white">
              WhatsApp
            </a>
            <a href={`tel:+${tel}`} className={`${botaoSecundario} text-center`}>
              Ligar
            </a>
          </div>
        )}
        <dl className="mt-4 divide-y divide-neutral-100 text-sm">
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-neutral-500">De onde veio</dt>
            <dd className="text-right font-medium text-neutral-900">{ficha.veio_de || "Não informado"}</dd>
          </div>
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-neutral-500">Etapa na empresa</dt>
            <dd className="text-right font-medium text-neutral-900">{ficha.etapa}</dd>
          </div>
        </dl>
        {!editando && (
          <button type="button" onClick={() => setEditando(true)} className="mt-2 text-sm font-medium text-neutral-600 underline">
            Editar dados
          </button>
        )}
      </section>

      {editando && <EditarDados token={token} ficha={ficha} aoCancelar={() => setEditando(false)} aoSalvar={depoisDeMudar} />}

      <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-neutral-900">Andamento</h2>
        <ol className="mt-4 space-y-5">
          {/* 1. Lead cadastrado */}
          <li className="flex gap-3">
            <Marcador feito cor="bg-blue-600" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-neutral-900">Lead cadastrado</p>
              <p className="text-sm text-neutral-500">{dataBR(ficha.criado_em)}</p>
            </div>
          </li>

          {/* 2. Proposta */}
          <li className="flex gap-3">
            <Marcador feito={ficha.tem_proposta} cor="bg-amber-500" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-neutral-900">Proposta</p>
              {modo === "proposta" ? (
                <FormProposta token={token} ficha={ficha} aoCancelar={() => setModo(null)} aoSalvar={depoisDeMudar} />
              ) : ficha.tem_proposta ? (
                <div className="mt-1 space-y-2">
                  <p className="text-xl font-semibold text-amber-700">{dinheiro(ficha.proposta_valor)}</p>
                  {ficha.proposta_em && <p className="text-sm text-neutral-500">Enviada em {dataBR(ficha.proposta_em)}</p>}
                  {ficha.proposta_obs && <p className="whitespace-pre-wrap break-words text-sm text-neutral-700">{ficha.proposta_obs}</p>}
                  <div className="flex flex-wrap gap-4 text-sm">
                    <button type="button" onClick={() => setModo("proposta")} className="font-medium text-blue-700 underline">
                      Corrigir valor ou data
                    </button>
                    {!ficha.vendido && <DesfazerProposta token={token} leadId={ficha.id} aoDesfazer={() => depoisDeMudar("Proposta desfeita.")} />}
                  </div>
                </div>
              ) : ficha.vendido ? (
                <p className="text-sm text-neutral-400">Sem proposta registrada</p>
              ) : (
                <button type="button" onClick={() => setModo("proposta")} className="mt-2 w-full rounded-xl bg-amber-500 px-4 py-3.5 text-base font-semibold text-white">
                  Registrar proposta
                </button>
              )}
            </div>
          </li>

          {/* 3. Venda */}
          <li className="flex gap-3">
            <Marcador feito={ficha.vendido} cor="bg-emerald-600" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-neutral-900">Venda</p>
              {modo === "venda" ? (
                <FormVenda token={token} ficha={ficha} aoCancelar={() => setModo(null)} aoSalvar={depoisDeMudar} />
              ) : ficha.vendido ? (
                <div className="mt-1 space-y-2">
                  <p className="text-xl font-semibold text-emerald-700">{dinheiro(ficha.valor)}</p>
                  {ficha.vendido_em && <p className="text-sm text-neutral-500">Vendido em {dataBR(ficha.vendido_em)}</p>}
                  <div className="flex flex-wrap gap-4 text-sm">
                    <button type="button" onClick={() => setModo("venda")} className="font-medium text-blue-700 underline">
                      Corrigir valor ou data
                    </button>
                    <DesfazerVenda token={token} leadId={ficha.id} aoDesfazer={() => depoisDeMudar("Venda desfeita.")} />
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setModo("venda")} className="mt-2 w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-semibold text-white">
                  Registrar venda
                </button>
              )}
            </div>
          </li>
        </ol>
      </section>

      <Anotacoes token={token} ficha={ficha} aoSalvar={depoisDeMudar} />
    </div>
  );
}

function EditarDados({ token, ficha, aoCancelar, aoSalvar }: { token: string; ficha: FichaLead; aoCancelar: () => void; aoSalvar: (m?: string) => Promise<void> }) {
  const [nome, setNome] = useState(ficha.nome);
  const [whatsapp, setWhatsapp] = useState(formatarTelefone(ficha.telefone));
  const [veioDe, setVeioDe] = useState(ficha.veio_de ?? "");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setAviso(null);
    iniciar(async () => {
      const r = await editarLeadRepresentante(token, ficha.id, nome, whatsapp, veioDe);
      if (!r.ok) {
        setAviso({ ok: false, texto: r.mensagem });
        return;
      }
      await aoSalvar(r.mensagem);
    });
  }

  return (
    <form onSubmit={salvar} className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-semibold text-neutral-900">Editar dados</h2>
      <div>
        <label className={rotulo}>Nome</label>
        <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} />
      </div>
      <div>
        <label className={rotulo}>WhatsApp</label>
        <input className={campo} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} inputMode="tel" />
      </div>
      <div>
        <label className={rotulo}>De onde veio</label>
        <CampoOrigem valor={veioDe} aoMudar={setVeioDe} />
      </div>
      <Aviso aviso={aviso} />
      <div className="flex gap-2">
        <button type="submit" disabled={pendente} className={`${botaoPrincipal} flex-1`}>
          {pendente ? "Salvando..." : "Salvar"}
        </button>
        <button type="button" onClick={aoCancelar} className={botaoSecundario}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function Marcador({ feito, cor }: { feito: boolean; cor: string }) {
  return (
    <span
      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${feito ? `${cor} text-white` : "border-2 border-neutral-300 bg-white text-transparent"}`}
      aria-hidden
    >
      ✓
    </span>
  );
}

function FormProposta({ token, ficha, aoCancelar, aoSalvar }: { token: string; ficha: FichaLead; aoCancelar: () => void; aoSalvar: (m?: string) => Promise<void> }) {
  const [valor, setValor] = useState(ficha.tem_proposta && ficha.proposta_valor ? String(ficha.proposta_valor).replace(".", ",") : "");
  const [data, setData] = useState(ficha.tem_proposta && ficha.proposta_em ? dataInput(ficha.proposta_em) : hojeSP());
  const [obs, setObs] = useState(ficha.proposta_obs ?? "");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  function confirmar() {
    setAviso(null);
    const n = paraNumero(valor);
    if (!Number.isFinite(n) || n <= 0) {
      setAviso({ ok: false, texto: "Escreva o valor da proposta." });
      return;
    }
    iniciar(async () => {
      const r = await registrarPropostaRepresentante(token, ficha.id, n, data, obs);
      if (!r.ok) {
        setAviso({ ok: false, texto: r.mensagem });
        return;
      }
      await aoSalvar(ficha.tem_proposta ? "Proposta corrigida." : "Proposta registrada!");
    });
  }

  return (
    <div className="mt-2 space-y-3">
      <div>
        <label className={rotulo}>Valor da proposta (R$)</label>
        <input className={campo} value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="Ex.: 12.500" autoFocus />
      </div>
      <div>
        <label className={rotulo}>Data da proposta</label>
        <CampoData valor={data} aoMudar={(v) => setData(v || hojeSP())} />
        <p className="mt-1 text-xs text-neutral-500">Se foi em outro mês, escolha a data em que aconteceu.</p>
      </div>
      <div>
        <label className={rotulo}>Observação (opcional)</label>
        <textarea className={`${campo} min-h-20`} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Condições, prazo, o que foi combinado..." maxLength={500} />
      </div>
      <Aviso aviso={aviso} />
      <div className="flex gap-2">
        <button type="button" onClick={confirmar} disabled={pendente} className="flex-1 rounded-xl bg-amber-500 px-4 py-3.5 text-base font-semibold text-white disabled:opacity-60">
          {pendente ? "Salvando..." : ficha.tem_proposta ? "Salvar correção" : "Confirmar proposta"}
        </button>
        <button type="button" onClick={aoCancelar} className={botaoSecundario}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

function DesfazerProposta({ token, leadId, aoDesfazer }: { token: string; leadId: string; aoDesfazer: () => Promise<void> }) {
  const [confirmando, setConfirmando] = useState(false);
  const [pendente, iniciar] = useTransition();
  if (!confirmando) {
    return (
      <button type="button" onClick={() => setConfirmando(true)} className="font-medium text-red-600 underline">
        Desfazer proposta
      </button>
    );
  }
  return (
    <span className="flex items-center gap-3">
      <span className="text-neutral-600">Desfazer mesmo?</span>
      <button
        type="button"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const r = await desfazerPropostaRepresentante(token, leadId);
            if (r.ok) await aoDesfazer();
            else setConfirmando(false);
          })
        }
        className="font-semibold text-red-600 underline"
      >
        Sim
      </button>
      <button type="button" onClick={() => setConfirmando(false)} className="font-medium text-neutral-600 underline">
        Não
      </button>
    </span>
  );
}

function FormVenda({ token, ficha, aoCancelar, aoSalvar }: { token: string; ficha: FichaLead; aoCancelar: () => void; aoSalvar: (m?: string) => Promise<void> }) {
  const [valor, setValor] = useState(
    ficha.vendido && ficha.valor ? String(ficha.valor).replace(".", ",") : ficha.proposta_valor ? String(ficha.proposta_valor).replace(".", ",") : ""
  );
  const [data, setData] = useState(ficha.vendido && ficha.vendido_em ? dataInput(ficha.vendido_em) : hojeSP());
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  function confirmar() {
    setAviso(null);
    const n = paraNumero(valor);
    if (!Number.isFinite(n) || n <= 0) {
      setAviso({ ok: false, texto: "Escreva o valor da venda." });
      return;
    }
    iniciar(async () => {
      const r = await registrarVendaRepresentante(token, ficha.id, n, data);
      if (!r.ok) {
        setAviso({ ok: false, texto: r.mensagem });
        return;
      }
      await aoSalvar(ficha.vendido ? "Venda corrigida." : "Venda registrada! Parabéns.");
    });
  }

  return (
    <div className="mt-2 space-y-3">
      <div>
        <label className={rotulo}>Valor da venda (R$)</label>
        <input className={campo} value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="Ex.: 12.500" autoFocus />
      </div>
      <div>
        <label className={rotulo}>Data da venda</label>
        <CampoData valor={data} aoMudar={(v) => setData(v || hojeSP())} />
        <p className="mt-1 text-xs text-neutral-500">Se a venda foi em outro mês, escolha a data em que aconteceu.</p>
      </div>
      <Aviso aviso={aviso} />
      <div className="flex gap-2">
        <button type="button" onClick={confirmar} disabled={pendente} className="flex-1 rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-semibold text-white disabled:opacity-60">
          {pendente ? "Salvando..." : ficha.vendido ? "Salvar correção" : "Confirmar venda"}
        </button>
        <button type="button" onClick={aoCancelar} className={botaoSecundario}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

function DesfazerVenda({ token, leadId, aoDesfazer }: { token: string; leadId: string; aoDesfazer: () => Promise<void> }) {
  const [confirmando, setConfirmando] = useState(false);
  const [pendente, iniciar] = useTransition();
  if (!confirmando) {
    return (
      <button type="button" onClick={() => setConfirmando(true)} className="font-medium text-red-600 underline">
        Desfazer venda
      </button>
    );
  }
  return (
    <span className="flex items-center gap-3">
      <span className="text-neutral-600">Desfazer mesmo?</span>
      <button
        type="button"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const r = await desfazerVendaRepresentante(token, leadId);
            if (r.ok) await aoDesfazer();
            else setConfirmando(false);
          })
        }
        className="font-semibold text-red-600 underline"
      >
        Sim
      </button>
      <button type="button" onClick={() => setConfirmando(false)} className="font-medium text-neutral-600 underline">
        Não
      </button>
    </span>
  );
}

function Anotacoes({ token, ficha, aoSalvar }: { token: string; ficha: FichaLead; aoSalvar: (m?: string) => Promise<void> }) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setAviso(null);
    iniciar(async () => {
      const r = await adicionarNotaRepresentante(token, ficha.id, texto);
      if (!r.ok) {
        setAviso({ ok: false, texto: r.mensagem });
        return;
      }
      setTexto("");
      await aoSalvar();
    });
  }

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-semibold text-neutral-900">Histórico e anotações</h2>
      <p className="text-xs text-neutral-500">Da mais recente para a mais antiga.</p>
      <form onSubmit={salvar} className="mt-3 space-y-2">
        <textarea className={`${campo} min-h-20`} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva uma anotação sobre esse lead..." />
        <Aviso aviso={aviso} />
        <button type="submit" disabled={pendente || !texto.trim()} className={botaoPrincipal}>
          {pendente ? "Salvando..." : "Salvar anotação"}
        </button>
      </form>
      {ficha.notas.length > 0 && (
        <ul className="mt-5 space-y-3 border-l-2 border-neutral-200 pl-4">
          {ficha.notas.map((n) => {
            const evento = /^(📄|💰|↩️)/u.test(n.texto);
            return (
              <li key={n.id} className="relative">
                <span className={`absolute -left-[23px] top-1.5 h-3 w-3 rounded-full border-2 border-white ${evento ? "bg-blue-600" : "bg-neutral-400"}`} aria-hidden />
                <p className={`whitespace-pre-wrap break-words text-sm ${evento ? "font-semibold text-blue-800" : "text-neutral-900"}`}>{n.texto}</p>
                <p className="mt-0.5 text-xs text-neutral-400">{dataHoraBR(n.em)}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
