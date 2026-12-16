// Jornada do cliente (Samuel, 16/12/26): tipos e contas usados na tela do Samuel e na página
// pública do cliente. Nada aqui acessa o banco.

export type FaseJornada = {
  nome: string;
  descricao: string;
  entregas: string[];
  inicio_pct: number;
  fim_pct: number;
};

export type ComoFunciona = { titulo: string; texto: string };

export type ItemJornada = {
  // Só a tela do Samuel recebe o id (a página pública não).
  id?: string;
  tipo: "encontro" | "marco";
  titulo: string;
  objetivo: string | null;
  data: string | null; // "AAAA-MM-DD"
  hora: string | null; // "HH:MM"
  feito: boolean;
  // Data combinada com o cliente (só ela gera alerta e vira "seu próximo encontro").
  confirmado: boolean;
  resumo: string | null;
  link: string | null;
};

export type DadosJornada = {
  empresa: string;
  nome: string;
  produto: string | null;
  responsavel: string | null;
  inicio: string; // "AAAA-MM-DD"
  fim: string;
  promessa: string | null;
  meta: string | null;
  resultado: string | null;
  como_funciona: ComoFunciona[];
  fases: FaseJornada[];
  itens: ItemJornada[];
  nps_em: string | null;
};

const FUSO = "America/Sao_Paulo";
const UM_DIA_MS = 24 * 60 * 60 * 1000;

export function hojeISO() {
  return new Date().toLocaleDateString("en-CA", { timeZone: FUSO });
}

function emMs(dataISO: string) {
  const [a, m, d] = dataISO.slice(0, 10).split("-").map(Number);
  return Date.UTC(a, m - 1, d);
}

export function diasEntre(deISO: string, ateISO: string) {
  return Math.round((emMs(ateISO) - emMs(deISO)) / UM_DIA_MS);
}

export function somarDias(dataISO: string, dias: number) {
  return new Date(emMs(dataISO) + dias * UM_DIA_MS).toISOString().slice(0, 10);
}

export function dataBR(dataISO: string | null, curta = false) {
  if (!dataISO) return "—";
  const [a, m, d] = dataISO.slice(0, 10).split("-");
  return curta ? `${d}/${m}` : `${d}/${m}/${a}`;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function dataExtensa(dataISO: string) {
  const [a, m, d] = dataISO.slice(0, 10).split("-").map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
}

// Progresso da jornada de hoje, de 0 a 100.
export function progressoJornada(inicio: string, fim: string, hoje = hojeISO()) {
  const total = diasEntre(inicio, fim);
  if (total <= 0) return 100;
  const feito = diasEntre(inicio, hoje);
  return Math.max(0, Math.min(100, Math.round((feito / total) * 100)));
}

export type FaseCalculada = FaseJornada & {
  inicio: string;
  fim: string;
  estado: "concluida" | "andamento" | "proxima";
};

// Datas reais de cada fase (a % da fase aplicada sobre o período da jornada) e se já passou.
export function calcularFases(fases: FaseJornada[], inicio: string, fim: string, hoje = hojeISO()): FaseCalculada[] {
  const total = diasEntre(inicio, fim);
  return fases.map((f) => {
    const ini = somarDias(inicio, Math.round((f.inicio_pct / 100) * total));
    const final = somarDias(inicio, Math.round((f.fim_pct / 100) * total));
    const estado = hoje >= final ? "concluida" : hoje >= ini ? "andamento" : "proxima";
    return { ...f, inicio: ini, fim: final, estado };
  });
}

// Se a jornada só tem "andamento" por causa de arredondamento, garante no máximo uma fase em andamento.
export function faseAtual(fases: FaseCalculada[]) {
  return fases.find((f) => f.estado === "andamento") ?? null;
}

export function estadoDoItem(
  item: ItemJornada,
  hoje = hojeISO()
): "feito" | "hoje" | "atrasado" | "previsto" | "agendar" {
  if (item.feito) return "feito";
  if (!item.data) return "agendar";
  if (!item.confirmado) return item.data < hoje ? "agendar" : "previsto";
  if (item.data === hoje) return "hoje";
  if (item.data < hoje) return "atrasado";
  return "previsto";
}

export function proximoEncontro(itens: ItemJornada[], hoje = hojeISO()) {
  return (
    itens
      .filter((i) => i.tipo === "encontro" && !i.feito && i.confirmado && i.data && i.data >= hoje)
      .sort((a, b) => (a.data! < b.data! ? -1 : a.data! > b.data! ? 1 : 0))[0] ?? null
  );
}

export function primeiroNome(nome: string) {
  return nome.trim().split(/\s+/)[0] || nome;
}

// "Mês 2 de 6" pela jornada.
export function textoMes(inicio: string, fim: string, hoje = hojeISO()) {
  const total = Math.max(1, Math.round(diasEntre(inicio, fim) / 30.44));
  const atual = Math.min(total, Math.max(1, Math.floor(diasEntre(inicio, hoje) / 30.44) + 1));
  return diasEntre(inicio, hoje) < 0 ? "Começa em breve" : `Mês ${atual} de ${total}`;
}

export const MOTIVOS_NAO_RENOVOU = [
  "Preço",
  "Sem tempo para se dedicar",
  "Resultado abaixo do esperado",
  "Mudou de foco ou de negócio",
  "Sem retorno do cliente",
  "Não era o momento",
  "Outro motivo",
] as const;
