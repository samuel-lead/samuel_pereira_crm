// Sucesso do Cliente (Samuel, 15/12/26): as 4 etapas do quadro, na ordem (a última virou "Embaixador" em 15/12/26). Cliente sem etapa
// gravada (null) conta como Onboarding.
export const ETAPAS_SUCESSO = [
  { valor: "onboarding", nome: "Onboarding", descricao: "Cliente acabou de entrar" },
  { valor: "acompanhamento", nome: "Acompanhamento", descricao: "Em andamento, sendo acompanhado" },
  { valor: "renovacao", nome: "Renovação", descricao: "Perto de renovar" },
  // O valor interno continua "fidelizacao" (é o que está gravado no banco); só o nome na tela mudou.
  { valor: "fidelizacao", nome: "Embaixador", descricao: "Cliente que representa a empresa, parceiro." },
] as const;

export type EtapaSucesso = (typeof ETAPAS_SUCESSO)[number]["valor"];

export function etapaValida(valor: string): valor is EtapaSucesso {
  return ETAPAS_SUCESSO.some((e) => e.valor === valor);
}

// ---- Campos do card do cliente (vindos da planilha CS - SUCESSO DO CLIENTE, adaptados) ----

export const STATUS_SUCESSO = [
  { valor: "ok", nome: "Tudo certo", ponto: "bg-emerald-500", chip: "bg-emerald-100 text-emerald-700" },
  { valor: "atencao", nome: "Atenção", ponto: "bg-amber-500", chip: "bg-amber-100 text-amber-700" },
  { valor: "risco", nome: "Risco", ponto: "bg-red-500", chip: "bg-red-100 text-red-700" },
] as const;

export const ENGAJAMENTO_SUCESSO = [
  { valor: "alto", nome: "Alto", chip: "bg-emerald-100 text-emerald-700" },
  { valor: "medio", nome: "Médio", chip: "bg-amber-100 text-amber-700" },
  { valor: "baixo", nome: "Baixo", chip: "bg-red-100 text-red-700" },
] as const;

export const RENOVACAO_SUCESSO = [
  { valor: "nao_iniciada", nome: "Ainda não falei" },
  { valor: "em_conversa", nome: "Em conversa" },
  { valor: "renovou", nome: "Renovou" },
  { valor: "nao_renovou", nome: "Não renovou" },
] as const;

export function statusValido(v: string) {
  return STATUS_SUCESSO.some((s) => s.valor === v);
}
export function engajamentoValido(v: string) {
  return ENGAJAMENTO_SUCESSO.some((s) => s.valor === v);
}
export function renovacaoValida(v: string) {
  return RENOVACAO_SUCESSO.some((s) => s.valor === v);
}

// ---- Contas automáticas (ex-colunas "Tempo de casa", "Mês atual", "Dias restantes") ----

const FUSO = "America/Sao_Paulo";
const UM_DIA_MS = 24 * 60 * 60 * 1000;

// "2026-12-15" (data no fuso de São Paulo) -> milissegundos à meia-noite UTC desse dia.
function diaEmMs(dataISO: string) {
  const [a, m, d] = dataISO.slice(0, 10).split("-").map(Number);
  return Date.UTC(a, m - 1, d);
}

function diaDe(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: FUSO });
}

export function hojeSP() {
  return new Date().toLocaleDateString("en-CA", { timeZone: FUSO });
}

// Dias que faltam pro prazo final (negativo = já passou). null se não tem prazo.
export function diasRestantes(prazoFinal: string | null): number | null {
  if (!prazoFinal) return null;
  return Math.round((diaEmMs(prazoFinal) - diaEmMs(hojeSP())) / UM_DIA_MS);
}

function mesesCompletos(deISO: string, ateISO: string) {
  const [a1, m1, d1] = deISO.slice(0, 10).split("-").map(Number);
  const [a2, m2, d2] = ateISO.slice(0, 10).split("-").map(Number);
  let meses = (a2 - a1) * 12 + (m2 - m1);
  if (d2 < d1) meses -= 1;
  return Math.max(0, meses);
}

// "Cliente há 3 meses" / "há 12 dias".
export function tempoDeCasa(vendidoEm: string | null): string | null {
  if (!vendidoEm) return null;
  const inicio = diaDe(vendidoEm);
  const meses = mesesCompletos(inicio, hojeSP());
  if (meses >= 1) return `${meses} ${meses === 1 ? "mês" : "meses"} de casa`;
  const dias = Math.max(0, Math.round((diaEmMs(hojeSP()) - diaEmMs(inicio)) / UM_DIA_MS));
  return dias === 0 ? "Entrou hoje" : `${dias} ${dias === 1 ? "dia" : "dias"} de casa`;
}

// "Mês 3" ou, com prazo final, "Mês 3 de 6".
export function mesAtual(vendidoEm: string | null, prazoFinal: string | null): string | null {
  if (!vendidoEm) return null;
  const inicio = diaDe(vendidoEm);
  const atual = mesesCompletos(inicio, hojeSP()) + 1;
  if (!prazoFinal) return `Mês ${atual}`;
  const totalDias = (diaEmMs(prazoFinal) - diaEmMs(inicio)) / UM_DIA_MS;
  const total = Math.max(1, Math.round(totalDias / 30.44));
  return `Mês ${atual} de ${total}`;
}

// ---- Abas duplicadas (Samuel, 15/12/26) ----
// Só o Onboarding é exclusivo. Depois dele o cliente fica SEMPRE em Acompanhamento e também pode
// aparecer, como cópia, em Renovação e/ou Embaixador. No banco: sucesso_etapa é 'onboarding' ou
// 'acompanhamento'; as cópias são sucesso_em_renovacao e sucesso_embaixador.
export type PosicaoSucesso = {
  etapa: "onboarding" | "acompanhamento";
  em_renovacao: boolean;
  embaixador: boolean;
};

// Em quais abas o cliente aparece.
export function abasDoCliente(p: PosicaoSucesso): EtapaSucesso[] {
  if (p.etapa === "onboarding") return ["onboarding"];
  const abas: EtapaSucesso[] = ["acompanhamento"];
  if (p.em_renovacao) abas.push("renovacao");
  if (p.embaixador) abas.push("fidelizacao");
  return abas;
}

// O que acontece ao soltar um cliente numa aba (`destino`), vindo de outra (`origem`).
// - Onboarding: volta a ser só Onboarding (tira as cópias).
// - Acompanhamento: saindo do Onboarding, vira Acompanhamento; saindo de uma cópia (Renovação ou
//   Embaixador), só tira a cópia (o cliente continua em Acompanhamento).
// - Renovação / Embaixador: acrescenta a cópia (e tira do Onboarding, se estava lá).
export function aplicarMovimento(p: PosicaoSucesso, destino: EtapaSucesso, origem: EtapaSucesso): PosicaoSucesso {
  if (destino === "onboarding") return { etapa: "onboarding", em_renovacao: false, embaixador: false };
  if (destino === "acompanhamento") {
    if (origem === "renovacao") return { ...p, etapa: "acompanhamento", em_renovacao: false };
    if (origem === "fidelizacao") return { ...p, etapa: "acompanhamento", embaixador: false };
    return { ...p, etapa: "acompanhamento" };
  }
  if (destino === "renovacao") return { ...p, etapa: "acompanhamento", em_renovacao: true };
  return { ...p, etapa: "acompanhamento", embaixador: true };
}
