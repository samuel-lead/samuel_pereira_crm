// Perguntas do formulário "normal" (mentoria: Aula, CRM, BIO...) — Samuel (07/12/26):
// ele edita o texto de cada pergunta e das opções no painel. A classificação do lead
// (super qualificado / qualificado / desqualificado) vale pela POSIÇÃO da opção, então
// trocar as palavras não quebra nada:
//   * tempo no mercado: 3ª e 4ª opções = tempo alto
//   * disponibilidade financeira: 1ª opção = consegue investir
//   * "prioridade" é sim/não: só o texto muda
export type ChavePerguntaPadrao =
  | "tempoMercado"
  | "atuacao"
  | "maiorDesafio"
  | "prioridade"
  | "disponibilidadeFinanceira";

export type PerguntaPadrao = {
  pergunta: string;
  // Só nas perguntas de escolha.
  opcoes?: string[];
};

export type PerguntasPadrao = Record<ChavePerguntaPadrao, PerguntaPadrao>;

export const PERGUNTAS_PADRAO: PerguntasPadrao = {
  tempoMercado: {
    pergunta: "Há quanto tempo você está no mercado imobiliário?",
    opcoes: ["Comecei agora", "6 meses", "Mais de 1 ano", "Mais de 2 anos"],
  },
  atuacao: {
    pergunta: "Hoje você é...",
    opcoes: ["Corretor", "Gerente", "Dono de imobiliária"],
  },
  maiorDesafio: { pergunta: "Qual tem sido o seu maior desafio?" },
  prioridade: { pergunta: "Resolver esse desafio para você hoje é uma prioridade?" },
  disponibilidadeFinanceira: {
    pergunta: "Hoje você tem disponibilidade financeira pra estar investindo na solução desse desafio?",
    opcoes: ["Sim, posso investir", "Não, não consigo investir nada", "Depende do valor do investimento"],
  },
};

// Quantas opções cada pergunta de escolha aceita (tempo e disponibilidade têm
// posição fixa pra classificação; "atuação" é livre).
export const OPCOES_FIXAS: Partial<Record<ChavePerguntaPadrao, number>> = {
  tempoMercado: 4,
  disponibilidadeFinanceira: 3,
};
export const MAX_OPCOES_ATUACAO = 8;

export const CHAVES_PERGUNTAS_PADRAO: ChavePerguntaPadrao[] = [
  "tempoMercado",
  "atuacao",
  "maiorDesafio",
  "prioridade",
  "disponibilidadeFinanceira",
];

// Junta o que foi salvo com o padrão: qualquer coisa faltando ou fora do formato
// volta pro texto padrão. Nunca confia no que veio de fora.
export function normalizarPerguntasPadrao(bruto: unknown): PerguntasPadrao {
  const salvo = bruto && typeof bruto === "object" ? (bruto as Record<string, unknown>) : {};
  const resultado = {} as PerguntasPadrao;
  for (const chave of CHAVES_PERGUNTAS_PADRAO) {
    const padrao = PERGUNTAS_PADRAO[chave];
    const item = salvo[chave] && typeof salvo[chave] === "object" ? (salvo[chave] as Record<string, unknown>) : {};
    const pergunta = String(item.pergunta ?? "").trim().slice(0, 300) || padrao.pergunta;
    if (!padrao.opcoes) {
      resultado[chave] = { pergunta };
      continue;
    }
    const fixas = OPCOES_FIXAS[chave];
    let opcoes = Array.isArray(item.opcoes)
      ? item.opcoes.map((o) => String(o ?? "").trim().slice(0, 100)).filter(Boolean)
      : [];
    if (fixas) {
      // Posição fixa: precisa ter exatamente o número certo, senão volta pro padrão.
      if (opcoes.length !== fixas) opcoes = padrao.opcoes;
    } else {
      opcoes = opcoes.slice(0, MAX_OPCOES_ATUACAO);
      if (opcoes.length < 2) opcoes = padrao.opcoes;
    }
    resultado[chave] = { pergunta, opcoes };
  }
  return resultado;
}

// Se igual ao padrão, não precisa guardar nada (null = perguntas padrão).
export function ehIgualAoPadrao(perguntas: PerguntasPadrao): boolean {
  return JSON.stringify(perguntas) === JSON.stringify(PERGUNTAS_PADRAO);
}
