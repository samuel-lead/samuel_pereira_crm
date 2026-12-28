import { semFarming, funilConsorcio, funilGondolas, semReuniaoNoFunil, ehImobiliario, funilDiasAbordagem, noShowEmVendas } from "@/lib/terminologia";

export const CORES_NIVEL: Record<
  number,
  {
    faixa: string;
    texto: string;
    badge: string;
    header: string;
    borda: string;
    pilula: string;
    solido: string;
  }
> = {
  0: {
    faixa: "bg-neutral-800",
    texto: "text-neutral-700",
    badge: "bg-neutral-300 text-neutral-800",
    header: "bg-neutral-100",
    borda: "border-neutral-400",
    pilula: "bg-neutral-800 text-white",
    solido: "bg-gradient-to-br from-neutral-800 to-black",
  },
  1: {
    faixa: "bg-slate-500",
    texto: "text-slate-700",
    badge: "bg-slate-200 text-slate-700",
    header: "bg-slate-50",
    borda: "border-slate-200",
    pilula: "bg-slate-600 text-white",
    solido: "bg-gradient-to-br from-slate-500 to-slate-600",
  },
  2: {
    faixa: "bg-slate-500",
    texto: "text-slate-700",
    badge: "bg-slate-200 text-slate-700",
    header: "bg-slate-50",
    borda: "border-slate-200",
    pilula: "bg-slate-600 text-white",
    solido: "bg-gradient-to-br from-slate-500 to-slate-600",
  },
  3: {
    faixa: "bg-slate-500",
    texto: "text-slate-700",
    badge: "bg-slate-200 text-slate-700",
    header: "bg-slate-50",
    borda: "border-slate-200",
    pilula: "bg-slate-600 text-white",
    solido: "bg-gradient-to-br from-slate-500 to-slate-600",
  },
  4: {
    faixa: "bg-green-600",
    texto: "text-green-700",
    badge: "bg-green-200 text-green-700",
    header: "bg-green-50",
    borda: "border-green-300",
    pilula: "bg-green-700 text-white",
    solido: "bg-gradient-to-br from-green-600 to-green-700",
  },
  5: {
    faixa: "bg-red-500",
    texto: "text-red-700",
    badge: "bg-red-200 text-red-700",
    header: "bg-red-50",
    borda: "border-red-200",
    pilula: "bg-red-600 text-white",
    solido: "bg-gradient-to-br from-red-500 to-red-600",
  },
  // "Reagendamento" — lead que tinha reunião marcada e avisou antes que
  // ia precisar remarcar. Âmbar por ser "precisa de atenção, mas não é
  // tão grave quanto No Show" — mesma linguagem de cor já usada em outras
  // partes do painel pra esse tipo de estado.
  6: {
    faixa: "bg-amber-500",
    texto: "text-amber-700",
    badge: "bg-amber-200 text-amber-700",
    header: "bg-amber-50",
    borda: "border-amber-200",
    pilula: "bg-amber-600 text-white",
    solido: "bg-gradient-to-br from-amber-500 to-amber-600",
  },
  7: {
    faixa: "bg-slate-500",
    texto: "text-slate-700",
    badge: "bg-slate-200 text-slate-700",
    header: "bg-slate-50",
    borda: "border-slate-200",
    pilula: "bg-slate-600 text-white",
    solido: "bg-gradient-to-br from-slate-500 to-slate-600",
  },
  8: {
    faixa: "bg-green-600",
    texto: "text-green-700",
    badge: "bg-green-200 text-green-700",
    header: "bg-green-50",
    borda: "border-green-300",
    pilula: "bg-green-700 text-white",
    solido: "bg-gradient-to-br from-green-600 to-green-700",
  },
  9: {
    faixa: "bg-stone-500",
    texto: "text-stone-700",
    badge: "bg-stone-200 text-stone-700",
    header: "bg-stone-50",
    borda: "border-stone-200",
    pilula: "bg-stone-600 text-white",
    solido: "bg-gradient-to-br from-stone-500 to-stone-600",
  },
  // "Em qualificação" da Inove Gôndolas (nível 15, ver ORDEM_QUALIFICACAO_GONDOLAS).
  15: {
    faixa: "bg-slate-500",
    texto: "text-slate-700",
    badge: "bg-slate-200 text-slate-700",
    header: "bg-slate-50",
    borda: "border-slate-200",
    pilula: "bg-slate-600 text-white",
    solido: "bg-gradient-to-br from-slate-500 to-slate-600",
  },
  // Dia 2 a Dia 5 (só Inove Gôndolas): mesma cor do nível 1 ("Dia 1").
  11: {
    faixa: "bg-slate-500",
    texto: "text-slate-700",
    badge: "bg-slate-200 text-slate-700",
    header: "bg-slate-50",
    borda: "border-slate-200",
    pilula: "bg-slate-600 text-white",
    solido: "bg-gradient-to-br from-slate-500 to-slate-600",
  },
  12: {
    faixa: "bg-slate-500",
    texto: "text-slate-700",
    badge: "bg-slate-200 text-slate-700",
    header: "bg-slate-50",
    borda: "border-slate-200",
    pilula: "bg-slate-600 text-white",
    solido: "bg-gradient-to-br from-slate-500 to-slate-600",
  },
  13: {
    faixa: "bg-slate-500",
    texto: "text-slate-700",
    badge: "bg-slate-200 text-slate-700",
    header: "bg-slate-50",
    borda: "border-slate-200",
    pilula: "bg-slate-600 text-white",
    solido: "bg-gradient-to-br from-slate-500 to-slate-600",
  },
  14: {
    faixa: "bg-slate-500",
    texto: "text-slate-700",
    badge: "bg-slate-200 text-slate-700",
    header: "bg-slate-50",
    borda: "border-slate-200",
    pilula: "bg-slate-600 text-white",
    solido: "bg-gradient-to-br from-slate-500 to-slate-600",
  },
  // "Documentação/Análise" (só imobiliário): azul, a cor de "andamento".
  10: {
    faixa: "bg-blue-500",
    texto: "text-blue-700",
    badge: "bg-blue-200 text-blue-700",
    header: "bg-blue-50",
    borda: "border-blue-200",
    pilula: "bg-blue-600 text-white",
    solido: "bg-gradient-to-br from-blue-500 to-blue-600",
  },
  // "Aprovado" (só imobiliário, Samuel 14/12/26): verde, a cor de "deu certo".
  16: {
    faixa: "bg-emerald-500",
    texto: "text-emerald-700",
    badge: "bg-emerald-200 text-emerald-700",
    header: "bg-emerald-50",
    borda: "border-emerald-200",
    pilula: "bg-emerald-600 text-white",
    solido: "bg-gradient-to-br from-emerald-500 to-emerald-600",
  },
  // Coluna sintética "Oportunidades futuras" (ver ORDEM_OPORTUNIDADE_FUTURA
  // mais abaixo) — não é um nível de verdade, por isso a chave não segue
  // a sequência normal de ordem.
  1006: {
    faixa: "bg-green-600",
    texto: "text-green-700",
    badge: "bg-green-200 text-green-700",
    header: "bg-green-50",
    borda: "border-green-300",
    pilula: "bg-green-700 text-white",
    solido: "bg-gradient-to-br from-green-600 to-green-700",
  },
};

// "Documentação/Análise" (só imobiliário, Samuel 29/10/26): fica logo depois
// de "Em qualificação" no funil, mas o número no banco é 10 — inserir no
// meio renumeraria todos os níveis seguintes (e o código inteiro usa esses
// números: 4 = visita marcada, 9 = Base...). Por isso a POSIÇÃO no funil é
// separada do número: 10 vale como "2,5" (entre 2 e 3) em toda comparação de
// "quem veio antes de quem" e na ordenação das listas.
export const ORDEM_DOCUMENTACAO = 10;

// "Aprovado" (só imobiliário, Samuel 14/12/26): vem logo depois de
// "Documentação/Análise" e antes de "Topou visita". Número 16 porque 11 a 15
// já são do funil da Inove Gôndolas; a posição no funil vale "2,6".
export const ORDEM_APROVADO = 16;

// Inove Gôndolas (Samuel, 06/11/26): "Sem conversa iniciada" (1) virou
// "Dia 1" e ganhou 4 colunas depois dela — Dia 2 a Dia 5. Mesmo motivo de
// cima: os números no banco são 11 a 14 (não dá pra renumerar o resto), mas a
// POSIÇÃO no funil é entre o 1 e o 2 (1,1 a 1,4).
export const ORDENS_DIAS_GONDOLAS = [11, 12];

// Samuel (06/11/26): na Inove, "Em qualificação" passou pra logo depois de
// "Novos Leads", antes do Dia 1. Como o nível 1 (Dia 1) vem antes do 2 em
// toda empresa, "Em qualificação" da Inove ganhou o número 15 e vale como
// "0,5" (entre 0 e 1) na posição do funil.
export const ORDEM_QUALIFICACAO_GONDOLAS = 15;

// Samuel (11/12/26): na Inove, "Em conversa" (13, antes "Contato feito") fica logo depois de
// "Leads para o Elton" (3) — o Elton ligou ou mandou mensagem. Vale como "3,5".
export const ORDEM_CONTATO_FEITO_GONDOLAS = 13;

// CRM do Samuel (15/12/26): "Sem conversa iniciada" (1) = Dia 1, e Dia 2 a
// Dia 5 são os níveis 17 a 20 (11 a 16 já têm dono). Valem como 1,1 a 1,4 no
// funil — entre "Sem conversa iniciada" e "Em qualificação".
export const ORDENS_DIAS_ABORDAGEM = [17, 18, 19, 20];

export function posicaoNoFunil(ordem: number) {
  if (ordem === ORDEM_DOCUMENTACAO) return 2.5;
  if (ordem === ORDEM_APROVADO) return 2.6;
  if (ordem === ORDEM_CONTATO_FEITO_GONDOLAS) return 3.5;
  // Samuel (26/11/26): na Inove, "Em qualificação" fica depois do Dia 3 (Dia 4 e 5 acabaram).
  if (ordem === ORDEM_QUALIFICACAO_GONDOLAS) return 1.5;
  const indiceDiaAbordagem = ORDENS_DIAS_ABORDAGEM.indexOf(ordem);
  if (indiceDiaAbordagem >= 0) return 1 + (indiceDiaAbordagem + 1) / 10;
  const indiceDia = ORDENS_DIAS_GONDOLAS.indexOf(ordem);
  return indiceDia >= 0 ? 1 + (indiceDia + 1) / 10 : ordem;
}

export function ordenarNiveisDoFunil<T extends { ordem: number }>(niveis: T[]): T[] {
  return [...niveis].sort((a, b) => posicaoNoFunil(a.ordem) - posicaoNoFunil(b.ordem));
}

export function corDoNivel(ordem: number) {
  return CORES_NIVEL[ordem] ?? CORES_NIVEL[1];
}

// O funil virou dois quadros. Pré-vendas: antes da reunião marcada, + quem
// levou No-show ou precisou reagendar (voltam pra ser remarcados). Assim
// que o lead vira "Reunião marcada" ele sai do Pré-vendas e só aparece em
// Vendas dali em diante — por isso "Reunião marcada" NÃO entra aqui: essa
// lista é o que filtra quais leads aparecem no quadro.
export const NIVEIS_PRE_VENDAS = [0, 1, 2, ORDEM_DOCUMENTACAO, ORDEM_APROVADO, 3, 5, 6];
export const NIVEIS_VENDAS = [4, 7, 8];

// Diferente de NIVEIS_PRE_VENDAS: essa é a lista de COLUNAS mostradas no
// quadro de Pré-vendas. "Reunião marcada" (ordem 4) NÃO entra mais aqui —
// ela ficava sempre vazia (o lead sai do Pré-vendas assim que entra nela) e
// Samuel achou sem sentido manter uma coluna que nunca tem lead nenhum. O
// jeito de marcar a reunião agora é o botão "Marcar {call}" no rodapé do
// card (ver permitirMarcarReuniaoRapido em kanban-board.tsx), não mais
// arrastar pra uma coluna.
export const COLUNAS_PRE_VENDAS = [0, 1, 2, 3, 5, 6];

// Inove Gôndolas: Novos Leads, Em qualificação (nível 15) e Dia 1 (nível 1) a
// Dia 5 (níveis 11 a 14).
// Samuel (26/11/26): Novos Leads, Dia 1, Dia 2, Dia 3 e, por último, Em qualificação.
const COLUNAS_PRE_VENDAS_GONDOLAS = [0, 1, ...ORDENS_DIAS_GONDOLAS, ORDEM_QUALIFICACAO_GONDOLAS];

// Imobiliário ganhou "Documentação/Análise" logo depois de "Em qualificação" e
// "Aprovado" logo depois dela.
const COLUNAS_PRE_VENDAS_IMOBILIARIO = [0, 1, 2, ORDEM_DOCUMENTACAO, ORDEM_APROVADO, 3];

// Imobiliário (Samuel, 14/12/26): "No-show" (5) e "Precisa reagendar" (6) saem
// do Pré-vendas e vão pro Vendas — quem está lá já teve visita marcada, e
// Vendas é "da visita marcada pra frente". Pra reagendar, o card ganha o
// botão "Reagendar visita" (ver permitirReagendarRapido em kanban-board.tsx).
const COLUNAS_VENDAS_IMOBILIARIO = [4, 5, 6, 7, 8];

// CRM do Samuel (28/12/26): "Follow após reunião" (7) logo depois de "Reuniões marcadas" (4),
// antes de No-show e Precisa reagendar. Só muda a ordem das colunas; o número de cada nível é o mesmo.
const COLUNAS_VENDAS_NO_SHOW_EM_VENDAS = [4, 7, 5, 6, 8];

// Funil de consórcio não tem reunião: sem as colunas de No-show e "Precisa
// reagendar" no Pré-vendas, e sem "Oportunidades" (ordem 8) no Vendas — o
// lead em "Repescagem futura" continua existindo (é a coluna sintética).
// Mentoria/serviço: aplica as variações por empresa (Dia 1 a Dia 5 e
// No-show/Reagendar em Vendas) em cima da lista padrão.
function ajustarPreVendasPorEmpresa(lista: number[], publicoOrg: string) {
  let resultado = lista;
  if (funilDiasAbordagem(publicoOrg)) {
    const sem = resultado.filter((o) => !ORDENS_DIAS_ABORDAGEM.includes(o));
    const posicaoDoUm = sem.indexOf(1);
    resultado = [...sem.slice(0, posicaoDoUm + 1), ...ORDENS_DIAS_ABORDAGEM, ...sem.slice(posicaoDoUm + 1)];
  }
  if (noShowEmVendas(publicoOrg)) resultado = resultado.filter((o) => o !== 5 && o !== 6);
  return resultado;
}

export function colunasPreVendasDaOrg(publicoOrg: string) {
  // Inove Gôndolas: Pré-vendas termina em "Em qualificação"; o nível 3
  // ("Leads para o Elton") já é a primeira coluna de Vendas.
  if (funilGondolas(publicoOrg)) return COLUNAS_PRE_VENDAS_GONDOLAS;
  if (funilConsorcio(publicoOrg)) return [0, 1, 2, 3];
  return ehImobiliario(publicoOrg)
    ? COLUNAS_PRE_VENDAS_IMOBILIARIO
    : ajustarPreVendasPorEmpresa(COLUNAS_PRE_VENDAS, publicoOrg);
}

// Níveis do Vendas que viram coluna própria (a ordem 8 só vira coluna fora
// do funil de consórcio; "Repescagem futura" é montada à parte).
export function colunasVendasDaOrg(publicoOrg: string) {
  if (ehImobiliario(publicoOrg)) return COLUNAS_VENDAS_IMOBILIARIO;
  // Inove Gôndolas (Samuel, 06/11/26): "Proposta enviada" (7) vem antes de
  // "Em negociação" (4).
  // Samuel (11/12/26): a coluna 13 ("Em conversa", antes "Contato feito") fica ao lado de "Leads para o Elton" (3).
  if (funilGondolas(publicoOrg)) return [3, ORDEM_CONTATO_FEITO_GONDOLAS, 7, 4];
  if (funilConsorcio(publicoOrg)) return [4, 7];
  // CRM do Samuel (15/12/26): No-show e Precisa reagendar também ficam no Vendas.
  return noShowEmVendas(publicoOrg) ? COLUNAS_VENDAS_NO_SHOW_EM_VENDAS : NIVEIS_VENDAS;
}

// Quais níveis cada quadro BUSCA no banco (as consultas de Pré-vendas e de
// Vendas). Na Inove Gôndolas o nível 3 é de Vendas, não de Pré-vendas.
export function niveisPreVendasDaOrg(publicoOrg: string) {
  if (ehImobiliario(publicoOrg)) return COLUNAS_PRE_VENDAS_IMOBILIARIO;
  if (funilGondolas(publicoOrg)) return COLUNAS_PRE_VENDAS_GONDOLAS;
  return ajustarPreVendasPorEmpresa(NIVEIS_PRE_VENDAS, publicoOrg);
}

export function niveisVendasDaOrg(publicoOrg: string) {
  if (ehImobiliario(publicoOrg)) return COLUNAS_VENDAS_IMOBILIARIO;
  if (funilGondolas(publicoOrg)) return [3, ORDEM_CONTATO_FEITO_GONDOLAS, 4, 7];
  return noShowEmVendas(publicoOrg) ? COLUNAS_VENDAS_IMOBILIARIO : NIVEIS_VENDAS;
}

// Níveis pra onde dá pra reativar um lead da Base. Na Inove Gôndolas o 3 é
// "Leads para o Elton" — reativar um lead da Base direto pra lá não faz
// sentido (ele volta pra Pré-vendas e o SDR envia de novo).
export function niveisReativacaoDaOrg(publicoOrg: string) {
  return funilGondolas(publicoOrg)
    ? COLUNAS_PRE_VENDAS_GONDOLAS
    : NIVEIS_REATIVACAO;
}

// Níveis pra onde dá pra reativar um lead direto do card na Base, sem
// passar por mais nada — os que não exigem reunião nenhuma registrada
// ainda. "Reunião marcada" pra frente fica de fora de propósito: precisa
// de data/closer, e isso o botão rápido do card não tem como perguntar.
export const NIVEIS_REATIVACAO = [0, 1, 2, 3];

// Quem está em "Em qualificação" ou num dos Dias da Inove pode ir livremente
// pra qualquer um dos outros (o lead que responde no Dia 3 volta pra
// "Em qualificação"; quem esfria vai pro dia seguinte). Só "Novos Leads" não
// aceita volta.
const ABORDAGEM_GONDOLAS = [1, ...ORDENS_DIAS_GONDOLAS, ORDEM_QUALIFICACAO_GONDOLAS];

// A progressão Novos Leads → ... → Leads pro Elton é de mão única: não dá pra
// ir pra um nível de antes. Única fonte dessa regra (menu, arrastar e servidor).
export function bloqueiaVoltarNoFunil(destino: number, atual: number, publicoOrg: string) {
  if (funilGondolas(publicoOrg) && ABORDAGEM_GONDOLAS.includes(destino) && ABORDAGEM_GONDOLAS.includes(atual)) {
    return false;
  }
  return posicaoNoFunil(destino) <= 3 && posicaoNoFunil(destino) < posicaoNoFunil(atual);
}

// Motivos de ir pra Base — única fonte de verdade, usada tanto no menu
// Nível dentro do card (editar-lead-form) quanto no miniformulário do
// "Mover para..." no celular (kanban-board), pra nunca ficarem diferentes.
export const MOTIVOS_BASE = [
  { valor: "nao_iniciou_conversa", nome: "Não consegui iniciar conversa" },
  { valor: "qualificou_sumiu", nome: "Iniciei conversa, qualifiquei e sumiu" },
  { valor: "iniciou_sem_interesse", nome: "Iniciei conversa e não teve interesse" },
  { valor: "nao_reagendados", nome: "Não reagendados" },
  { valor: "proposta_nao_comprou", nome: "Fiz proposta e não comprou" },
  { valor: "desqualificado", nome: "Desqualificado (sem perfil pro momento)" },
  { valor: "farming", nome: "Farming" },
  // Só no funil de consórcio (Banker) — ver motivosBaseDaOrg.
  { valor: "sem_condicao_pagar", nome: "Sem condição de pagar agora" },
  { valor: "comprou_concorrente", nome: "Comprou em outro lugar ou com outra administradora" },
] as const;

export const NOME_SEM_INTERESSE_CONSORCIO = "Iniciei conversa e não teve interesse/sumiu";

const MOTIVOS_BASE_SO_CONSORCIO: string[] = ["sem_condicao_pagar", "comprou_concorrente"];

// Motivos de Base que a empresa usa — a Banker - Consorcio, por exemplo,
// não usa "Farming" (ver lib/terminologia.ts, semFarming).
export function motivosBaseDaOrg(publicoOrg: string) {
  return MOTIVOS_BASE.filter((m) => {
    if (semFarming(publicoOrg) && m.valor === "farming") return false;
    // Funil de consórcio não tem reunião: "Não reagendados" não existe (Samuel, 27/10/26).
    if (funilConsorcio(publicoOrg) && m.valor === "nao_reagendados") return false;
    // Consórcio junta "qualifiquei e sumiu" com "não teve interesse" (Samuel, 27/10/26).
    if (funilConsorcio(publicoOrg) && m.valor === "qualificou_sumiu") return false;
    // Os dois motivos novos só existem pra Banker (consórcio).
    if (!funilConsorcio(publicoOrg) && MOTIVOS_BASE_SO_CONSORCIO.includes(m.valor)) return false;
    return true;
  }).map((m) =>
    // Na Banker essa coluna também recebe quem sumiu (Samuel, 27/10/26).
    funilConsorcio(publicoOrg) && m.valor === "iniciou_sem_interesse"
      ? { valor: m.valor, nome: NOME_SEM_INTERESSE_CONSORCIO }
      : m
  );
}

// Coluna sintética (não existe na tabela `niveis`): divisão visual dentro
// do nível 8 (Oportunidades), pro lead que já fez a reunião (ICP
// qualificado) mas avisou que só fecha depois. Usada só no quadro Vendas —
// nunca é gravada como nivel_ordem no banco, só serve pra identificar a
// coluna no Kanban e no drag-and-drop.
export const ORDEM_OPORTUNIDADE_FUTURA = 1006;

export type NivelResumo = {
  ordem: number;
  nome: string;
  numerado: boolean;
  destacado: boolean;
};

export const NIVEL_OPORTUNIDADE_FUTURA: NivelResumo = {
  ordem: ORDEM_OPORTUNIDADE_FUTURA,
  nome: "Repescagem futura de ICP",
  numerado: false,
  destacado: true,
};

export function numerarNiveis(niveis: NivelResumo[]) {
  const numeros = new Map<number, number>();
  let contador = 0;
  for (const nivel of niveis) {
    if (nivel.numerado) {
      contador += 1;
      numeros.set(nivel.ordem, contador);
    }
  }
  // Imobiliário (Samuel, 14/12/26): "Documentação/Análise" e "Aprovados" são
  // etapas dentro da qualificação (avanço do N2), então aparecem como N2.1 e
  // N2.2 — sem mexer na numeração das outras etapas (o contador acima não
  // anda por causa delas).
  // CRM do Samuel (15/12/26): Dia 1 a Dia 5 são todos "N1" (mesma etapa, um
  // dia diferente de abordagem) — então os Dias 2 a 5 usam o mesmo número do Dia 1.
  const numeroSemConversa = numeros.get(1);
  if (numeroSemConversa !== undefined) {
    for (const ordemDia of ORDENS_DIAS_ABORDAGEM) {
      if (niveis.some((n) => n.ordem === ordemDia)) numeros.set(ordemDia, numeroSemConversa);
    }
  }
  const ehFunilImobiliario = niveis.some((n) => n.ordem === ORDEM_DOCUMENTACAO);
  // Também no imobiliário: "Precisa reagendar" (6) é um desdobramento do
  // No-show (5), então vira N4.1 (o número do No-show + 0,1).
  const numeroNoShow = numeros.get(5);
  if (ehFunilImobiliario && numeroNoShow !== undefined && niveis.some((n) => n.ordem === 6)) {
    numeros.set(6, Number((numeroNoShow + 0.1).toFixed(1)));
  }
  const numeroQualificacao = numeros.get(2);
  if (numeroQualificacao !== undefined) {
    if (niveis.some((n) => n.ordem === ORDEM_DOCUMENTACAO)) {
      numeros.set(ORDEM_DOCUMENTACAO, Number((numeroQualificacao + 0.1).toFixed(1)));
    }
    if (niveis.some((n) => n.ordem === ORDEM_APROVADO)) {
      numeros.set(ORDEM_APROVADO, Number((numeroQualificacao + 0.2).toFixed(1)));
    }
  }
  return numeros;
}

export function rotuloNivel(nivel: { nome: string }, numeroVisivel: number | undefined) {
  return numeroVisivel ? `Nível ${numeroVisivel}. ${nivel.nome}` : nivel.nome;
}

export function rotuloNivelCurto(nivel: NivelResumo, numeroVisivel: number | undefined) {
  return numeroVisivel ? `Nível ${numeroVisivel}` : nivel.nome;
}

// Única fonte de verdade pra "esse nível deve aparecer na lista pra
// escolher" — usada tanto no menu Nível dentro do card (editar-lead-form)
// quanto no "Mover para..." do celular (kanban-board), pra nunca mais os
// dois ficarem diferentes um do outro (foi exatamente isso que deu
// confusão: o celular tinha uma trava a mais que o desktop não tem).
// Não cobre a opção sintética "Repescagem futura de ICP" — essa sempre
// aparece à parte, sem exigir reunião nenhuma (ver ORDEM_OPORTUNIDADE_FUTURA).
export function nivelDeveApareceNoMenu(
  nivelAtual: number,
  jaTeveReuniao: boolean,
  ordemDestino: number,
  publicoOrg = "mentoria"
): boolean {
  if (ordemDestino === nivelAtual) return true;

  // Funil de consórcio: sem reunião, sem No-show/reagendar/Oportunidades.
  // Pré-vendas segue mão única; "Proposta iniciada" (4) e "Aguardando
  // assinatura" (7) podem ser escolhidas de qualquer lugar.
  // Inove Gôndolas segue a mesma ideia (sem reunião). "Leads para o Elton" (3)
  // e "Em negociação" (4) também são níveis comuns, sem data nem closer.
  if (semReuniaoNoFunil(publicoOrg)) {
    if (ordemDestino === 5 || ordemDestino === 6 || ordemDestino === 8) return false;
    if (bloqueiaVoltarNoFunil(ordemDestino, nivelAtual, publicoOrg)) return false;
    return true;
  }

  // Novos Leads → Sem conversa → Em qualificação → Topou reunião é uma
  // progressão de mão única: se o lead já está em qualquer um desses
  // níveis, não existe voltar pra um de antes — não tem lógica nenhuma
  // (ex.: quem já "Topou reunião" claramente já teve conversa, não faz
  // sentido rebaixar pra "Sem conversa iniciada"). Vale independente de
  // já ter tido reunião ou não — Samuel foi enfático que isso é sempre,
  // não só depois da reunião.
  if (
    (ordemDestino <= 3 ||
      ordemDestino === ORDEM_DOCUMENTACAO ||
      ordemDestino === ORDEM_APROVADO ||
      ORDENS_DIAS_ABORDAGEM.includes(ordemDestino)) &&
    posicaoNoFunil(ordemDestino) < posicaoNoFunil(nivelAtual)
  ) {
    return false;
  }

  // No-show/Reagendamento só fazem sentido saindo de "Reunião marcada" —
  // ou de um pro outro diretamente (Samuel pediu essa transição livre:
  // marcou como No-show por engano, quer virar Precisa reagendar sem ter
  // que voltar pra Reunião marcada no meio do caminho).
  if (
    (ordemDestino === 5 || ordemDestino === 6) &&
    nivelAtual !== 4 &&
    nivelAtual !== 5 &&
    nivelAtual !== 6
  ) {
    return false;
  }

  // Follow após reunião e Oportunidades (a normal, não a futura) só
  // existem pra quem já teve reunião de verdade em algum momento.
  // Imobiliário (Samuel, 12/11/26): "Leads em negociação" (8) NÃO exige visita
  // — o lead pode ir direto da Pré-vendas (ou de Vendas) pra lá. "Follow após
  // visita" (7) continua exigindo.
  if (
    (ordemDestino === 7 || (ordemDestino === 8 && !ehImobiliario(publicoOrg))) &&
    !jaTeveReuniao
  ) {
    return false;
  }

  return true;
}

// Funil Farming (Samuel, 17/11/26): usa os níveis 0 a 3 do banco, mas com os
// nomes próprios do Farming — reativar lead antigo: convite pra aula, conversa,
// entrada no grupo. Reunião marcada tira o lead do Farming (vai pra Vendas).
export const COLUNAS_FARMING = [0, 1, 2, 3];
export const NOMES_ETAPAS_FARMING: Record<number, string> = {
  0: "Leads",
  1: "Sem conversa iniciada",
  2: "Conversando",
  3: "Adicionado no grupo",
};
export function comNomesDoFarming<T extends { ordem: number; nome: string }>(niveis: T[]): T[] {
  return niveis.map((n) => (NOMES_ETAPAS_FARMING[n.ordem] ? { ...n, nome: NOMES_ETAPAS_FARMING[n.ordem] } : n));
}
