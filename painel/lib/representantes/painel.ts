// Contas do painel de representantes (Inove Gôndolas). Tudo calculado aqui, em cima dos leads que
// vieram pelos links dos representantes. Datas sempre no fuso de Brasília.
const FUSO = "America/Sao_Paulo";

export type LeadRep = {
  id: string;
  nome: string;
  telefone_e164: string | null;
  declarado_em: string;
  status: string;
  valor_venda: number | null;
  vendido_em: string | null;
  representante_id: string;
  nivel_ordem: number;
  representante_veio_de: string | null;
};

export type Rep = { id: string; nome: string; ativo: boolean };

export type Ponto = { chave: string; rotulo: string; leads: number; vendas: number; valor: number };

export type LinhaRanking = {
  id: string;
  nome: string;
  ativo: boolean;
  leads: number;
  vendas: number;
  valor: number;
  conversao: number | null;
  ticket: number | null;
  ultimoCadastro: string | null;
};

export type LinhaLista = {
  id: string;
  nome: string;
  telefone: string | null;
  representante: string;
  veioDe: string | null;
  etapa: string;
  cadastro: string;
  vendido: boolean;
  valor: number | null;
  vendidoEm: string | null;
};

export type ResultadoPainel = {
  leads: number;
  vendas: number;
  valor: number;
  conversao: number | null;
  ticket: number | null;
  representantesAtivos: number;
  pontos: Ponto[];
  agrupamento: "dia" | "mes";
  ranking: LinhaRanking[];
  etapas: { nome: string; total: number }[];
  origens: { nome: string; total: number }[];
  lista: LinhaLista[];
  totalLista: number;
};

const dia = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: FUSO });

function dentro(iso: string | null, inicio: Date | null, fim: Date | null) {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (inicio && t < inicio.getTime()) return false;
  if (fim && t >= fim.getTime()) return false;
  return true;
}

function nomeMes(chave: string) {
  const [a, m] = chave.split("-");
  const nomes = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  return `${nomes[Number(m) - 1]}/${a.slice(2)}`;
}

function somarDias(chaveDia: string, n: number) {
  const [a, m, d] = chaveDia.split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function calcularPainel(args: {
  leads: LeadRep[];
  reps: Rep[];
  niveis: Map<number, string>;
  inicio: Date | null;
  fim: Date | null;
  repId: string | null;
  ver: "leads" | "vendas";
  busca: string;
  limite: number;
}): ResultadoPainel {
  const { reps, niveis, inicio, fim, repId, ver, busca, limite } = args;
  const nomePorRep = new Map(reps.map((r) => [r.id, r.nome]));
  const base = args.leads.filter((l) => !repId || l.representante_id === repId);

  const cadastrados = base.filter((l) => dentro(l.declarado_em, inicio, fim));
  const vendidos = base.filter((l) => l.status === "vendido" && dentro(l.vendido_em, inicio, fim));

  const valor = vendidos.reduce((s, l) => s + Number(l.valor_venda ?? 0), 0);

  // Gráfico: por dia se o período é curto (até ~2 meses), senão por mês.
  const diasPeriodo = inicio && fim ? Math.round((fim.getTime() - inicio.getTime()) / 86400000) : null;
  const agrupamento: "dia" | "mes" = diasPeriodo !== null && diasPeriodo <= 62 ? "dia" : "mes";
  const mapa = new Map<string, Ponto>();
  const pegar = (chave: string) => {
    let p = mapa.get(chave);
    if (!p) {
      p = { chave, rotulo: "", leads: 0, vendas: 0, valor: 0 };
      mapa.set(chave, p);
    }
    return p;
  };
  const chaveDe = (iso: string) => (agrupamento === "dia" ? dia(iso) : dia(iso).slice(0, 7));
  for (const l of cadastrados) pegar(chaveDe(l.declarado_em)).leads += 1;
  for (const l of vendidos) {
    const p = pegar(chaveDe(l.vendido_em!));
    p.vendas += 1;
    p.valor += Number(l.valor_venda ?? 0);
  }
  // Preenche os dias/meses vazios pra o gráfico não "pular" datas.
  if (agrupamento === "dia" && inicio && fim) {
    const ini = dia(inicio.toISOString());
    const ultimo = dia(new Date(fim.getTime() - 1).toISOString());
    for (let c = ini; c <= ultimo; c = somarDias(c, 1)) pegar(c);
  } else if (agrupamento === "mes" && mapa.size > 0) {
    const chaves = [...mapa.keys()].sort();
    let [a, m] = chaves[0].split("-").map(Number);
    const [af, mf] = chaves[chaves.length - 1].split("-").map(Number);
    while (a < af || (a === af && m <= mf)) {
      pegar(`${a}-${String(m).padStart(2, "0")}`);
      m += 1;
      if (m > 12) {
        m = 1;
        a += 1;
      }
    }
  }
  const pontos = [...mapa.values()]
    .sort((x, y) => x.chave.localeCompare(y.chave))
    .map((p) => ({
      ...p,
      rotulo: agrupamento === "dia" ? `${p.chave.slice(8, 10)}/${p.chave.slice(5, 7)}` : nomeMes(p.chave),
    }));

  // Ranking por representante (ignora o filtro de representante, pra comparar todos).
  const ranking: LinhaRanking[] = reps
    .map((r) => {
      const meusLeads = args.leads.filter((l) => l.representante_id === r.id && dentro(l.declarado_em, inicio, fim));
      const minhasVendas = args.leads.filter((l) => l.representante_id === r.id && l.status === "vendido" && dentro(l.vendido_em, inicio, fim));
      const v = minhasVendas.reduce((s, l) => s + Number(l.valor_venda ?? 0), 0);
      const ultimo = args.leads
        .filter((l) => l.representante_id === r.id)
        .reduce<string | null>((u, l) => (!u || l.declarado_em > u ? l.declarado_em : u), null);
      return {
        id: r.id,
        nome: r.nome,
        ativo: r.ativo,
        leads: meusLeads.length,
        vendas: minhasVendas.length,
        valor: v,
        conversao: meusLeads.length > 0 ? minhasVendas.length / meusLeads.length : null,
        ticket: minhasVendas.length > 0 ? v / minhasVendas.length : null,
        ultimoCadastro: ultimo,
      };
    })
    .sort((a, b) => b.valor - a.valor || b.vendas - a.vendas || b.leads - a.leads);

  // Onde estão os leads cadastrados no período, e de onde vieram.
  const contar = (chaves: string[]) => {
    const m = new Map<string, number>();
    for (const c of chaves) m.set(c, (m.get(c) ?? 0) + 1);
    return [...m.entries()].map(([nome, total]) => ({ nome, total })).sort((a, b) => b.total - a.total);
  };
  const etapaDe = (l: LeadRep) => (l.status === "vendido" ? "Vendido" : (niveis.get(l.nivel_ordem) ?? "Novos Leads"));
  const etapas = contar(cadastrados.map(etapaDe));
  const origens = contar(cadastrados.map((l) => (l.representante_veio_de?.trim() ? l.representante_veio_de.trim() : "Não informado"))).slice(0, 8);

  // Lista (leads cadastrados no período ou vendas do período), com busca.
  const termo = busca.trim().toLowerCase();
  const digitos = termo.replace(/\D/g, "");
  const origemLista = ver === "vendas" ? vendidos : cadastrados;
  const filtrada = origemLista
    .filter((l) => {
      if (!termo) return true;
      return l.nome.toLowerCase().includes(termo) || (digitos.length >= 3 && (l.telefone_e164 ?? "").includes(digitos));
    })
    .sort((a, b) => {
      const ka = ver === "vendas" ? (a.vendido_em ?? "") : a.declarado_em;
      const kb = ver === "vendas" ? (b.vendido_em ?? "") : b.declarado_em;
      return kb.localeCompare(ka);
    });
  const lista: LinhaLista[] = filtrada.slice(0, limite).map((l) => ({
    id: l.id,
    nome: l.nome,
    telefone: l.telefone_e164,
    representante: nomePorRep.get(l.representante_id) ?? "—",
    veioDe: l.representante_veio_de,
    etapa: etapaDe(l),
    cadastro: l.declarado_em,
    vendido: l.status === "vendido",
    valor: l.valor_venda != null ? Number(l.valor_venda) : null,
    vendidoEm: l.vendido_em,
  }));

  return {
    leads: cadastrados.length,
    vendas: vendidos.length,
    valor,
    conversao: cadastrados.length > 0 ? vendidos.length / cadastrados.length : null,
    ticket: vendidos.length > 0 ? valor / vendidos.length : null,
    representantesAtivos: new Set(cadastrados.map((l) => l.representante_id)).size,
    pontos,
    agrupamento,
    ranking,
    etapas,
    origens,
    lista,
    totalLista: filtrada.length,
  };
}
