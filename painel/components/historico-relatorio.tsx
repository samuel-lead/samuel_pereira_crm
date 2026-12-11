import Link from "next/link";

// Desenho do relatório "Histórico de vendas". Recebe os dados prontos das
// funções do banco (historico_vendas_resumo, historico_ltv_detalhe,
// historico_acoes) — a página só busca e passa pra cá.

type Mes = {
  mes: string;
  pedidos: number;
  receita: number;
  ticket: number | null;
  novos: number;
  receitaMesAnterior: number | null;
  receitaAnoAnterior: number | null;
  pedidosAnoAnterior: number | null;
};
type Ano = {
  ano: number;
  pedidos: number;
  receita: number;
  ticketMedio: number;
  ticketMediano: number;
  meses: number;
  novos: number;
  clientesAtivos: number;
  receitaAnoAnterior: number | null;
};
type Canal = { canal: string; pedidos: number; receita: number; ticketMedio: number; ticketMediano: number };
type Faixa = {
  faixa: number;
  pedidos: number;
  receita: number;
  entregaMedia: number | null;
  entregaMediana: number | null;
  entregaPedidos: number;
};
type Cliente = {
  conta: string;
  canal: string;
  pedidos: number;
  receita: number;
  primeiro: string;
  ultimo: string;
  meses: number;
};
type Vendedor = { vendedor: string; pedidos: number; receita: number; ticketMedio: number };
type Resumo = {
  inicio: string | null;
  fim: string | null;
  receitaTotal: number | null;
  pedidosTotal: number;
  zerados: number;
  ytdAno: number | null;
  ytdMes: number | null;
  receitaYtd: number | null;
  receitaYtdAnterior: number | null;
  pedidosYtd: number | null;
  pedidosYtdAnterior: number | null;
  novosYtd: number;
  novosYtdAnterior: number;
  contas: number;
  ltvMedio: number | null;
  ltvMediano: number | null;
  pedidosPorConta: number | null;
  pctRecompra: number | null;
  pctReceitaRecorrentes: number | null;
  ltvRecorrente: number | null;
  pedidosRecorrente: number | null;
  vidaRecorrente: number | null;
  pctTop10: number | null;
  entregaMedia: number | null;
  entregaMediana: number | null;
};
type Historico = {
  mensal: Mes[];
  anual: Ano[];
  canais: Canal[];
  faixas: Faixa[];
  clientes: Cliente[];
  vendedores: Vendedor[];
  resumo: Resumo;
};

// ---------- Ano em detalhe (função historico_ano_detalhe) ----------

type DetalheResumo = {
  receita: number;
  pedidos: number;
  ticketMedio: number | null;
  ticketMediano: number | null;
  mesesComPedido: number;
  primeiroDia: string | null;
  ultimoDia: string | null;
  clientes: number;
  receitaAnoAnterior: number | null;
  pedidosAnoAnterior: number | null;
  ticketAnoAnterior: number | null;
  clientesAnoAnterior: number | null;
  clientesDiretos: number;
  clientesNovos: number;
  clientesRecorrentes: number;
  receitaNovos: number;
  receitaRecorrentes: number;
  ltvMedioAtivos: number | null;
  ltvMedianoAtivos: number | null;
  compraMediaNoAno: number | null;
  pedidosPorCliente: number | null;
  pctRecompraNoAno: number | null;
  melhorMes: { mes: number; receita: number } | null;
  maiorPedido: { valor: number; conta: string; vendedor: string; dia: string } | null;
};
type DetalheMes = {
  mes: number;
  receita: number;
  pedidos: number;
  clientes: number;
  ticket: number | null;
  novos: number;
  lider: string | null;
  liderReceita: number | null;
};
type DetalheVendedor = {
  vendedor: string;
  pedidos: number;
  receita: number;
  ticketMedio: number;
  ticketMediano: number;
  clientes: number;
  novos: number;
  ltvMedio: number | null;
  primeiroDia: string;
  ultimoDia: string;
  melhorMes: number;
  melhorMesReceita: number;
  porMes: number[];
};
type DetalheCliente = {
  conta: string;
  canal: string;
  vendedor: string;
  pedidos: number;
  receita: number;
  ticketMedio: number;
  primeiroDia: string;
  ultimoDia: string;
  ltvVida: number;
  pedidosVida: number;
  primeiroMesVida: string;
  novo: boolean;
};
type DetalheCanal = { canal: string; pedidos: number; receita: number; ticketMedio: number };
type DetalhePedido = {
  dia: string;
  conta: string;
  cliente: string;
  vendedor: string;
  canal: string;
  valor: number;
  diasEntrega: number | null;
};
export type AnoDetalheDados = {
  ano: number;
  resumo: DetalheResumo;
  meses: DetalheMes[];
  vendedores: DetalheVendedor[];
  clientes: DetalheCliente[];
  canais: DetalheCanal[];
  maioresPedidos: DetalhePedido[];
};

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MESES_LONGOS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
const FAIXAS = ["Até R$ 1 mil", "R$ 1 a 5 mil", "R$ 5 a 20 mil", "R$ 20 a 100 mil", "Acima de R$ 100 mil"];

function brl(valor: number | null | undefined) {
  if (valor === null || valor === undefined) return "—";
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
}

// R$ 30,8 milhões / R$ 850 mil — "milhões" por extenso pra não confundir com "mil".
function brlCurto(valor: number | null | undefined) {
  if (valor === null || valor === undefined) return "—";
  const abs = Math.abs(valor);
  if (abs >= 1_000_000)
    return `R$ ${(valor / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} milhões`;
  if (abs >= 1_000) return `R$ ${Math.round(valor / 1_000).toLocaleString("pt-BR")} mil`;
  return brl(valor);
}

function num(valor: number | null | undefined, casas = 0) {
  if (valor === null || valor === undefined) return "—";
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

function pct(valor: number | null | undefined, casas = 0) {
  if (valor === null || valor === undefined) return "—";
  return `${(valor * 100).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
}

function variacao(atual: number | null | undefined, anterior: number | null | undefined) {
  if (atual === null || atual === undefined || !anterior) return null;
  return atual / anterior - 1;
}

function Variacao({ valor }: { valor: number | null }) {
  if (valor === null) return <span className="text-neutral-400">—</span>;
  const sobe = valor >= 0;
  return (
    <span className={`whitespace-nowrap font-semibold tabular-nums ${sobe ? "text-green-700" : "text-red-600"}`}>
      {sobe ? "▲" : "▼"} {Math.abs(valor * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%
    </span>
  );
}

// Os 7 blocos do relatório, na ordem. O mesmo nome aparece no índice do topo
// e no título de cada bloco (Samuel quer bater o olho e achar).
const SECOES = [
  { id: "ano-atual", titulo: "" }, // "2026 até agora" — o ano vem dos dados
  { id: "ano-detalhe", titulo: "Ano em detalhe" },
  { id: "vendas-por-ano", titulo: "Vendas por ano" },
  { id: "mes-a-mes", titulo: "Crescimento e queda mês a mês" },
  { id: "clientes-ltv", titulo: "Clientes e LTV" },
  { id: "vendedores", titulo: "Vendedores" },
  { id: "o-que-fazer", titulo: "O que fazer agora" },
];

// Faixa escura com número grande: cada bloco do relatório tem que saltar aos
// olhos. scroll-mt deixa o título visível abaixo do cabeçalho e do índice
// fixos quando se clica no índice.
function Titulo({
  numero,
  id,
  children,
  sub,
}: {
  numero: number;
  id: string;
  children: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <div
      id={id}
      className="mb-4 scroll-mt-[calc(var(--page-header-altura,64px)+72px)] rounded-xl border-l-4 border-[#2563eb] bg-[#0f172a] px-4 py-4 shadow-md sm:px-5 dark:border-[#3b82f6] dark:bg-[#16213a] dark:shadow-none"
    >
      <h2 className="flex items-center gap-3 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2563eb] text-lg font-black text-white">
          {numero}
        </span>
        {children}
      </h2>
      {sub && <p className="mt-2 pl-12 text-sm text-slate-300 dark:text-slate-400">{sub}</p>}
    </div>
  );
}

// Índice fixo no topo: os 7 títulos, clicáveis.
function IndiceRelatorio({ anoAtual }: { anoAtual: number | null }) {
  return (
    <nav
      aria-label="Partes do relatório"
      className="sticky top-0 z-10 -mx-6 border-b border-neutral-200 bg-[#f4f5f7] px-6 py-2 md:top-[var(--page-header-altura,64px)]"
    >
      <div className="flex gap-2 overflow-x-auto pb-1">
        {SECOES.map((s, i) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="flex shrink-0 items-center gap-2 rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-sm font-semibold text-neutral-800 shadow-sm hover:border-[#2563eb] hover:text-[#2563eb] dark:hover:text-[#93c5fd]"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0f172a] text-[11px] font-bold text-white dark:bg-[#2563eb]">
              {i + 1}
            </span>
            {s.titulo || `${anoAtual ?? ""} até agora`}
          </a>
        ))}
      </div>
    </nav>
  );
}

export function Cartao({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-neutral-200 bg-white p-4 shadow-sm ${className}`}>{children}</div>
  );
}

function Kpi({
  rotulo,
  valor,
  detalhe,
}: {
  rotulo: string;
  valor: React.ReactNode;
  detalhe?: React.ReactNode;
}) {
  return (
    <Cartao>
      <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">{rotulo}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums text-neutral-900">{valor}</p>
      {detalhe && <div className="mt-1 text-xs text-neutral-500">{detalhe}</div>}
    </Cartao>
  );
}

function Barra({ fracao, cor = "bg-[#2563eb]" }: { fracao: number; cor?: string }) {
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-neutral-100">
      <div className={`h-full rounded-full ${cor}`} style={{ width: `${Math.max(0, Math.min(1, fracao)) * 100}%` }} />
    </div>
  );
}

// ---------- LTV detalhado (função historico_ltv_detalhe) ----------

type LtvResumo = {
  contas: number;
  recorrentes: number;
  ltvMedio: number | null;
  ltvMediano: number | null;
  ltvUmaVez: number | null;
  ltvRecorrente: number | null;
  ltvRecorrenteMediano: number | null;
  pedidosMedio: number | null;
  pedidosRecorrente: number | null;
  pedidosRecorrenteMediano: number | null;
  ticketUmaVez: number | null;
  ticketRecorrente: number | null;
  vidaRecorrente: number | null;
  vidaRecorrenteMediana: number | null;
  intervaloMedio: number | null;
  intervaloMediano: number | null;
  ateSegundaMedia: number | null;
  ateSegundaMediana: number | null;
  voltou3: number | null;
  voltou6: number | null;
  voltou12: number | null;
  recorrentesAtivos: number;
  recorrentesParados: number;
};
type LtvFrequencia = {
  faixa: number;
  contas: number;
  receita: number;
  ltv: number;
  pedidos: number;
  vida: number;
  intervalo: number | null;
};
type LtvFaixa = { faixa: number; contas: number; ltv: number };
type LtvCoorte = { ano: number; contas: number; ltv: number; recompra: number; pedidos: number; ativos: number };
type LtvCliente = {
  conta: string;
  canal: string;
  pedidos: number;
  mesesCompra: number;
  receita: number;
  primeiro: string;
  ultimo: string;
  vida: number;
  intervalo: number | null;
  mesesSemComprar: number;
};
type LtvDetalhe = {
  resumo: LtvResumo;
  frequencia: LtvFrequencia[];
  vida: LtvFaixa[];
  intervalos: LtvFaixa[];
  coortes: LtvCoorte[];
  clientes: LtvCliente[];
};

const FAIXAS_FREQUENCIA = ["1 vez", "2 vezes", "3 a 5 vezes", "6 a 10 vezes", "11 vezes ou mais"];
const FAIXAS_VIDA = ["Até 6 meses", "7 a 12 meses", "1 a 2 anos", "2 a 4 anos", "Mais de 4 anos"];
const FAIXAS_INTERVALO = ["Todo mês", "A cada 2–3 meses", "A cada 4–6 meses", "A cada 7–12 meses", "Mais de 1 ano"];

// 1 mês / 3,5 meses / 2 anos e 3 meses
function meses(valor: number | null | undefined) {
  if (valor === null || valor === undefined) return "—";
  if (valor >= 24) {
    const anos = Math.floor(valor / 12);
    const resto = Math.round(valor - anos * 12);
    return resto ? `${anos} anos e ${resto} ${resto === 1 ? "mês" : "meses"}` : `${anos} anos`;
  }
  const texto = valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return `${texto} ${valor === 1 ? "mês" : "meses"}`;
}

function mesAno(aaaamm: string | null | undefined) {
  if (!aaaamm) return "—";
  return `${aaaamm.slice(5, 7)}/${aaaamm.slice(0, 4)}`;
}

function LinhaBarra({
  rotulo,
  fracao,
  valor,
  detalhe,
  cor,
}: {
  rotulo: string;
  fracao: number;
  valor: React.ReactNode;
  detalhe?: React.ReactNode;
  cor?: string;
}) {
  return (
    <div>
      <div className="mb-1 flex justify-between gap-3 text-sm">
        <span className="font-medium text-neutral-700">{rotulo}</span>
        <span className="text-right tabular-nums text-neutral-900">{valor}</span>
      </div>
      <Barra fracao={fracao} cor={cor} />
      {detalhe && <p className="mt-1 text-xs text-neutral-500">{detalhe}</p>}
    </div>
  );
}

function LtvDetalhado({ l }: { l: LtvDetalhe }) {
  const r = l.resumo;
  const umaVez = l.frequencia.find((f) => f.faixa === 1);
  const pctUmaVez = umaVez ? umaVez.contas / (r.contas || 1) : null;
  const totalFreq = l.frequencia.reduce((s, f) => s + f.receita, 0) || 1;
  const maiorVida = Math.max(1, ...l.vida.map((v) => v.contas));
  const maiorIntervalo = Math.max(1, ...l.intervalos.map((v) => v.contas));
  const totalIntervalos = l.intervalos.reduce((s, f) => s + f.contas, 0) || 1;
  const maiorCoorte = Math.max(1, ...l.coortes.map((c) => c.ltv));

  return (
    <div className="space-y-4">
      {/* As 4 perguntas: quanto vale, quantas vezes compra, quanto demora pra voltar, por quanto tempo fica. */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          rotulo="Quanto um cliente vale (LTV)"
          valor={brl(r.ltvMedio)}
          detalhe={`Média de ${num(r.contas)} clientes. Metade fica abaixo de ${brl(r.ltvMediano)}.`}
        />
        <Kpi
          rotulo="Quantas vezes compra"
          valor={`${num(r.pedidosMedio, 2)} pedidos`}
          detalhe={`${pct(pctUmaVez)} compraram uma vez só. Quem volta faz ${num(r.pedidosRecorrente, 1)} pedidos, em média.`}
        />
        <Kpi
          rotulo="Quanto demora pra voltar"
          valor={meses(r.ateSegundaMediana)}
          detalhe={`Da 1ª pra 2ª compra (metade volta até aí; média de ${meses(r.ateSegundaMedia)}). Depois, compra a cada ${meses(r.intervaloMediano)}.`}
        />
        <Kpi
          rotulo="Por quanto tempo compra"
          valor={meses(r.vidaRecorrente)}
          detalhe={`Média de quem comprou 2+ vezes, da 1ª à última compra. Metade fica até ${meses(r.vidaRecorrenteMediana)}.`}
        />
      </div>

      {/* Lado a lado: quem compra uma vez x quem volta. */}
      <Cartao className="overflow-x-auto">
        <h3 className="mb-3 text-sm font-semibold text-neutral-800">Cliente de uma compra x cliente que volta</h3>
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
              <th className="py-2 pr-3"></th>
              <th className="py-2 pr-3 text-right">Clientes</th>
              <th className="py-2 pr-3 text-right">LTV médio</th>
              <th className="py-2 pr-3 text-right">Pedidos</th>
              <th className="py-2 pr-3 text-right">Ticket médio</th>
              <th className="py-2 text-right">Tempo comprando</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            <tr>
              <td className="py-2 pr-3 font-medium text-neutral-800">Comprou 1 vez</td>
              <td className="py-2 pr-3 text-right tabular-nums">{num(umaVez?.contas)}</td>
              <td className="py-2 pr-3 text-right font-semibold tabular-nums">{brl(r.ltvUmaVez)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">1</td>
              <td className="py-2 pr-3 text-right tabular-nums">{brl(r.ticketUmaVez)}</td>
              <td className="py-2 text-right text-neutral-500">uma compra só</td>
            </tr>
            <tr>
              <td className="py-2 pr-3 font-medium text-neutral-800">Comprou 2+ vezes</td>
              <td className="py-2 pr-3 text-right tabular-nums">{num(r.recorrentes)}</td>
              <td className="py-2 pr-3 text-right font-semibold tabular-nums">
                {brl(r.ltvRecorrente)}
                {r.ltvRecorrente && r.ltvUmaVez ? (
                  <span className="ml-1 text-xs font-normal text-green-700">
                    ({num(r.ltvRecorrente / r.ltvUmaVez, 1)}x)
                  </span>
                ) : null}
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{num(r.pedidosRecorrente, 1)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{brl(r.ticketRecorrente)}</td>
              <td className="py-2 text-right tabular-nums">{meses(r.vidaRecorrente)}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-2 text-xs text-neutral-500">
          Dos {num(r.recorrentes)} clientes que voltaram, {num(r.recorrentesAtivos)} compraram nos últimos 12 meses e{" "}
          <span className="font-medium text-red-600">{num(r.recorrentesParados)} estão parados há mais de 1 ano</span>{" "}
          — boa lista pra reativar.
        </p>
      </Cartao>

      {/* Quantas vezes compra: distribuição. */}
      <Cartao className="overflow-x-auto">
        <h3 className="mb-3 text-sm font-semibold text-neutral-800">Quantas vezes cada cliente comprou</h3>
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
              <th className="py-2 pr-3">Comprou</th>
              <th className="py-2 pr-3 text-right">Clientes</th>
              <th className="w-[26%] py-2 pr-3">% das vendas</th>
              <th className="py-2 pr-3 text-right">LTV médio</th>
              <th className="py-2 pr-3 text-right">Tempo comprando</th>
              <th className="py-2 text-right">Compra a cada</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {l.frequencia.map((f) => (
              <tr key={f.faixa}>
                <td className="py-2 pr-3 font-medium text-neutral-800">{FAIXAS_FREQUENCIA[f.faixa - 1]}</td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {num(f.contas)} <span className="text-xs text-neutral-500">({pct(f.contas / (r.contas || 1))})</span>
                </td>
                <td className="py-2 pr-3">
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <Barra fracao={f.receita / totalFreq} />
                    </div>
                    <span className="w-10 text-right text-xs tabular-nums">{pct(f.receita / totalFreq)}</span>
                  </div>
                </td>
                <td className="py-2 pr-3 text-right font-semibold tabular-nums">{brl(f.ltv)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{f.faixa === 1 ? "—" : meses(f.vida)}</td>
                <td className="py-2 text-right tabular-nums">{meses(f.intervalo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Quanto demora pra voltar */}
        <Cartao>
          <h3 className="mb-1 text-sm font-semibold text-neutral-800">Quanto tempo o cliente demora pra voltar</h3>
          <p className="mb-3 text-xs text-neutral-500">
            De cada 100 clientes novos, quantos fizeram a 2ª compra dentro do prazo.
          </p>
          <div className="space-y-3">
            <LinhaBarra rotulo="Voltou em até 3 meses" fracao={r.voltou3 ?? 0} valor={pct(r.voltou3, 1)} />
            <LinhaBarra rotulo="Voltou em até 6 meses" fracao={r.voltou6 ?? 0} valor={pct(r.voltou6, 1)} />
            <LinhaBarra rotulo="Voltou em até 1 ano" fracao={r.voltou12 ?? 0} valor={pct(r.voltou12, 1)} />
          </div>
          <h4 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-neutral-500">
            De quanto em quanto tempo quem volta compra
          </h4>
          <div className="space-y-3">
            {l.intervalos.map((f) => (
              <LinhaBarra
                key={f.faixa}
                rotulo={FAIXAS_INTERVALO[f.faixa - 1]}
                fracao={f.contas / maiorIntervalo}
                valor={
                  <>
                    {num(f.contas)} clientes{" "}
                    <span className="text-neutral-500">({pct(f.contas / totalIntervalos)})</span>
                  </>
                }
                detalhe={`LTV médio ${brl(f.ltv)}`}
                cor="bg-[#0ea5e9]"
              />
            ))}
          </div>
        </Cartao>

        {/* Por quanto tempo continua comprando */}
        <Cartao>
          <h3 className="mb-1 text-sm font-semibold text-neutral-800">Por quanto tempo o cliente continua comprando</h3>
          <p className="mb-3 text-xs text-neutral-500">
            Clientes que compraram 2+ vezes, pelo tempo entre a 1ª e a última compra.
          </p>
          <div className="space-y-3">
            {l.vida.map((f) => (
              <LinhaBarra
                key={f.faixa}
                rotulo={FAIXAS_VIDA[f.faixa - 1]}
                fracao={f.contas / maiorVida}
                valor={
                  <>
                    {num(f.contas)} clientes{" "}
                    <span className="text-neutral-500">({pct(f.contas / (r.recorrentes || 1))})</span>
                  </>
                }
                detalhe={`LTV médio ${brl(f.ltv)}`}
                cor="bg-[#16a34a]"
              />
            ))}
          </div>
          <p className="mt-3 text-xs text-neutral-500">
            Quanto mais tempo o cliente fica, mais ele vale: quem compra há mais de 4 anos vale{" "}
            {brl(l.vida.find((v) => v.faixa === 5)?.ltv)} em média.
          </p>
        </Cartao>
      </div>

      {/* Coortes: clientes agrupados pelo ano da 1ª compra. */}
      <Cartao className="overflow-x-auto">
        <h3 className="mb-1 text-sm font-semibold text-neutral-800">LTV por ano em que o cliente entrou</h3>
        <p className="mb-3 text-xs text-neutral-500">
          Clientes agrupados pelo ano da 1ª compra. Os mais recentes tiveram menos tempo pra voltar, então o LTV deles
          ainda vai crescer.
        </p>
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
              <th className="py-2 pr-3">Entrou em</th>
              <th className="py-2 pr-3 text-right">Clientes</th>
              <th className="w-[30%] py-2 pr-3">LTV médio até hoje</th>
              <th className="py-2 pr-3 text-right">Voltaram a comprar</th>
              <th className="py-2 pr-3 text-right">Pedidos por cliente</th>
              <th className="py-2 text-right">Ainda compram</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {l.coortes.map((c) => (
              <tr key={c.ano}>
                <td className="py-2 pr-3 font-semibold text-neutral-800">{c.ano}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(c.contas)}</td>
                <td className="py-2 pr-3">
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <Barra fracao={c.ltv / maiorCoorte} />
                    </div>
                    <span className="w-24 text-right tabular-nums">{brlCurto(c.ltv)}</span>
                  </div>
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">{pct(c.recompra)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(c.pedidos, 1)}</td>
                <td className="py-2 text-right tabular-nums">
                  {num(c.ativos)} <span className="text-xs text-neutral-500">({pct(c.ativos / (c.contas || 1))})</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-neutral-500">&quot;Ainda compram&quot; = fez pedido nos últimos 12 meses.</p>
      </Cartao>
    </div>
  );
}

// ---------- O que fazer agora (função historico_acoes) ----------

type AcaoCliente = {
  conta: string;
  receita: number;
  pedidos: number;
  ultimo: string;
  parado: number;
  intervalo?: number | null;
};
type AcaoLista = { total: number; receita: number | null; lista: AcaoCliente[] };
type AcaoCanal = {
  conta: string;
  receita: number;
  pedidos: number;
  ultimo: string;
  parado: number;
  receita12m: number;
  receita12mAnterior: number;
};
type Acoes = {
  fim: string | null;
  reativar: AcaoLista;
  segunda: AcaoLista;
  atrasados: AcaoLista;
  canais: AcaoCanal[];
  concentracao: { maiorConta: string | null; pctMaiorConta: number | null; pctTop10Diretos: number | null };
};

function ListaClientes({
  itens,
  total,
  comIntervalo = false,
}: {
  itens: AcaoCliente[];
  total: number;
  comIntervalo?: boolean;
}) {
  if (itens.length === 0) return null;
  return (
    <details className="group mt-3 rounded-lg border border-neutral-200 bg-neutral-50">
      <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium text-[#2563eb] dark:text-[#60a5fa]">
        Ver os {num(itens.length)} maiores{total > itens.length ? ` de ${num(total)}` : ""} (por valor já comprado)
      </summary>
      <div className="overflow-x-auto px-3 pb-3">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
              <th className="py-2 pr-3">Cliente</th>
              <th className="py-2 pr-3 text-right">Já comprou</th>
              <th className="py-2 pr-3 text-right">Pedidos</th>
              {comIntervalo && <th className="py-2 pr-3 text-right">Costuma comprar a cada</th>}
              <th className="py-2 pr-3 text-right">Último pedido</th>
              <th className="py-2 text-right">Parado há</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {itens.map((c) => (
              <tr key={c.conta}>
                <td className="py-1.5 pr-3 font-medium text-neutral-800">{c.conta}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{brl(c.receita)}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{num(c.pedidos)}</td>
                {comIntervalo && <td className="py-1.5 pr-3 text-right tabular-nums">{meses(c.intervalo)}</td>}
                <td className="py-1.5 pr-3 text-right tabular-nums text-neutral-600">{mesAno(c.ultimo)}</td>
                <td className="py-1.5 text-right tabular-nums">{meses(c.parado)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Acao({
  numero,
  titulo,
  porque,
  passos,
  children,
}: {
  numero: number;
  titulo: string;
  porque?: React.ReactNode;
  passos: React.ReactNode[];
  children?: React.ReactNode;
}) {
  return (
    <Cartao>
      <div className="flex gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#2563eb] text-sm font-bold text-white">
          {numero}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-neutral-900">{titulo}</h3>
          {porque && (
            <p className="mt-1 text-sm text-neutral-600">
              <span className="font-semibold text-neutral-800">Por quê: </span>
              {porque}
            </p>
          )}
          <div className="mt-2 text-sm text-neutral-700">
            <span className="font-semibold text-neutral-800">O que fazer:</span>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {passos.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </div>
          {children}
        </div>
      </div>
    </Cartao>
  );
}

function SubLista({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{titulo}</p>
      {children}
    </div>
  );
}

// Reorganizado a pedido do Samuel (10/12/26): as 5 ações antigas (2ª compra, atrasados,
// reativar, redes/revendas, maiores clientes) viraram UM tópico só — "definir ou contratar
// alguém pra cuidar disso" — e entraram 4 tópicos novos (feedback dos leads do Elton,
// ferramenta de pré-vendas, atendimento do tráfego, representantes).
function OQueFazerAgora({ a, l, receitaTotal }: { a: Acoes; l: LtvDetalhe; receitaTotal: number }) {
  const r = l.resumo;
  const umaVez = l.frequencia.find((f) => f.faixa === 1);
  const pctUmaVez = umaVez ? umaVez.contas / (r.contas || 1) : null;
  const vezes = r.ltvRecorrente && r.ltvUmaVez ? r.ltvRecorrente / r.ltvUmaVez : null;
  const canaisCaindo = a.canais.filter((c) => c.receita12m < c.receita12mAnterior);

  return (
    <section>
      <Titulo
        numero={7}
        id="o-que-fazer"
        sub={`Prioridades tiradas do histórico até ${mesAno(a.fim)}. As listas mostram com quem falar primeiro. São prioridades, não garantia de venda.`}
      >
        O que fazer agora
      </Titulo>
      <div className="space-y-4">
        <Acao
          numero={1}
          titulo="Definir alguém (ou contratar) para cuidar dos clientes que já compram"
          porque={
            <>
              {pct(pctUmaVez)} dos clientes compram uma vez só e nunca voltam. Quem volta vale{" "}
              {vezes ? `${num(vezes, 1)}x mais` : "bem mais"} ({brl(r.ltvRecorrente)} contra {brl(r.ltvUmaVez)}). Essa
              pessoa fica responsável por estes cinco pontos:
            </>
          }
          passos={[
            <>
              <strong>Garantir a 2ª compra de quem comprou pela primeira vez.</strong> Hoje são{" "}
              {num(a.segunda.total)} clientes que compraram pela 1ª vez nos últimos 6 meses. Ligar uns 30 dias depois
              da entrega e, entre 60 e 90 dias, oferecer o complemento. Deixar isso como rotina fixa de pós-venda no CRM.
            </>,
            <>
              <strong>Ligar pra quem passou do tempo normal de comprar.</strong> {num(a.atrasados.total)} clientes já
              passaram 1,5x do intervalo de sempre sem pedido (já compraram {brlCurto(a.atrasados.receita)}). Perguntar
              de expansão, reforma ou loja nova e anotar o motivo de quem foi pra concorrente.
            </>,
            <>
              <strong>Reativar quem já comprou mais de uma vez e parou.</strong> {num(a.reativar.total)} clientes estão
              sem pedido há mais de 1 ano (já compraram {brlCurto(a.reativar.receita)}). Começar pelos 30 maiores, com
              ligação do vendedor, e registrar por que pararam.
            </>,
            canaisCaindo.length > 0 ? (
              <>
                <strong>Focar nas redes e revendas que estão comprando menos.</strong> Nos últimos 12 meses, contra os
                12 anteriores:{" "}
                {canaisCaindo.map((c, i) => (
                  <span key={c.conta}>
                    {i > 0 && (i === canaisCaindo.length - 1 ? " e " : ", ")}
                    {c.conta} {brlCurto(c.receita12m)} contra {brlCurto(c.receita12mAnterior)} (
                    <Variacao valor={variacao(c.receita12m, c.receita12mAnterior)} />)
                  </span>
                ))}
                . Juntas, já foram {pct(a.canais.reduce((sum, c) => sum + c.receita, 0) / (receitaTotal || 1))} de tudo
                que a empresa vendeu. Conversar com quem decide em cada uma e sair com um plano de pedidos.
              </>
            ) : (
              <>
                <strong>Acompanhar as redes e revendas.</strong> Nenhuma está comprando menos que nos 12 meses
                anteriores. Manter a conversa com quem decide em cada uma.
              </>
            ),
            <>
              <strong>Cuidar de perto dos maiores clientes.</strong> Os 10% maiores clientes diretos fazem{" "}
              {pct(a.concentracao.pctTop10Diretos)} das vendas, e só a {a.concentracao.maiorConta} já foi{" "}
              {pct(a.concentracao.pctMaiorConta)} de tudo. Cada um dos 40 maiores com um vendedor responsável e contato
              pelo menos uma vez por mês.
            </>,
          ]}
        >
          <SubLista titulo="Quem comprou pela 1ª vez nos últimos 6 meses">
            <ListaClientes itens={a.segunda.lista} total={a.segunda.total} />
          </SubLista>
          <SubLista titulo="Passaram do tempo normal de comprar">
            <ListaClientes itens={a.atrasados.lista} total={a.atrasados.total} comIntervalo />
          </SubLista>
          <SubLista titulo="Compraram mais de uma vez e pararam há mais de 1 ano">
            <ListaClientes itens={a.reativar.lista} total={a.reativar.total} comIntervalo />
          </SubLista>
        </Acao>

        <Acao
          numero={2}
          titulo="Feedback contínuo dos leads enviados para a etapa de vendas"
          passos={[
            "Acompanhar todo lead enviado para a etapa de vendas: como está a cadência dele e o que está acontecendo com ele.",
            "Saber em que etapa o lead está e qual orçamento foi feito.",
            "Conferir se o CRM está sendo atualizado a cada passo.",
          ]}
        />

        <Acao
          numero={3}
          titulo="Analisar a contratação do discador para a equipe de pré-vendas"
          passos={["Objetivo: conseguir agendar e enviar mais leads para o Elton."]}
        />

        <Acao
          numero={4}
          titulo="Ver se alguém pode cuidar de todo o atendimento de vendas do tráfego"
          passos={["Verificar a possibilidade de uma pessoa tomar conta de todo o atendimento de vendas que vem do tráfego."]}
        />

        <Acao
          numero={5}
          titulo="Trabalhar com os representantes"
          passos={[
            "Todos os representantes num único grupo, para a empresa conseguir falar com todos de uma vez.",
            "Cada representante com um sistema para cadastrar os leads de forma rápida dentro do CRM.",
          ]}
        />
      </div>
    </section>
  );
}

export type { Historico, LtvDetalhe, Acoes };

export function RelatorioHistorico({
  h,
  ltv,
  acoes,
  anoSel,
  detalhe,
}: {
  h: Historico;
  ltv: LtvDetalhe;
  acoes: Acoes | null;
  anoSel: number;
  detalhe: AnoDetalheDados | null;
}) {
  const r = h.resumo;
  const anos = h.anual.map((a) => a.ano);
  const ultimoAno = anos[anos.length - 1];
  const mesesAno = h.mensal.filter((m) => m.mes.startsWith(`${anoSel}-`));
  const maiorMes = Math.max(
    1,
    ...mesesAno.map((m) => Math.max(m.receita, m.receitaAnoAnterior ?? 0))
  );
  const maiorAno = Math.max(1, ...h.anual.map((a) => a.receita));
  const mesesAnoCorrente = h.mensal.filter((m) => m.mes.startsWith(`${r.ytdAno}-`));

  const totalCanais = h.canais.reduce((s, c) => s + c.receita, 0) || 1;
  const totalFaixas = h.faixas.reduce((s, f) => s + f.receita, 0) || 1;
  const pedidosFaixas = h.faixas.reduce((s, f) => s + f.pedidos, 0) || 1;
  const totalVend = h.vendedores.reduce((s, v) => s + v.receita, 0) || 1;
  const mesYtd = r.ytdMes ? MESES_LONGOS[r.ytdMes - 1] : "";
  // Mês em andamento (Samuel, 10/12/26): se o último mês com pedido é o mês de hoje, ele
  // ainda está incompleto — fica claro na página e fora das comparações de "ano fechado".
  const hojeSp = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 7);
  const mesEmAndamento = r.fim && r.fim === hojeSp ? r.fim : null;
  const nomeMesEmAndamento = mesEmAndamento ? MESES_LONGOS[Number(mesEmAndamento.slice(5)) - 1] : "";
  const ultimoDiaPedido = detalhe && r.ytdAno === anoSel ? detalhe.resumo.ultimoDia : null;
  // Semestres (Samuel, 11/12/26): 1º = jan–jun, 2º = jul–dez, somados dos meses já calculados no banco.
  const somaSem = (ano: number, sem: 1 | 2) => {
    const ms = h.mensal.filter((m) => {
      const mm = Number(m.mes.slice(5));
      return m.mes.startsWith(`${ano}-`) && (sem === 1 ? mm <= 6 : mm >= 7);
    });
    return {
      receita: ms.reduce((t, m) => t + m.receita, 0),
      pedidos: ms.reduce((t, m) => t + m.pedidos, 0),
      incompleto: !!mesEmAndamento && ms.some((m) => m.mes === mesEmAndamento),
    };
  };
  const semestres = anos.map((ano) => ({ ano, s1: somaSem(ano, 1), s2: somaSem(ano, 2) }));
  const periodoTexto = `${r.inicio?.slice(5)}/${r.inicio?.slice(0, 4)} a ${r.fim?.slice(5)}/${r.fim?.slice(0, 4)}`;

  return (
      <main className="space-y-8 bg-[#f4f5f7] px-6 py-6">
        <p className="text-sm text-neutral-600">
          Pedidos fechados da planilha comercial, de {periodoTexto}. &quot;Vendas&quot; aqui é o valor dos
          pedidos fechados no mês (coluna RECEITA da planilha), não o dinheiro que entrou no caixa.
        </p>
        {mesEmAndamento && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <strong>{nomeMesEmAndamento} de {mesEmAndamento.slice(0, 4)} ainda está em andamento</strong>
            {ultimoDiaPedido ? ` (pedidos até ${diaBr(ultimoDiaPedido)})` : ""}: mostra só o que já fechou até agora,
            por isso aparece menor que os meses completos.
          </p>
        )}

        <IndiceRelatorio anoAtual={r.ytdAno} />

        {/* Ano corrente até o último mês com pedido, contra os mesmos meses do ano anterior. */}
        <section>
          <Titulo numero={1} id="ano-atual" sub={`Janeiro a ${mesYtd} de ${r.ytdAno}${mesEmAndamento ? " (último mês ainda em andamento)" : ""}, comparado com o mesmo período de ${(r.ytdAno ?? 0) - 1}${mesEmAndamento ? ", que está inteiro — por isso a comparação ainda não é justa" : ""}.`}>
            {r.ytdAno} até agora
          </Titulo>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              rotulo="Vendas fechadas"
              valor={brlCurto(r.receitaYtd)}
              detalhe={
                <>
                  <Variacao valor={variacao(r.receitaYtd, r.receitaYtdAnterior)} /> vs {brlCurto(r.receitaYtdAnterior)}
                </>
              }
            />
            <Kpi
              rotulo="Pedidos"
              valor={num(r.pedidosYtd)}
              detalhe={
                <>
                  <Variacao valor={variacao(r.pedidosYtd, r.pedidosYtdAnterior)} /> vs {num(r.pedidosYtdAnterior)}
                </>
              }
            />
            <Kpi
              rotulo="Ticket médio"
              valor={brl(r.pedidosYtd ? (r.receitaYtd ?? 0) / r.pedidosYtd : null)}
              detalhe={
                <>
                  <Variacao
                    valor={variacao(
                      r.pedidosYtd ? (r.receitaYtd ?? 0) / r.pedidosYtd : null,
                      r.pedidosYtdAnterior ? (r.receitaYtdAnterior ?? 0) / r.pedidosYtdAnterior : null
                    )}
                  />{" "}
                  vs {brl(r.pedidosYtdAnterior ? (r.receitaYtdAnterior ?? 0) / r.pedidosYtdAnterior : null)}
                </>
              }
            />
            <Kpi
              rotulo="Clientes novos"
              valor={num(r.novosYtd)}
              detalhe={
                <>
                  <Variacao valor={variacao(r.novosYtd, r.novosYtdAnterior)} /> vs {num(r.novosYtdAnterior)}
                </>
              }
            />
          </div>
        </section>

        {detalhe && <AnoDetalhe d={detalhe} anos={anos} anoSel={anoSel} ytdAno={r.ytdAno} ytdMes={r.ytdMes} />}

        {/* Total do ano + média por mês lado a lado: o total (ex.: R$ 30 mi) é a soma dos 12 meses. */}
        <section>
          <Titulo numero={3} id="vendas-por-ano" sub="Total do ano é a soma de todos os meses. A média por mês ajuda a comparar com o faturamento mensal.">
            Vendas por ano
          </Titulo>
          <Cartao className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
                  <th className="py-2 pr-3">Ano</th>
                  <th className="w-[38%] py-2 pr-3">Total no ano</th>
                  <th className="py-2 pr-3 text-right">Média por mês</th>
                  <th className="py-2 pr-3 text-right">vs ano anterior</th>
                  <th className="py-2 pr-3 text-right">Pedidos</th>
                  <th className="py-2 text-right">Ticket médio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {h.anual.map((a) => {
                  const andamento = !!mesEmAndamento && a.ano === r.ytdAno;
                  const parcial = a.meses < 12 || andamento;
                  const receitaMesAndamento = andamento ? (mesesAnoCorrente.find((m) => m.mes === mesEmAndamento)?.receita ?? 0) : 0;
                  const mesesCompletos = andamento ? a.meses - 1 : a.meses;
                  const mediaMes = mesesCompletos > 0 ? (a.receita - receitaMesAndamento) / mesesCompletos : a.receita / a.meses;
                  return (
                    <tr key={a.ano}>
                      <td className="py-2 pr-3 font-semibold text-neutral-800">
                        {a.ano}
                        {parcial && (
                          <span className="ml-1 text-xs font-normal text-neutral-500">
                            {andamento ? `(${nomeMesEmAndamento.toLowerCase()} em andamento)` : `(${a.meses} meses)`}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-3">
                          <div className="flex-1">
                            <Barra fracao={a.receita / maiorAno} cor={parcial ? "bg-[#93b4f5] dark:bg-[#1e3a8a]" : "bg-[#2563eb]"} />
                          </div>
                          <span className="w-32 text-right font-semibold tabular-nums text-neutral-900">
                            {brlCurto(a.receita)}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {brlCurto(mediaMes)}
                        {andamento && <span className="block text-[11px] font-normal text-neutral-400">só meses fechados</span>}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {parcial ? (
                          <span className="text-xs text-neutral-400">ano incompleto</span>
                        ) : (
                          <Variacao valor={variacao(a.receita, a.receitaAnoAnterior)} />
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{num(a.pedidos)}</td>
                      <td className="py-2 text-right tabular-nums">{brl(a.ticketMedio)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Cartao>
          <Cartao className="mt-4 overflow-x-auto">
            <h3 className="mb-1 text-sm font-semibold text-neutral-800">Por semestre</h3>
            <p className="mb-3 text-xs text-neutral-500">
              1º semestre = janeiro a junho; 2º semestre = julho a dezembro. Cada semestre é comparado com o mesmo
              semestre do ano anterior.
            </p>
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
                  <th className="py-2 pr-3">Ano</th>
                  <th className="py-2 pr-3 text-right">1º semestre</th>
                  <th className="py-2 pr-3 text-right">Pedidos</th>
                  <th className="py-2 pr-3 text-right">vs ano anterior</th>
                  <th className="py-2 pr-3 text-right">2º semestre</th>
                  <th className="py-2 pr-3 text-right">Pedidos</th>
                  <th className="py-2 text-right">vs ano anterior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {semestres.map((x, idx) => {
                  const ant = idx > 0 ? semestres[idx - 1] : null;
                  const atual = x.ano === r.ytdAno;
                  return (
                    <tr key={x.ano} className={atual ? "bg-blue-50/60" : ""}>
                      <td className="py-2 pr-3 font-semibold text-neutral-800">{x.ano}</td>
                      <td className="py-2 pr-3 text-right font-semibold tabular-nums text-neutral-900">
                        {brlCurto(x.s1.receita)}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-neutral-600">{num(x.s1.pedidos)}</td>
                      <td className="py-2 pr-3 text-right">
                        {ant && !x.s1.incompleto ? (
                          <Variacao valor={variacao(x.s1.receita, ant.s1.receita)} />
                        ) : (
                          <span className="text-xs text-neutral-400">{ant ? "em andamento" : "—"}</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right font-semibold tabular-nums text-neutral-900">
                        {brlCurto(x.s2.receita)}
                        {x.s2.incompleto && (
                          <span className="block text-[11px] font-normal text-amber-700">
                            {nomeMesEmAndamento.toLowerCase()} em andamento
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-neutral-600">{num(x.s2.pedidos)}</td>
                      <td className="py-2 text-right">
                        {ant && !x.s2.incompleto ? (
                          <Variacao valor={variacao(x.s2.receita, ant.s2.receita)} />
                        ) : ant ? (
                          <>
                            <Variacao valor={variacao(x.s2.receita, ant.s2.receita)} />
                            <span className="block text-[11px] text-neutral-400">parcial, semestre incompleto</span>
                          </>
                        ) : (
                          <span className="text-xs text-neutral-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Cartao>
        </section>

        {/* Mês a mês do ano escolhido, contra o mesmo mês do ano anterior. */}
        <section>
          <Titulo numero={4} id="mes-a-mes" sub="Cada mês comparado com o mesmo mês do ano anterior (barra cinza) e com o mês anterior.">
            Crescimento e queda mês a mês
          </Titulo>
          <div className="mb-3 flex flex-wrap gap-2">
            {anos.map((a) => (
              <Link
                key={a}
                href={`/dashboard/historico?ano=${a}`}
                scroll={false}
                className={`rounded-full border px-3 py-1 text-sm font-medium ${
                  a === anoSel
                    ? "border-[#2563eb] bg-[#2563eb] text-white"
                    : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300"
                }`}
              >
                {a}
              </Link>
            ))}
          </div>
          <Cartao className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
                  <th className="py-2 pr-3">Mês</th>
                  <th className="w-[34%] py-2 pr-3">Vendas fechadas</th>
                  <th className="py-2 pr-3 text-right">vs {anoSel - 1}</th>
                  <th className="py-2 pr-3 text-right">vs mês anterior</th>
                  <th className="py-2 pr-3 text-right">Pedidos</th>
                  <th className="py-2 pr-3 text-right">Ticket médio</th>
                  <th className="py-2 text-right">Clientes novos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {mesesAno.map((m) => {
                  const i = Number(m.mes.slice(5)) - 1;
                  const andamento = m.mes === mesEmAndamento;
                  return (
                    <tr key={m.mes}>
                      <td className="py-2 pr-3 font-semibold text-neutral-800">
                        {MESES[i]}
                        {andamento && (
                          <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                            em andamento
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-3">
                            <div className="flex-1">
                              <Barra fracao={m.receita / maiorMes} />
                            </div>
                            <span className="w-32 text-right font-semibold tabular-nums text-neutral-900">
                              {brlCurto(m.receita)}
                            </span>
                          </div>
                          {m.receitaAnoAnterior !== null && (
                            <div className="flex items-center gap-3">
                              <div className="flex-1">
                                <Barra fracao={m.receitaAnoAnterior / maiorMes} cor="bg-neutral-300" />
                              </div>
                              <span className="w-32 text-right text-xs tabular-nums text-neutral-500">
                                {brlCurto(m.receitaAnoAnterior)}
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {andamento ? (
                          <span className="text-xs text-neutral-400">mês incompleto</span>
                        ) : (
                          <Variacao valor={variacao(m.receita, m.receitaAnoAnterior)} />
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {andamento ? (
                          <span className="text-xs text-neutral-400">mês incompleto</span>
                        ) : (
                          <Variacao valor={variacao(m.receita, m.receitaMesAnterior)} />
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{num(m.pedidos)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{brl(m.ticket)}</td>
                      <td className="py-2 text-right tabular-nums">{num(m.novos)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Cartao>
        </section>

        {/* Clientes e LTV — só clientes diretos (sem Big Lar, Hiper e Forte, que são rede/revenda). */}
        <section>
          <Titulo numero={5} id="clientes-ltv" sub="Clientes diretos (fora Big Lar, Hiper Gôndolas e Forte, que são rede ou revenda), período todo.">
            Clientes e LTV
          </Titulo>
          <LtvDetalhado l={ltv} />

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Cartao>
              <h3 className="mb-3 text-sm font-semibold text-neutral-800">Vendas por canal</h3>
              <div className="space-y-3">
                {h.canais.map((c) => (
                  <div key={c.canal}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="font-medium text-neutral-700">{c.canal}</span>
                      <span className="tabular-nums text-neutral-900">
                        {brlCurto(c.receita)}{" "}
                        <span className="text-neutral-500">({pct(c.receita / totalCanais)})</span>
                      </span>
                    </div>
                    <Barra fracao={c.receita / totalCanais} />
                    <p className="mt-1 text-xs text-neutral-500">
                      {num(c.pedidos)} pedidos · ticket médio {brl(c.ticketMedio)} · mediana {brl(c.ticketMediano)}
                    </p>
                  </div>
                ))}
              </div>
            </Cartao>

            <Cartao>
              <h3 className="mb-3 text-sm font-semibold text-neutral-800">Tamanho do pedido e prazo de entrega</h3>
              <div className="space-y-3">
                {h.faixas.map((f) => (
                  <div key={f.faixa}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="font-medium text-neutral-700">{FAIXAS[f.faixa - 1]}</span>
                      <span className="tabular-nums text-neutral-900">
                        {pct(f.pedidos / pedidosFaixas)} dos pedidos ·{" "}
                        <span className="text-neutral-500">{pct(f.receita / totalFaixas)} das vendas</span>
                      </span>
                    </div>
                    <Barra fracao={f.receita / totalFaixas} />
                    <p className="mt-1 text-xs text-neutral-500">
                      Entrega em {num(f.entregaMediana)} dias (mediana) · média {num(f.entregaMedia, 0)} dias
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-neutral-500">
                Prazo geral do fechamento à entrega: {num(r.entregaMediana)} dias (mediana), {num(r.entregaMedia, 0)} em
                média. Só conta pedido com as duas datas na planilha.
              </p>
            </Cartao>
          </div>

          <Cartao className="mt-4 overflow-x-auto">
            <h3 className="text-sm font-semibold text-neutral-800">Maiores clientes (período todo)</h3>
            <p className="mb-3 text-xs text-neutral-500">
              &quot;Compra a cada&quot; é o tempo médio entre um mês com pedido e o próximo. &quot;Parado há&quot; conta até{" "}
              {mesAno(r.fim)}, o último mês da planilha.
            </p>
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Cliente</th>
                  <th className="py-2 pr-3 text-right">Vendas (LTV)</th>
                  <th className="py-2 pr-3 text-right">Pedidos</th>
                  <th className="py-2 pr-3 text-right">Meses com compra</th>
                  <th className="py-2 pr-3 text-right">Compra a cada</th>
                  <th className="py-2 pr-3 text-right">Ticket médio</th>
                  <th className="py-2 pr-3 text-right">Período</th>
                  <th className="py-2 text-right">Parado há</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {ltv.clientes.map((c, i) => (
                  <tr key={c.conta}>
                    <td className="py-2 pr-3 tabular-nums text-neutral-400">{i + 1}</td>
                    <td className="py-2 pr-3 font-medium text-neutral-800">
                      {c.conta}
                      {c.canal !== "Demais clientes" && (
                        <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700">
                          rede/revenda
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">{brl(c.receita)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{num(c.pedidos)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{num(c.mesesCompra)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{meses(c.intervalo)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{brl(c.receita / c.pedidos)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-neutral-600">
                      {mesAno(c.primeiro)} a {mesAno(c.ultimo)}
                      <span className="block text-xs text-neutral-400">{meses(c.vida)}</span>
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {c.mesesSemComprar === 0 ? (
                        <span className="text-green-700">comprou no mês</span>
                      ) : (
                        <span className={c.mesesSemComprar >= 12 ? "text-red-600" : "text-neutral-600"}>
                          {meses(c.mesesSemComprar)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Cartao>
        </section>

        <section>
          <Titulo numero={6} id="vendedores" sub={`Desde janeiro de ${ultimoAno - 2}, pelo nome do vendedor anotado na planilha.`}>
            Vendedores
          </Titulo>
          <Cartao className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
                  <th className="py-2 pr-3">Vendedor</th>
                  <th className="w-[40%] py-2 pr-3">Vendas</th>
                  <th className="py-2 pr-3 text-right">Pedidos</th>
                  <th className="py-2 text-right">Ticket médio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {h.vendedores.map((v) => (
                  <tr key={v.vendedor}>
                    <td className="py-2 pr-3 font-medium text-neutral-800">{v.vendedor}</td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-3">
                        <div className="flex-1">
                          <Barra fracao={v.receita / (h.vendedores[0]?.receita || 1)} />
                        </div>
                        <span className="w-36 text-right tabular-nums">
                          {brlCurto(v.receita)}{" "}
                          <span className="text-xs text-neutral-500">({pct(v.receita / totalVend)})</span>
                        </span>
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{num(v.pedidos)}</td>
                    <td className="py-2 text-right tabular-nums">{brl(v.ticketMedio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Cartao>
        </section>

        {acoes && <OQueFazerAgora a={acoes} l={ltv} receitaTotal={r.receitaTotal ?? 0} />}

        {/* Notas de rodapé (Samuel, 10/12/26): sem título nem número, só um rodapé discreto. */}
        <footer className="border-t border-neutral-200 pt-4">
          <ul className="list-disc space-y-1 pl-5 text-xs text-neutral-500">
            <li>
              Fonte: planilha de pedidos comerciais fechados. {num(r.pedidosTotal)} pedidos com valor, somando{" "}
              {brl(r.receitaTotal)}. {num(r.zerados)} pedidos sem valor (troca, bonificação, cancelado) ficam de fora.
            </li>
            <li>
              Cada pedido conta no mês do fechamento. Pedido parcelado conta inteiro nesse mês — por isso pode ser
              diferente do que entrou no caixa.
            </li>
            <li>
              Todas as filiais da Big Lar contam como um cliente só. Pedidos da Hiper Gôndolas e da Forte (inclusive
              os anotados com esses vendedores) contam como canal de revenda.
            </li>
            <li>
              Tempo entre compras e tempo comprando são medidos em meses (mês do pedido), porque a planilha não tem a
              data de fechamento em 2024 e 2025. Dois pedidos no mesmo mês contam como 2 pedidos, mas como um mês de
              compra.
            </li>
            <li>
              LTV é o total que um cliente já comprou no período. CAC não aparece porque não temos o gasto com
              marketing e com o time comercial.
            </li>
          </ul>
        </footer>
      </main>
  );
}

// ---------- Ano em detalhe ----------

// "2026-07-31" -> "31/07/2026"
function diaBr(iso: string | null | undefined) {
  if (!iso) return "—";
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

// Valor curto pra caber na tabela mês a mês: 1,06 mi / 657 mil / 4,8 mil.
function curtoTabela(valor: number) {
  if (!valor) return "—";
  if (valor >= 1_000_000)
    return `${(valor / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mi`;
  if (valor >= 10_000) return `${Math.round(valor / 1_000).toLocaleString("pt-BR")} mil`;
  if (valor >= 1_000)
    return `${(valor / 1_000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mil`;
  return brl(valor);
}

function AnoDetalhe({
  d,
  anos,
  anoSel,
  ytdAno,
  ytdMes,
}: {
  d: AnoDetalheDados;
  anos: number[];
  anoSel: number;
  ytdAno: number | null;
  ytdMes: number | null;
}) {
  const r = d.resumo;
  const emAndamento = ytdAno === d.ano;
  const totalVend = d.vendedores.reduce((s, v) => s + v.receita, 0) || 1;
  const maiorVend = d.vendedores[0]?.receita || 1;
  const maiorMes = Math.max(1, ...d.meses.map((m) => m.receita));
  const totalCanais = d.canais.reduce((s, c) => s + c.receita, 0) || 1;
  // Matriz vendedor x mês: os 10 maiores, o resto soma em "Demais vendedores".
  const principais = d.vendedores.slice(0, 10);
  const demais = d.vendedores.slice(10);
  const linhaDemais = demais.length
    ? Array.from({ length: 12 }, (_, i) => demais.reduce((s, v) => s + (v.porMes[i] ?? 0), 0))
    : null;
  const totaisPorMes = d.meses.map((m) => m.receita);
  const mesesComDado = d.meses.filter((m) => m.pedidos > 0);
  const periodoTexto =
    r.primeiroDia && r.ultimoDia ? `${diaBr(r.primeiroDia)} a ${diaBr(r.ultimoDia)}` : "sem pedidos no ano";

  return (
    <section>
      <Titulo
        numero={2}
        id="ano-detalhe"
        sub={`Tudo de ${d.ano} num lugar só: vendas, período, vendedor, ticket médio e LTV. Pedidos de ${periodoTexto}${
          emAndamento && ytdMes ? ` (ano em andamento, último mês com pedido: ${MESES_LONGOS[ytdMes - 1]})` : ""
        }.`}
      >
        {d.ano} em detalhe
      </Titulo>

      <div className="mb-3 flex flex-wrap gap-2">
        {anos.map((a) => (
          <Link
            key={a}
            href={`/dashboard/historico?ano=${a}#ano-detalhe`}
            scroll={false}
            className={`rounded-full border px-3 py-1 text-sm font-medium ${
              a === anoSel
                ? "border-[#2563eb] bg-[#2563eb] text-white"
                : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300"
            }`}
          >
            {a}
          </Link>
        ))}
      </div>

      {/* Os números principais */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          rotulo="Vendas fechadas"
          valor={brlCurto(r.receita)}
          detalhe={
            <>
              {brl(r.receita)}
              <br />
              {emAndamento ? "ano anterior inteiro: " : "ano anterior: "}
              {brlCurto(r.receitaAnoAnterior)}
              {!emAndamento && (
                <>
                  {" "}
                  <Variacao valor={variacao(r.receita, r.receitaAnoAnterior)} />
                </>
              )}
            </>
          }
        />
        <Kpi
          rotulo="Pedidos"
          valor={num(r.pedidos)}
          detalhe={
            <>
              em {num(r.mesesComPedido)} {r.mesesComPedido === 1 ? "mês" : "meses"} · média de{" "}
              {num(r.mesesComPedido ? r.pedidos / r.mesesComPedido : 0, 0)} por mês
              <br />
              ano anterior: {num(r.pedidosAnoAnterior)}
            </>
          }
        />
        <Kpi
          rotulo="Ticket médio"
          valor={brl(r.ticketMedio)}
          detalhe={
            <>
              mediana (pedido do meio): {brl(r.ticketMediano)}
              <br />
              ano anterior: {brl(r.ticketAnoAnterior)} <Variacao valor={variacao(r.ticketMedio, r.ticketAnoAnterior)} />
            </>
          }
        />
        <Kpi
          rotulo="Média de vendas por mês"
          valor={brlCurto(r.mesesComPedido ? r.receita / r.mesesComPedido : null)}
          detalhe={
            r.melhorMes ? (
              <>
                melhor mês: {MESES_LONGOS[r.melhorMes.mes - 1]} ({brlCurto(r.melhorMes.receita)})
              </>
            ) : undefined
          }
        />
        <Kpi
          rotulo="Clientes que compraram"
          valor={num(r.clientes)}
          detalhe={
            <>
              {num(r.clientesDiretos)} diretos + {num(r.clientes - r.clientesDiretos)} rede/revenda
              <br />
              ano anterior: {num(r.clientesAnoAnterior)}
            </>
          }
        />
        <Kpi
          rotulo="Clientes novos (1ª compra no ano)"
          valor={num(r.clientesNovos)}
          detalhe={
            <>
              clientes diretos · trouxeram {brlCurto(r.receitaNovos)} (
              {pct(r.receitaNovos / ((r.receitaNovos + r.receitaRecorrentes) || 1))} dos diretos)
            </>
          }
        />
        <Kpi
          rotulo="Clientes que já eram clientes"
          valor={num(r.clientesRecorrentes)}
          detalhe={
            <>
              clientes diretos · compraram {brlCurto(r.receitaRecorrentes)}
              <br />
              {pct(r.pctRecompraNoAno)} fizeram 2 ou mais pedidos no ano
            </>
          }
        />
        <Kpi
          rotulo="LTV médio dos clientes do ano"
          valor={brl(r.ltvMedioAtivos)}
          detalhe={
            <>
              tudo que cada cliente direto já comprou na vida (mediana {brl(r.ltvMedianoAtivos)})
              <br />
              no ano, cada um comprou em média {brl(r.compraMediaNoAno)}
            </>
          }
        />
      </div>

      {r.maiorPedido && (
        <p className="mt-3 text-sm text-neutral-600">
          Maior pedido do ano: <strong className="text-neutral-900">{brl(r.maiorPedido.valor)}</strong> —{" "}
          {r.maiorPedido.conta}, vendedor {r.maiorPedido.vendedor}, em {diaBr(r.maiorPedido.dia)}.
        </p>
      )}

      {/* Vendedor por vendedor */}
      <Cartao className="mt-4 overflow-x-auto">
        <h3 className="text-sm font-semibold text-neutral-800">Vendedor por vendedor — {d.ano}</h3>
        <p className="mb-3 text-xs text-neutral-500">
          Pelo nome do vendedor anotado em cada pedido. &quot;LTV médio&quot; é a média do que os clientes diretos
          atendidos por ele já compraram na vida toda. &quot;Novos&quot; são clientes diretos cuja primeira compra foi
          em {d.ano}. HIPER e FORTE são as revendas, não pessoas.
        </p>
        <table className="w-full min-w-[1080px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
              <th className="py-2 pr-3">#</th>
              <th className="py-2 pr-3">Vendedor</th>
              <th className="w-[22%] py-2 pr-3">Vendas</th>
              <th className="py-2 pr-3 text-right">Pedidos</th>
              <th className="py-2 pr-3 text-right">Ticket médio</th>
              <th className="py-2 pr-3 text-right">Ticket mediano</th>
              <th className="py-2 pr-3 text-right">Clientes</th>
              <th className="py-2 pr-3 text-right">Novos</th>
              <th className="py-2 pr-3 text-right">LTV médio</th>
              <th className="py-2 pr-3 text-right">Período</th>
              <th className="py-2 text-right">Melhor mês</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {d.vendedores.map((v, i) => (
              <tr key={v.vendedor}>
                <td className="py-2 pr-3 tabular-nums text-neutral-400">{i + 1}</td>
                <td className="py-2 pr-3 font-medium text-neutral-800">{v.vendedor}</td>
                <td className="py-2 pr-3">
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <Barra fracao={v.receita / maiorVend} />
                    </div>
                    <span className="w-28 text-right text-xs tabular-nums text-neutral-700">
                      {brlCurto(v.receita)} <span className="text-neutral-400">({pct(v.receita / totalVend)})</span>
                    </span>
                  </div>
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(v.pedidos)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{brl(v.ticketMedio)}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-neutral-600">{brl(v.ticketMediano)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(v.clientes)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(v.novos)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{v.ltvMedio !== null ? brl(v.ltvMedio) : "—"}</td>
                <td className="py-2 pr-3 text-right text-xs tabular-nums text-neutral-600">
                  {diaBr(v.primeiroDia)} a {diaBr(v.ultimoDia)}
                </td>
                <td className="py-2 text-right text-xs tabular-nums text-neutral-600">
                  {MESES[v.melhorMes - 1]}
                  <span className="block text-neutral-400">{brlCurto(v.melhorMesReceita)}</span>
                </td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td />
              <td className="py-2 pr-3 text-neutral-900">Total</td>
              <td className="py-2 pr-3 text-right text-xs tabular-nums text-neutral-900">{brlCurto(r.receita)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{num(r.pedidos)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{brl(r.ticketMedio)}</td>
              <td className="py-2 pr-3 text-right tabular-nums text-neutral-600">{brl(r.ticketMediano)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{num(r.clientes)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{num(r.clientesNovos)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{brl(r.ltvMedioAtivos)}</td>
              <td className="py-2 pr-3 text-right text-xs tabular-nums text-neutral-600">{periodoTexto}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </Cartao>

      {/* Vendedor x mês */}
      <Cartao className="mt-4 overflow-x-auto">
        <h3 className="text-sm font-semibold text-neutral-800">Quanto cada vendedor vendeu em cada mês</h3>
        <p className="mb-3 text-xs text-neutral-500">
          Os 10 maiores vendedores do ano
          {linhaDemais ? `; os outros ${demais.length} aparecem somados em "Demais vendedores"` : ""}. &quot;mi&quot; é
          milhão.
        </p>
        <table className="w-full min-w-[960px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
              <th className="py-2 pr-3">Vendedor</th>
              {MESES.map((m) => (
                <th key={m} className="py-2 pr-2 text-right">
                  {m}
                </th>
              ))}
              <th className="py-2 text-right">Ano</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {principais.map((v) => {
              const maiorDaLinha = Math.max(...v.porMes);
              return (
                <tr key={v.vendedor}>
                  <td className="py-2 pr-3 font-medium text-neutral-800">{v.vendedor}</td>
                  {v.porMes.map((valor, i) => (
                    <td
                      key={i}
                      className={`py-2 pr-2 text-right text-xs tabular-nums ${
                        valor && valor === maiorDaLinha ? "font-bold text-[#2563eb]" : "text-neutral-700"
                      }`}
                    >
                      {curtoTabela(valor)}
                    </td>
                  ))}
                  <td className="py-2 text-right text-xs font-semibold tabular-nums">{curtoTabela(v.receita)}</td>
                </tr>
              );
            })}
            {linhaDemais && (
              <tr>
                <td className="py-2 pr-3 font-medium text-neutral-500">Demais vendedores</td>
                {linhaDemais.map((valor, i) => (
                  <td key={i} className="py-2 pr-2 text-right text-xs tabular-nums text-neutral-500">
                    {curtoTabela(valor)}
                  </td>
                ))}
                <td className="py-2 text-right text-xs font-semibold tabular-nums text-neutral-500">
                  {curtoTabela(demais.reduce((s, v) => s + v.receita, 0))}
                </td>
              </tr>
            )}
            <tr className="font-semibold">
              <td className="py-2 pr-3 text-neutral-900">Total do mês</td>
              {totaisPorMes.map((valor, i) => (
                <td key={i} className="py-2 pr-2 text-right text-xs tabular-nums text-neutral-900">
                  {curtoTabela(valor)}
                </td>
              ))}
              <td className="py-2 text-right text-xs tabular-nums text-neutral-900">{curtoTabela(r.receita)}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-2 text-xs text-neutral-500">Em azul, o melhor mês de cada vendedor.</p>
      </Cartao>

      {/* Mês a mês do ano */}
      <Cartao className="mt-4 overflow-x-auto">
        <h3 className="mb-3 text-sm font-semibold text-neutral-800">Mês a mês de {d.ano}</h3>
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
              <th className="py-2 pr-3">Mês</th>
              <th className="w-[28%] py-2 pr-3">Vendas fechadas</th>
              <th className="py-2 pr-3 text-right">Pedidos</th>
              <th className="py-2 pr-3 text-right">Ticket médio</th>
              <th className="py-2 pr-3 text-right">Clientes</th>
              <th className="py-2 pr-3 text-right">Novos</th>
              <th className="py-2 text-right">Quem mais vendeu</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {mesesComDado.map((m) => (
              <tr key={m.mes}>
                <td className="py-2 pr-3 font-semibold text-neutral-800">{MESES[m.mes - 1]}</td>
                <td className="py-2 pr-3">
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <Barra fracao={m.receita / maiorMes} />
                    </div>
                    <span className="w-28 text-right font-semibold tabular-nums text-neutral-900">
                      {brlCurto(m.receita)}
                    </span>
                  </div>
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(m.pedidos)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{brl(m.ticket)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(m.clientes)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(m.novos)}</td>
                <td className="py-2 text-right text-xs text-neutral-700">
                  {m.lider}
                  <span className="block text-neutral-400">{brlCurto(m.liderReceita)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>

      {/* Maiores clientes do ano, com LTV */}
      <Cartao className="mt-4 overflow-x-auto">
        <h3 className="text-sm font-semibold text-neutral-800">Maiores clientes de {d.ano} (20 primeiros)</h3>
        <p className="mb-3 text-xs text-neutral-500">
          &quot;LTV&quot; é tudo que o cliente já comprou desde a primeira compra, não só no ano. &quot;Vendedor&quot; é
          quem mais vendeu pra ele no ano.
        </p>
        <table className="w-full min-w-[1080px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
              <th className="py-2 pr-3">#</th>
              <th className="py-2 pr-3">Cliente</th>
              <th className="py-2 pr-3">Vendedor</th>
              <th className="py-2 pr-3 text-right">Vendas no ano</th>
              <th className="py-2 pr-3 text-right">Pedidos</th>
              <th className="py-2 pr-3 text-right">Ticket médio</th>
              <th className="py-2 pr-3 text-right">Período no ano</th>
              <th className="py-2 pr-3 text-right">LTV (vida toda)</th>
              <th className="py-2 pr-3 text-right">Pedidos na vida</th>
              <th className="py-2 text-right">Cliente desde</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {d.clientes.map((c, i) => (
              <tr key={c.conta}>
                <td className="py-2 pr-3 tabular-nums text-neutral-400">{i + 1}</td>
                <td className="py-2 pr-3 font-medium text-neutral-800">
                  {c.conta}
                  {c.canal !== "Demais clientes" ? (
                    <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700">
                      rede/revenda
                    </span>
                  ) : c.novo ? (
                    <span className="ml-2 rounded bg-green-50 px-1.5 py-0.5 text-[11px] font-medium text-green-700">
                      cliente novo
                    </span>
                  ) : null}
                </td>
                <td className="py-2 pr-3 text-neutral-700">{c.vendedor}</td>
                <td className="py-2 pr-3 text-right font-semibold tabular-nums">{brl(c.receita)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(c.pedidos)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{brl(c.ticketMedio)}</td>
                <td className="py-2 pr-3 text-right text-xs tabular-nums text-neutral-600">
                  {c.primeiroDia === c.ultimoDia ? diaBr(c.primeiroDia) : `${diaBr(c.primeiroDia)} a ${diaBr(c.ultimoDia)}`}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">{brl(c.ltvVida)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(c.pedidosVida)}</td>
                <td className="py-2 text-right text-xs tabular-nums text-neutral-600">{mesAno(c.primeiroMesVida)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Cartao>
          <h3 className="mb-3 text-sm font-semibold text-neutral-800">Vendas por canal em {d.ano}</h3>
          <div className="space-y-3">
            {d.canais.map((c) => (
              <div key={c.canal}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="font-medium text-neutral-700">{c.canal}</span>
                  <span className="tabular-nums text-neutral-900">
                    {brlCurto(c.receita)} <span className="text-neutral-500">({pct(c.receita / totalCanais)})</span>
                  </span>
                </div>
                <Barra fracao={c.receita / totalCanais} />
                <p className="mt-1 text-xs text-neutral-500">
                  {num(c.pedidos)} pedidos · ticket médio {brl(c.ticketMedio)}
                </p>
              </div>
            ))}
          </div>
        </Cartao>

        <Cartao className="overflow-x-auto">
          <h3 className="mb-3 text-sm font-semibold text-neutral-800">10 maiores pedidos de {d.ano}</h3>
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
                <th className="py-2 pr-3">Data</th>
                <th className="py-2 pr-3">Cliente</th>
                <th className="py-2 pr-3">Vendedor</th>
                <th className="py-2 text-right">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {d.maioresPedidos.map((p, i) => (
                <tr key={`${p.dia}-${i}`}>
                  <td className="py-2 pr-3 text-xs tabular-nums text-neutral-600">{diaBr(p.dia)}</td>
                  <td className="py-2 pr-3 font-medium text-neutral-800">{p.conta}</td>
                  <td className="py-2 pr-3 text-neutral-700">{p.vendedor}</td>
                  <td className="py-2 text-right font-semibold tabular-nums">
                    {brl(p.valor)}
                    {p.diasEntrega !== null && (
                      <span className="block text-xs font-normal text-neutral-400">entrega em {p.diasEntrega} dias</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Cartao>
      </div>
    </section>
  );
}
