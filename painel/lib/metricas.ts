import type { createClient } from "@/lib/supabase/server";
import { UM_DIA_MS, diaDaSemana } from "@/lib/datas";
import { buscarTodas, emPedacos } from "@/lib/supabase/paginar";

export { inicioDaSemana, inicioDoMes } from "@/lib/datas";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

// RECEITA = dinheiro que CAIU no período (venda_recebimentos.recebido_em),
// não a receita das vendas FECHADAS no período (Samuel, 23/10/26: cliente
// fechou em agosto, pagou em outubro → a receita é de outubro). Faturamento
// e contagem de vendas continuam pela data da venda.
type Recebimento = { lead_id: string; valor: number };

// semVendasExtras: deixa de fora os pagamentos das NOVAS vendas de cliente
// (lead_vendas_extras). Use true em tudo que é bônus/atribuição a uma pessoa —
// a nova venda do cliente não conta no bônus do SDR (Samuel, 24/11/26).
async function recebimentosDaOrg(
  supabase: SupabaseServerClient,
  orgId: string,
  inicioISO: string,
  fimISO: string,
  semVendasExtras = false
): Promise<Recebimento[]> {
  const { data } = await buscarTodas<{ lead_id: string; valor: number | string }>((de, ate) => {
    let consulta = supabase
      .from("venda_recebimentos")
      .select("lead_id, valor, leads!inner(status, arquivado_em)")
      .eq("org_id", orgId)
      .is("excluido_em", null);
    if (semVendasExtras) consulta = consulta.is("venda_extra_id", null);
    return consulta
      .eq("leads.status", "vendido")
      .is("leads.arquivado_em", null)
      .gte("recebido_em", inicioISO)
      .lt("recebido_em", fimISO)
      .order("recebido_em")
      .order("id")
      .range(de, ate) as unknown as PromiseLike<{
      data: { lead_id: string; valor: number | string }[] | null;
      error: unknown;
    }>;
  });
  return data.map((r) => ({ lead_id: r.lead_id, valor: Number(r.valor) }));
}

// Novas vendas de cliente (lead_vendas_extras) feitas no período. Entram no
// faturamento e na contagem de vendas da EMPRESA; ficam fora de tudo que é
// atribuído a uma pessoa (bônus, SDR, Closer).
type VendaExtraDoPeriodo = { produto: string; valor_venda: number; origem: string | null; vendido_em: string };

async function vendasExtrasDaOrg(
  supabase: SupabaseServerClient,
  orgId: string,
  inicioISO: string,
  fimISO: string
): Promise<VendaExtraDoPeriodo[]> {
  type Linha = {
    produto: string;
    valor_venda: number | string;
    vendido_em: string;
    leads: { origem: string | null } | { origem: string | null }[];
  };
  const { data } = await buscarTodas<Linha>((de, ate) =>
    supabase
      .from("lead_vendas_extras")
      .select("produto, valor_venda, vendido_em, leads!inner(origem, status, arquivado_em)")
      .eq("org_id", orgId)
      .is("excluido_em", null)
      .eq("leads.status", "vendido")
      .is("leads.arquivado_em", null)
      .gte("vendido_em", inicioISO)
      .lt("vendido_em", fimISO)
      .order("vendido_em")
      .order("id")
      .range(de, ate) as unknown as PromiseLike<{ data: Linha[] | null; error: unknown }>
  );
  return data.map((v) => {
    const lead = Array.isArray(v.leads) ? v.leads[0] : v.leads;
    return { produto: v.produto, valor_venda: Number(v.valor_venda), origem: lead?.origem ?? null, vendido_em: v.vendido_em };
  });
}

function somarVendasExtras(lista: VendaExtraDoPeriodo[]): number {
  return lista.reduce((soma, v) => soma + v.valor_venda, 0);
}

function somarRecebimentos(lista: Recebimento[]): number {
  return lista.reduce((soma, r) => soma + r.valor, 0);
}

// Receita recebida no período das vendas que a pessoa fechou: SDR (quem
// marcou a reunião que virou venda) ou Closer. A atribuição não depende da
// data da venda, só a soma depende da data do pagamento.
async function receitaRecebidaDe(
  supabase: SupabaseServerClient,
  coluna: "usuario_id" | "closer_id",
  usuarioId: string,
  inicioISO: string,
  fimISO: string
): Promise<number> {
  const { data: reunioes } = await supabase
    .from("reunioes")
    .select("lead_id, leads!inner(status, arquivado_em)")
    .eq(coluna, usuarioId)
    .eq("resultado", "vendeu")
    .eq("leads.status", "vendido")
    .is("leads.arquivado_em", null);
  const ids = [...new Set((reunioes ?? []).map((r) => r.lead_id as string))];
  // Os pedaços de 100 ids saem todos ao mesmo tempo (antes esperava um
  // terminar pra começar o outro) — mesma soma, menos espera.
  const totais = await Promise.all(
    emPedacos(ids, 100).map(async (pedaco) => {
      const { data } = await supabase
        .from("venda_recebimentos")
        .select("valor")
        .in("lead_id", pedaco)
        .is("excluido_em", null)
        .is("venda_extra_id", null)
        .gte("recebido_em", inicioISO)
        .lt("recebido_em", fimISO);
      return (data ?? []).reduce((soma, r) => soma + Number(r.valor), 0);
    })
  );
  return totais.reduce((soma, valor) => soma + valor, 0);
}

const FUSO_BRASIL_MS = 3 * 60 * 60 * 1000; // UTC-3, sem horário de verão

export type Metricas = {
  leadsTrabalhados: number;
  // Igual a leadsTrabalhados, mas sem o carry-forward de lead de período
  // anterior que só teve reunião agora — é o que "Leads novos" (cartão e
  // tabela) precisa mostrar. Vem de graça da mesma consulta, pra não
  // repetir a chamada inteira de novo só com uma opção diferente (isso
  // dobrava as consultas da página de Métricas à toa).
  leadsTrabalhadosDeclarados: number;
  ligacoes: number;
  // Das ligações feitas, quantas foram atendidas (relatório da Banker).
  ligacoesAtendidas: number;
  // Só preenchido no funil de consórcio (Banker) — ver contarPropostasIniciadasPorUsuario.
  propostasIniciadas?: number;
  // Só preenchido na Inove Gôndolas — leads que o SDR enviou pro closer
  // (entraram no nível 3) no período. Ver contarEnviadosAoCloserPorUsuario.
  enviadosAoCloser?: number;
  reunioesMarcadas: number;
  // Das reuniões marcadas no período, quantas são de lead que TAMBÉM
  // entrou nesse mesmo período (não é lead antigo com reunião nova) —
  // usada pra taxa de agendamento "só leads novos" não misturar reunião
  // de lead velho em cima do denominador de lead novo.
  reunioesMarcadasLeadNovo: number;
  reunioesReagendadas: number;
  reunioesRealizadas: number;
  reunioesComPitch: number;
  reunioesDevidas: number;
  propostas: number;
  noShow: number;
  vendas: number;
  receita: number;
  faturamento: number;
  ticketMedio: number | null;
  taxaAgendamento: number | null;
  taxaComparecimento: number | null;
  taxaVenda: number | null;
  diasUteis: number;
};

// Fim da semana é só pra mostrar a data (ex.: "16/08 a 22/08") — a query em
// si sempre usa "amanhã" como limite superior, não isso aqui.
export function fimDaSemana(inicioSemana: Date) {
  return new Date(inicioSemana.getTime() + 6 * UM_DIA_MS);
}

// Quantos dias úteis (fuso Brasil) existem entre duas datas — usado pra
// saber quanto já "andou" do piso de leads/reuniões no período.
//
// O dia em que o período termina conta se o período chegou a entrar nele: "fim"
// é o instante em que acaba (meia-noite do dia seguinte, ou "agora" quando o
// período ainda está rolando). Antes, o dia de HOJE nunca contava — em "Hoje" os
// pisos de leads e reuniões davam 0, e em "Semana atual"/"Mês atual" faltava
// sempre um dia (Samuel, 25/11/26: filtros de hoje/semana/mês errados).
export function diasUteisEntre(inicio: Date, fim: Date) {
  const inicioLocal = new Date(inicio.getTime() - FUSO_BRASIL_MS);
  // -1 ms: meia-noite exata do dia seguinte ainda é o dia anterior.
  const fimLocal = new Date(fim.getTime() - 1 - FUSO_BRASIL_MS);
  const diaInicio = Date.UTC(inicioLocal.getUTCFullYear(), inicioLocal.getUTCMonth(), inicioLocal.getUTCDate());
  const diaFim = Date.UTC(fimLocal.getUTCFullYear(), fimLocal.getUTCMonth(), fimLocal.getUTCDate());

  let contador = 0;
  for (let cursor = diaInicio; cursor <= diaFim; cursor += UM_DIA_MS) {
    const diaSemana = new Date(cursor).getUTCDay();
    if (diaSemana !== 0 && diaSemana !== 6) contador += 1;
  }
  return contador;
}

export async function calcularMetricas(
  supabase: SupabaseServerClient,
  usuarioId: string,
  inicio: Date,
  fim: Date,
  // Relatório do DIA (Samuel pediu): "leads trabalhados" conta só quem
  // entrou de verdade no período, sem puxar lead antigo que só teve
  // reunião marcada/acontecendo hoje — isso já é contado no dia em que a
  // reunião foi marcada. Semana/mês continuam com o carry-forward normal
  // (lead que entrou num período mas teve a call depois também conta lá).
  opcoes: { apenasDeclaradosNoPeriodo?: boolean } = {}
): Promise<Metricas> {
  const apenasDeclarados = opcoes.apenasDeclaradosNoPeriodo ?? false;
  const inicioISO = inicio.toISOString();
  const fimISO = fim.toISOString();
  // Taxa de comparecimento só pode julgar reunião cuja data já passou —
  // reunião marcada pra daqui a 3 dias ainda não teve chance de acontecer,
  // contar ela como "não compareceu ainda" derrubava a taxa artificialmente.
  const limiteDevidasISO = (fim < new Date() ? fim : new Date()).toISOString();

  const [
    { data: leadsDeclarados },
    { count: ligacoes },
    { count: ligacoesAtendidas },
    { data: reunioesDoPeriodo },
    { count: reunioesMarcadasNovas },
    { count: reunioesMarcadasLeadNovo },
    { count: reunioesReagendadas },
    { count: reunioesRealizadas },
    { count: reunioesDevidas },
    { count: reunioesComPitch },
    { count: propostas },
    { count: noShow },
    { data: vendasData },
    receitaRecebida,
  ] = await Promise.all([
    // Quem TRABALHA o lead é o responsável atual, não quem digitou ele no
    // sistema (usuario_id é só quem criou o registro — às vezes é um admin
    // cadastrando em nome de um SDR). Todo o resto abaixo segue a mesma
    // lógica: métrica de SDR é sobre quem tem o lead hoje.
    // Lead que já foi pra Farming não conta como "lead novo" — ele só está
    // ali esperando o dia de falar de novo, não é trabalho novo (Samuel
    // pediu essa exceção explicitamente, só pra coluna Farming da Base).
    // Em pedaços de 1000 — o Supabase corta em 1000 linhas calado, e uma
    // importação grande (ex.: 3.400 leads num dia) fazia "leads novos" parar em 1000.
    buscarTodas<{ id: string }>((de, ate) =>
      supabase
        .from("leads")
        .select("id")
        .eq("responsavel_id", usuarioId)
        .is("arquivado_em", null)
        .or("nivel_ordem.neq.9,motivo_base.neq.farming")
        .is("funil", null)
        .gte("declarado_em", inicioISO)
        .lt("declarado_em", fimISO)
        .order("id")
        .range(de, ate)
    ),
    // Ligação é diferente: conta pra quem realmente discou, não pra quem é
    // o responsável do lead — por isso continua em usuario_id. Junta com
    // "leads" e exige arquivado_em nulo — sem isso, ligação de um lead já
    // excluído (ex.: lead de teste) continuava contando pra sempre.
    supabase
      .from("interacoes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("usuario_id", usuarioId)
      .eq("tipo", "ligacao")
      .is("excluido_em", null)
      .is("leads.arquivado_em", null)
      .gte("ocorreu_em", inicioISO)
      .lt("ocorreu_em", fimISO),
    supabase
      .from("interacoes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("usuario_id", usuarioId)
      .eq("tipo", "ligacao")
      .eq("atendida", true)
      .is("excluido_em", null)
      .is("leads.arquivado_em", null)
      .gte("ocorreu_em", inicioISO)
      .lt("ocorreu_em", fimISO),
    // Toda reunião "ativa" no período — marcada dentro dele OU com a call
    // dentro dele (mesmo que tenha sido marcada num período anterior, ex.:
    // marcada em julho, call em agosto). Usada só pra "lead trabalhado" do
    // período (mais embaixo) — NÃO é mais usada pra contar "reuniões
    // marcadas" (ver query logo abaixo).
    supabase
      .from("reunioes")
      .select("id, lead_id, leads!inner(arquivado_em, responsavel_id)")
      .eq("leads.responsavel_id", usuarioId)
      .is("leads.arquivado_em", null)
      .or(
        `and(marcada_em.gte.${inicioISO},marcada_em.lt.${fimISO}),and(agendada_para.gte.${inicioISO},agendada_para.lt.${fimISO})`
      ),
    // "Reuniões marcadas" de verdade: só agendamento NOVO feito dentro do
    // período (marcada_em), não importa quando a call vai acontecer — e sem
    // contar reagendamento (reagendada=true), que não é call nova, é a
    // mesma call mudando de data.
    //
    // Filtra por quem MARCOU a reunião (reunioes.usuario_id), não por quem
    // é responsável pelo lead hoje — sem isso, uma reunião que o SDR marcou
    // e realizou sumia da conta dele assim que o lead passava pro Closer
    // (transferir_lead_para_closer troca o responsável na hora que a
    // reunião vira "realizada"), fazendo parecer que ele marcou tudo e não
    // realizou nada.
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("usuario_id", usuarioId)
      .eq("reagendada", false)
      .is("leads.arquivado_em", null)
      .gte("marcada_em", inicioISO)
      .lt("marcada_em", fimISO),
    // Mesma coisa, mas só as reuniões cujo LEAD também entrou nesse
    // período — mesmo motivo da versão de org (ver calcularMetricasOrg).
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em, declarado_em)", { count: "exact", head: true })
      .eq("usuario_id", usuarioId)
      .eq("reagendada", false)
      .is("leads.arquivado_em", null)
      .gte("marcada_em", inicioISO)
      .lt("marcada_em", fimISO)
      .gte("leads.declarado_em", inicioISO)
      .lt("leads.declarado_em", fimISO),
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("usuario_id", usuarioId)
      .eq("reagendada", true)
      .is("leads.arquivado_em", null)
      .gte("marcada_em", inicioISO)
      .lt("marcada_em", fimISO),
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("usuario_id", usuarioId)
      .eq("status", "realizada")
      .is("leads.arquivado_em", null)
      .gte("agendada_para", inicioISO)
      .lt("agendada_para", fimISO),
    // Reuniões cuja data já passou (não importa o status) — é essa a
    // população certa pra dividir a taxa de comparecimento, não "reuniões
    // marcadas" (que inclui reunião marcada pra daqui a alguns dias).
    // "cancelada" fica fora: é o lead que avisou antes que precisava
    // remarcar, não conta nem a favor nem contra o comparecimento.
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("usuario_id", usuarioId)
      .is("leads.arquivado_em", null)
      .neq("status", "cancelada")
      .gte("agendada_para", inicioISO)
      .lt("agendada_para", limiteDevidasISO),
    // Taxa de venda só pode contar reunião que realmente teve pitch — o que
    // prova isso é ter proposta registrada OU ter virado venda (venda
    // direta, sem passar por "Registrar proposta", também prova que teve
    // pitch). Reunião realizada sem nenhum dos dois não é uma chance de
    // venda de verdade, não entra nem no numerador nem no denominador.
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em, proposta_valor, status)", { count: "exact", head: true })
      .eq("usuario_id", usuarioId)
      .eq("status", "realizada")
      .is("leads.arquivado_em", null)
      .or("proposta_valor.not.is.null,status.eq.vendido", { foreignTable: "leads" })
      .gte("agendada_para", inicioISO)
      .lt("agendada_para", fimISO),
    // Propostas de verdade enviadas no período — só conta quem está AGORA
    // em Follow após reunião (7) ou Oportunidades pro fim do mês (8, sem
    // ser a Repescagem futura de ICP). Lead que foi pra Repescagem futura
    // não entra nessa conta (Samuel pediu essa exceção explicitamente).
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("responsavel_id", usuarioId)
      .is("arquivado_em", null)
      .in("nivel_ordem", [7, 8])
      .eq("oportunidade_futura", false)
      .not("proposta_enviada_em", "is", null)
      .gte("proposta_enviada_em", inicioISO)
      .lt("proposta_enviada_em", fimISO),
    // Mesmo limite de data de "reunioesDevidas" acima (capado em hoje) —
    // sem isso essa conta e a de "reunioesDevidas" usavam janelas
    // diferentes, e o % de no-show batia diferente em telas diferentes
    // (Samuel pegou isso ao vivo: 32% na Visão geral, 27% no Bônus SDR,
    // pra mesma pessoa no mesmo período).
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("usuario_id", usuarioId)
      .eq("status", "nao_compareceu")
      .is("leads.arquivado_em", null)
      .gte("agendada_para", inicioISO)
      .lt("agendada_para", limiteDevidasISO),
    // Venda entra pro SDR que MARCOU a reunião (reunioes.usuario_id), não
    // pra quem é o responsável atual do lead — esse depois da venda vira o
    // Closer (transferir_lead_para_closer), e o Closer não faz reunião
    // nenhuma pro papel de SDR. resultado='vendeu' é gravado só na reunião
    // exata que virou venda (marcarVendido), então identifica sem ambiguidade
    // mesmo que o lead tenha tido reunião reagendada com outro SDR antes.
    supabase
      .from("reunioes")
      .select("leads!inner(receita_venda, valor_venda, proposta_valor, status, vendido_em, arquivado_em)")
      .eq("usuario_id", usuarioId)
      .eq("resultado", "vendeu")
      .eq("leads.status", "vendido")
      .is("leads.arquivado_em", null)
      .gte("leads.vendido_em", inicioISO)
      .lt("leads.vendido_em", fimISO),
    receitaRecebidaDe(supabase, "usuario_id", usuarioId, inicioISO, fimISO),
  ]);

  // Receita/faturamento contam TODA venda, não pode sumir do relatório por
  // falta de burocracia. Taxa de venda é diferente — mede quantas reuniões
  // com pitch de verdade viraram venda (ver reunioesComPitch abaixo).
  const vendasDoSdr = (vendasData ?? []).map(
    (r) => r.leads as unknown as { receita_venda: number | null; valor_venda: number | null }
  );
  const vendas = vendasDoSdr.length;
  const receita = receitaRecebida;
  const faturamento = vendasDoSdr.reduce(
    (soma, l) => soma + Number(l.valor_venda ?? 0),
    0
  );

  const idsTrabalhados = new Set<string>([
    ...(leadsDeclarados ?? []).map((l) => l.id),
    ...(apenasDeclarados ? [] : (reunioesDoPeriodo ?? []).map((r) => r.lead_id)),
  ]);

  const leads = idsTrabalhados.size;
  const marcadas = reunioesMarcadasNovas ?? 0;
  const realizadas = reunioesRealizadas ?? 0;
  const devidas = reunioesDevidas ?? 0;
  const comPitch = reunioesComPitch ?? 0;

  return {
    leadsTrabalhados: leads,
    leadsTrabalhadosDeclarados: (leadsDeclarados ?? []).length,
    ligacoes: ligacoes ?? 0,
    ligacoesAtendidas: ligacoesAtendidas ?? 0,
    reunioesMarcadas: marcadas,
    reunioesMarcadasLeadNovo: reunioesMarcadasLeadNovo ?? 0,
    reunioesReagendadas: reunioesReagendadas ?? 0,
    reunioesRealizadas: realizadas,
    reunioesComPitch: comPitch,
    reunioesDevidas: devidas,
    propostas: propostas ?? 0,
    noShow: noShow ?? 0,
    vendas,
    receita,
    faturamento,
    ticketMedio: vendas > 0 ? faturamento / vendas : null,
    taxaAgendamento: leads > 0 ? marcadas / leads : null,
    taxaComparecimento: devidas > 0 ? realizadas / devidas : null,
    taxaVenda: comPitch > 0 ? vendas / comPitch : null,
    diasUteis: diasUteisEntre(inicio, fim < new Date() ? fim : new Date()),
  };
}

// Mesmo cálculo do calcularMetricas, mas da organização inteira, não de uma
// pessoa só. É o que aparece pro admin em "Esta semana"/"Este mês" — antes
// mostrava só a produção pessoal do admin (quase sempre zero, já que quem
// vende de verdade é o time), parecendo que não tinha faturamento nenhum.
export async function calcularMetricasOrg(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date,
  opcoes: { apenasDeclaradosNoPeriodo?: boolean } = {}
): Promise<Metricas> {
  const apenasDeclarados = opcoes.apenasDeclaradosNoPeriodo ?? false;
  const inicioISO = inicio.toISOString();
  const fimISO = fim.toISOString();
  const limiteDevidasISO = (fim < new Date() ? fim : new Date()).toISOString();

  const [
    { data: leadsDeclarados },
    { count: ligacoes },
    { count: ligacoesAtendidas },
    { data: reunioesDoPeriodo },
    { count: reunioesMarcadasNovas },
    { count: reunioesMarcadasLeadNovo },
    { count: reunioesReagendadas },
    { count: reunioesRealizadas },
    { count: reunioesDevidas },
    { count: reunioesComPitch },
    { count: propostas },
    { count: noShow },
    { data: vendasData },
    recebimentosOrg,
    vendasExtrasOrg,
  ] = await Promise.all([
    // Mesma exceção da versão por usuário acima: lead em Farming não conta
    // como "lead novo".
    buscarTodas<{ id: string }>((de, ate) =>
      supabase
        .from("leads")
        .select("id")
        .eq("org_id", orgId)
        .is("arquivado_em", null)
        .or("nivel_ordem.neq.9,motivo_base.neq.farming")
        .is("funil", null)
        .gte("declarado_em", inicioISO)
        .lt("declarado_em", fimISO)
        .order("id")
        .range(de, ate)
    ),
    // Junta com "leads" e exige arquivado_em nulo — sem isso, ligação de um
    // lead já excluído (ex.: lead de teste) continuava contando pra sempre.
    supabase
      .from("interacoes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("tipo", "ligacao")
      .is("excluido_em", null)
      .is("leads.arquivado_em", null)
      .gte("ocorreu_em", inicioISO)
      .lt("ocorreu_em", fimISO),
    supabase
      .from("interacoes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("tipo", "ligacao")
      .eq("atendida", true)
      .is("excluido_em", null)
      .is("leads.arquivado_em", null)
      .gte("ocorreu_em", inicioISO)
      .lt("ocorreu_em", fimISO),
    // Usada só pra "lead trabalhado" do período — não conta mais "reuniões
    // marcadas" (ver query logo abaixo).
    supabase
      .from("reunioes")
      .select("id, lead_id, leads!inner(arquivado_em)")
      .eq("org_id", orgId)
      .is("leads.arquivado_em", null)
      .or(
        `and(marcada_em.gte.${inicioISO},marcada_em.lt.${fimISO}),and(agendada_para.gte.${inicioISO},agendada_para.lt.${fimISO})`
      ),
    // "Reuniões marcadas" de verdade: só agendamento NOVO no período
    // (marcada_em), sem contar reagendamento — mesma regra da versão
    // individual em calcularMetricas, só que pra org inteira.
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("reagendada", false)
      .is("leads.arquivado_em", null)
      .gte("marcada_em", inicioISO)
      .lt("marcada_em", fimISO),
    // Mesma coisa, mas só as reuniões cujo LEAD também entrou nesse
    // período — pra taxa de agendamento "só leads novos" não contar
    // reunião de lead antigo em cima do denominador de lead novo.
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em, declarado_em)", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("reagendada", false)
      .is("leads.arquivado_em", null)
      .gte("marcada_em", inicioISO)
      .lt("marcada_em", fimISO)
      .gte("leads.declarado_em", inicioISO)
      .lt("leads.declarado_em", fimISO),
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("reagendada", true)
      .is("leads.arquivado_em", null)
      .gte("marcada_em", inicioISO)
      .lt("marcada_em", fimISO),
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("status", "realizada")
      .is("leads.arquivado_em", null)
      .gte("agendada_para", inicioISO)
      .lt("agendada_para", fimISO),
    // Reuniões cuja data já passou (não importa o status) — população certa
    // pra dividir a taxa de comparecimento, ver comentário na versão
    // individual em calcularMetricas.
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("org_id", orgId)
      .is("leads.arquivado_em", null)
      .neq("status", "cancelada")
      .gte("agendada_para", inicioISO)
      .lt("agendada_para", limiteDevidasISO),
    // Mesma regra da versão individual: só entra quem teve pitch de
    // verdade (proposta registrada OU virou venda).
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em, proposta_valor, status)", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("status", "realizada")
      .is("leads.arquivado_em", null)
      .or("proposta_valor.not.is.null,status.eq.vendido", { foreignTable: "leads" })
      .gte("agendada_para", inicioISO)
      .lt("agendada_para", fimISO),
    // Propostas de verdade enviadas no período — só conta quem está AGORA
    // em Follow após reunião (7) ou Oportunidades pro fim do mês (8, sem
    // ser a Repescagem futura de ICP). Lead que foi pra Repescagem futura
    // não entra nessa conta (Samuel pediu essa exceção explicitamente).
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId)
      .is("arquivado_em", null)
      .in("nivel_ordem", [7, 8])
      .eq("oportunidade_futura", false)
      .not("proposta_enviada_em", "is", null)
      .gte("proposta_enviada_em", inicioISO)
      .lt("proposta_enviada_em", fimISO),
    // Mesmo limite de data de "reunioesDevidas" acima — ver comentário na
    // versão por usuário (calcularMetricas) sobre por que precisa ser
    // igual.
    supabase
      .from("reunioes")
      .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("status", "nao_compareceu")
      .is("leads.arquivado_em", null)
      .gte("agendada_para", inicioISO)
      .lt("agendada_para", limiteDevidasISO),
    supabase
      .from("leads")
      .select("valor_venda, proposta_valor")
      .eq("org_id", orgId)
      .eq("status", "vendido")
      .is("arquivado_em", null)
      .gte("vendido_em", inicioISO)
      .lt("vendido_em", fimISO),
    recebimentosDaOrg(supabase, orgId, inicioISO, fimISO),
    vendasExtrasDaOrg(supabase, orgId, inicioISO, fimISO),
  ]);

  // Vendas "de reunião" (1ª venda do lead) e novas vendas de cliente: as duas
  // entram no total da empresa, mas a taxa de venda só olha as 1ªs (nova venda
  // de cliente antigo não vem de reunião).
  const vendasPrimeiras = vendasData?.length ?? 0;
  const vendas = vendasPrimeiras + vendasExtrasOrg.length;
  const receita = somarRecebimentos(recebimentosOrg);
  const faturamento =
    (vendasData ?? []).reduce((soma, l) => soma + Number(l.valor_venda ?? 0), 0) +
    somarVendasExtras(vendasExtrasOrg);

  const idsTrabalhados = new Set<string>([
    ...(leadsDeclarados ?? []).map((l) => l.id),
    ...(apenasDeclarados ? [] : (reunioesDoPeriodo ?? []).map((r) => r.lead_id)),
  ]);

  const leads = idsTrabalhados.size;
  const marcadas = reunioesMarcadasNovas ?? 0;
  const realizadas = reunioesRealizadas ?? 0;
  const devidas = reunioesDevidas ?? 0;
  const comPitch = reunioesComPitch ?? 0;

  return {
    leadsTrabalhados: leads,
    leadsTrabalhadosDeclarados: (leadsDeclarados ?? []).length,
    ligacoes: ligacoes ?? 0,
    ligacoesAtendidas: ligacoesAtendidas ?? 0,
    reunioesMarcadas: marcadas,
    reunioesMarcadasLeadNovo: reunioesMarcadasLeadNovo ?? 0,
    reunioesReagendadas: reunioesReagendadas ?? 0,
    reunioesRealizadas: realizadas,
    reunioesComPitch: comPitch,
    reunioesDevidas: devidas,
    propostas: propostas ?? 0,
    noShow: noShow ?? 0,
    vendas,
    receita,
    faturamento,
    ticketMedio: vendas > 0 ? faturamento / vendas : null,
    taxaAgendamento: leads > 0 ? marcadas / leads : null,
    taxaComparecimento: devidas > 0 ? realizadas / devidas : null,
    taxaVenda: comPitch > 0 ? vendasPrimeiras / comPitch : null,
    diasUteis: diasUteisEntre(inicio, fim < new Date() ? fim : new Date()),
  };
}

export type VendasHoje = {
  vendas: number;
  faturamento: number;
  receita: number;
};

// Vendas fechadas hoje — soma tudo da org, é visão de time (mesma regra da
// receita do mês, que também é da empresa toda).
export async function calcularVendasHoje(
  supabase: SupabaseServerClient,
  orgId: string,
  inicioHoje: Date,
  amanha: Date
): Promise<VendasHoje> {
  const [{ data }, recebimentosHoje, vendasExtrasHoje] = await Promise.all([
    supabase
      .from("leads")
      .select("valor_venda")
      .eq("org_id", orgId)
      .eq("status", "vendido")
      .is("arquivado_em", null)
      .gte("vendido_em", inicioHoje.toISOString())
      .lt("vendido_em", amanha.toISOString()),
    recebimentosDaOrg(supabase, orgId, inicioHoje.toISOString(), amanha.toISOString()),
    vendasExtrasDaOrg(supabase, orgId, inicioHoje.toISOString(), amanha.toISOString()),
  ]);

  const vendas = (data?.length ?? 0) + vendasExtrasHoje.length;
  const faturamento =
    (data ?? []).reduce((soma, l) => soma + Number(l.valor_venda ?? 0), 0) +
    somarVendasExtras(vendasExtrasHoje);
  const receita = somarRecebimentos(recebimentosHoje);

  return { vendas, faturamento, receita };
}

// Quando foi a última venda fechada pela org, não importa quem — usado pra
// mostrar "há quanto tempo não vende ninguém".
export async function buscarUltimaVenda(
  supabase: SupabaseServerClient,
  orgId: string
): Promise<string | null> {
  const { data } = await supabase
    .from("leads")
    .select("vendido_em")
    .eq("org_id", orgId)
    .eq("status", "vendido")
    .is("arquivado_em", null)
    .not("vendido_em", "is", null)
    .order("vendido_em", { ascending: false })
    .limit(1)
    .maybeSingle();

  return data?.vendido_em ?? null;
}

export type VendaPorCanal = {
  canal: string;
  quantidade: number;
  faturamento: number;
};

// Quais canais de origem do lead trouxeram mais vendas — soma tudo da org,
// não só do usuário logado (é uma visão de time, não pessoal).
export async function calcularVendasPorCanal(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<VendaPorCanal[]> {
  const [{ data }, extras] = await Promise.all([
    supabase
      .from("leads")
      .select("origem, valor_venda")
      .eq("org_id", orgId)
      .eq("status", "vendido")
      .is("arquivado_em", null)
      .gte("vendido_em", inicio.toISOString())
      .lt("vendido_em", fim.toISOString()),
    vendasExtrasDaOrg(supabase, orgId, inicio.toISOString(), fim.toISOString()),
  ]);

  const porCanal = new Map<string, VendaPorCanal>();
  const vendasParaSomar = [
    ...(data ?? []).map((l) => ({ origem: l.origem as string | null, valor: Number(l.valor_venda ?? 0) })),
    ...extras.map((v) => ({ origem: v.origem, valor: v.valor_venda })),
  ];
  for (const venda of vendasParaSomar) {
    const canal = venda.origem?.trim() || "Sem origem";
    const atual = porCanal.get(canal) ?? { canal, quantidade: 0, faturamento: 0 };
    atual.quantidade += 1;
    atual.faturamento += venda.valor;
    porCanal.set(canal, atual);
  }

  return Array.from(porCanal.values()).sort((a, b) => b.faturamento - a.faturamento);
}

export type CicloDeVendas = {
  vendas: number;
  mediaDias: number | null;
  medianaDias: number | null;
  maisRapidaDias: number | null;
  maisLentaDias: number | null;
  // Quantas vendas caíram em cada faixa de tempo entre o lead entrar e comprar.
  faixas: { rotulo: string; quantidade: number }[];
};

// Ciclo de vendas (Samuel, 12/11/26): quantos dias o lead leva, desde o dia em
// que ENTROU no CRM (declarado_em) até a compra (vendido_em), nas vendas
// fechadas no período. Soma tudo da org (visão de time).
export async function calcularCicloDeVendas(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<CicloDeVendas> {
  const { data } = await buscarTodas<{ declarado_em: string | null; vendido_em: string | null }>((de, ate) =>
    supabase
      .from("leads")
      .select("declarado_em, vendido_em")
      .eq("org_id", orgId)
      .eq("status", "vendido")
      .is("arquivado_em", null)
      .gte("vendido_em", inicio.toISOString())
      .lt("vendido_em", fim.toISOString())
      .order("vendido_em")
      .order("id")
      .range(de, ate)
  );

  const dias = data
    .filter((l) => l.declarado_em && l.vendido_em)
    .map((l) => Math.max(0, Math.round((new Date(l.vendido_em!).getTime() - new Date(l.declarado_em!).getTime()) / UM_DIA_MS)))
    .sort((a, b) => a - b);

  const faixasDef = [
    { rotulo: "Até 7 dias", max: 7 },
    { rotulo: "8 a 30 dias", max: 30 },
    { rotulo: "31 a 60 dias", max: 60 },
    { rotulo: "Mais de 60 dias", max: Infinity },
  ];
  const faixas = faixasDef.map((f, i) => ({
    rotulo: f.rotulo,
    quantidade: dias.filter((d) => d <= f.max && (i === 0 || d > faixasDef[i - 1].max)).length,
  }));

  if (dias.length === 0) {
    return { vendas: 0, mediaDias: null, medianaDias: null, maisRapidaDias: null, maisLentaDias: null, faixas };
  }
  const meio = Math.floor(dias.length / 2);
  return {
    vendas: dias.length,
    mediaDias: dias.reduce((s, d) => s + d, 0) / dias.length,
    medianaDias: dias.length % 2 ? dias[meio] : (dias[meio - 1] + dias[meio]) / 2,
    maisRapidaDias: dias[0],
    maisLentaDias: dias[dias.length - 1],
    faixas,
  };
}

export type VendaPorProduto = {
  produto: string;
  quantidade: number;
  faturamento: number;
};

// Quais produtos mais venderam no período — soma tudo da org, não só do
// usuário logado (é uma visão de time, não pessoal).
export async function calcularVendasPorProduto(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<VendaPorProduto[]> {
  const [{ data }, extras] = await Promise.all([
    supabase
      .from("leads")
      .select("produto, valor_venda")
      .eq("org_id", orgId)
      .eq("status", "vendido")
      .is("arquivado_em", null)
      .gte("vendido_em", inicio.toISOString())
      .lt("vendido_em", fim.toISOString()),
    vendasExtrasDaOrg(supabase, orgId, inicio.toISOString(), fim.toISOString()),
  ]);

  const porProduto = new Map<string, VendaPorProduto>();
  const vendasParaSomar = [
    ...(data ?? []).map((l) => ({ produto: l.produto as string | null, valor: Number(l.valor_venda ?? 0) })),
    ...extras.map((v) => ({ produto: v.produto as string | null, valor: v.valor_venda })),
  ];
  for (const venda of vendasParaSomar) {
    const produto = venda.produto?.trim() || "Sem produto";
    const atual = porProduto.get(produto) ?? { produto, quantidade: 0, faturamento: 0 };
    atual.quantidade += 1;
    atual.faturamento += venda.valor;
    porProduto.set(produto, atual);
  }

  return Array.from(porProduto.values()).sort((a, b) => b.faturamento - a.faturamento);
}

export type LeadPorOrigem = {
  origem: string;
  quantidade: number;
};

// De onde vieram os leads trabalhados no período (todos, não só quem virou
// venda) — soma tudo da org, é visão de time. Usa a mesma regra de "lead
// trabalhado" das outras métricas: declarado no período OU com reunião
// (marcada ou realizada) dentro dele, mesmo que tenha entrado antes.
export async function calcularLeadsPorOrigem(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date,
  // "Leads novos" (dashboard) precisa da contagem estrita, sem
  // carry-forward de lead de período anterior que só teve reunião agora
  // — mesma distinção que calcularMetricas/calcularMetricasOrg já fazem.
  opcoes: { apenasDeclaradosNoPeriodo?: boolean } = {}
): Promise<LeadPorOrigem[]> {
  const apenasDeclarados = opcoes.apenasDeclaradosNoPeriodo ?? false;
  const inicioISO = inicio.toISOString();
  const fimISO = fim.toISOString();

  const [{ data: declarados }, { data: viaReuniao }] = await Promise.all([
    // Mesma exceção de calcularMetricas/calcularMetricasOrg: lead em
    // Farming não conta como "lead novo".
    buscarTodas<{ id: string; origem: string | null }>((de, ate) =>
      supabase
        .from("leads")
        .select("id, origem")
        .eq("org_id", orgId)
        .is("arquivado_em", null)
        .or("nivel_ordem.neq.9,motivo_base.neq.farming")
        .is("funil", null)
        .gte("declarado_em", inicioISO)
        .lt("declarado_em", fimISO)
        .order("id")
        .range(de, ate)
    ),
    apenasDeclarados
      ? Promise.resolve({ data: [] as { lead_id: string; leads: unknown }[] })
      : supabase
          .from("reunioes")
          .select("lead_id, leads!inner(origem, arquivado_em)")
          .eq("org_id", orgId)
          .is("leads.arquivado_em", null)
          .or(
            `and(marcada_em.gte.${inicioISO},marcada_em.lt.${fimISO}),and(agendada_para.gte.${inicioISO},agendada_para.lt.${fimISO})`
          ),
  ]);

  const origemPorLead = new Map<string, string | null>();
  for (const lead of declarados ?? []) {
    origemPorLead.set(lead.id, lead.origem);
  }
  for (const reuniao of viaReuniao ?? []) {
    if (!origemPorLead.has(reuniao.lead_id)) {
      const leadJunto = reuniao.leads as unknown as { origem: string | null };
      origemPorLead.set(reuniao.lead_id, leadJunto?.origem ?? null);
    }
  }

  const porOrigem = new Map<string, number>();
  for (const origemLead of origemPorLead.values()) {
    const origem = origemLead?.trim() || "Sem origem";
    porOrigem.set(origem, (porOrigem.get(origem) ?? 0) + 1);
  }

  return Array.from(porOrigem.entries())
    .map(([origem, quantidade]) => ({ origem, quantidade }))
    .sort((a, b) => b.quantidade - a.quantidade);
}

// Meta de receita do mês (o que entra no caixa, não o valor da venda em
// si) — é uma só, da empresa toda (não por usuário). Todo mundo vê, só
// admin define (garantido pela RLS também, não só aqui).
export async function buscarMetaReceitaMes(
  supabase: SupabaseServerClient,
  orgId: string,
  ano: number,
  mes: number
): Promise<number | null> {
  const { data } = await supabase
    .from("metas_mensais")
    .select("meta_receita")
    .eq("org_id", orgId)
    .eq("ano", ano)
    .eq("mes", mes)
    .maybeSingle();

  if (!data || data.meta_receita === null) return null;
  return Number(data.meta_receita);
}

// Receita da empresa toda no período (soma de todo mundo, não só quem tá
// logado) — usada como progresso da meta, que também é da empresa toda.
export async function calcularReceitaOrg(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<number> {
  return somarRecebimentos(
    await recebimentosDaOrg(supabase, orgId, inicio.toISOString(), fim.toISOString())
  );
}

// Samuel (13/11/26): do dinheiro que caiu no período, quanto veio de clientes
// que compraram em MESES ANTERIORES (ex.: vendeu em outubro, pagou em novembro).
// Mesma regra da aba Clientes, agora usada também na meta do mês.
export type ReceitaDeMesesAnteriores = {
  total: number;
  clientes: { nome: string; valor: number }[];
};

export async function calcularReceitaDeMesesAnteriores(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<ReceitaDeMesesAnteriores> {
  type ClienteDoRecebimento = { nome: string; vendido_em: string | null };
  const { data } = await buscarTodas<{
    lead_id: string;
    valor: number | string;
    // O Supabase devolve um objeto aqui, mas o tipo gerado diz lista: aceita os dois.
    leads: ClienteDoRecebimento | ClienteDoRecebimento[];
  }>((de, ate) =>
    supabase
      .from("venda_recebimentos")
      .select("lead_id, valor, leads!inner(status, arquivado_em, nome, vendido_em)")
      .eq("org_id", orgId)
      .is("excluido_em", null)
      .eq("leads.status", "vendido")
      .is("leads.arquivado_em", null)
      .gte("recebido_em", inicio.toISOString())
      .lt("recebido_em", fim.toISOString())
      .order("recebido_em")
      .order("id")
      .range(de, ate) as unknown as PromiseLike<{
      data: {
        lead_id: string;
        valor: number | string;
        leads: ClienteDoRecebimento | ClienteDoRecebimento[];
      }[] | null;
      error: unknown;
    }>
  );
  const porCliente = new Map<string, { nome: string; valor: number }>();
  let total = 0;
  for (const r of data) {
    const cliente = Array.isArray(r.leads) ? r.leads[0] : r.leads;
    const vendidoEm = cliente?.vendido_em ? new Date(cliente.vendido_em).getTime() : null;
    if (!cliente || vendidoEm === null || vendidoEm >= inicio.getTime()) continue;
    total += Number(r.valor);
    const atual = porCliente.get(r.lead_id);
    porCliente.set(r.lead_id, { nome: cliente.nome, valor: (atual?.valor ?? 0) + Number(r.valor) });
  }
  return { total, clientes: [...porCliente.values()] };
}

// Mesma coisa que calcularReceitaOrg, mas somando valor_venda (VGV) em vez
// de receita_venda (dinheiro que já caiu) — usada pra Meta do mês no
// imobiliário, onde a meta é de VGV, não de receita (Samuel pediu essa
// troca: lá não faz sentido acompanhar quanto já entrou de dinheiro, e sim
// o valor total vendido).
export async function calcularFaturamentoOrg(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<number> {
  const [{ data }, extras] = await Promise.all([
    supabase
      .from("leads")
      .select("valor_venda")
      .eq("org_id", orgId)
      .eq("status", "vendido")
      .is("arquivado_em", null)
      .gte("vendido_em", inicio.toISOString())
      .lt("vendido_em", fim.toISOString()),
    vendasExtrasDaOrg(supabase, orgId, inicio.toISOString(), fim.toISOString()),
  ]);

  return (data ?? []).reduce((soma, l) => soma + Number(l.valor_venda ?? 0), 0) + somarVendasExtras(extras);
}

export type NegociacoesAbertas = {
  quantidade: number;
  valor: number;
};

// Propostas em aberto agora, não é uma métrica de período: lead ainda ativo
// (nem vendido, nem perdido) com valor de proposta registrado — é uma foto
// do momento, não muda se a semana já acabou ou não.
export async function calcularNegociacoesAbertas(
  supabase: SupabaseServerClient,
  orgId: string
): Promise<NegociacoesAbertas> {
  // Mesma regra de "propostas" em calcularMetricas: só conta quem está
  // em Follow após reunião (7) ou Oportunidades pro fim do mês (8, sem
  // ser a Repescagem futura de ICP) — lead em Repescagem futura não
  // entra (Samuel pediu essa mesma exceção aqui também).
  const { data } = await supabase
    .from("leads")
    .select("proposta_valor")
    .eq("org_id", orgId)
    .eq("status", "ativo")
    .is("arquivado_em", null)
    .in("nivel_ordem", [7, 8])
    .eq("oportunidade_futura", false)
    .not("proposta_valor", "is", null);

  const quantidade = data?.length ?? 0;
  const valor = (data ?? []).reduce((soma, l) => soma + Number(l.proposta_valor ?? 0), 0);

  return { quantidade, valor };
}

// Funil de consórcio (Banker): "propostas iniciadas" = quantas vezes um lead
// ENTROU no nível "Proposta iniciada" (4) no período, por quem moveu. Lead
// excluído não conta. Se o lead VOLTA de "Proposta iniciada" pra uma etapa
// anterior (0 a 3) no mesmo período, aquela proposta é desfeita e sai da
// conta (clique errado ou de teste). Só vale pra empresa sem reunião — nas
// demais o nível 4 é "Reunião marcada".
export async function contarPropostasIniciadasPorUsuario(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<{ porUsuario: Map<string, number>; total: number }> {
  type Linha = { lead_id: string; usuario_id: string | null; ocorreu_em: string };
  const [{ data: entradas }, { data: saidas }] = await Promise.all([
    buscarTodas<Linha>((de, ate) =>
      supabase
        .from("nivel_historico")
        .select("lead_id, usuario_id, ocorreu_em, leads!inner(arquivado_em)")
        .eq("org_id", orgId)
        .eq("para_ordem", 4)
        .neq("de_ordem", 4)
        .is("leads.arquivado_em", null)
        .gte("ocorreu_em", inicio.toISOString())
        .lt("ocorreu_em", fim.toISOString())
        .order("id")
        .range(de, ate)
    ),
    buscarTodas<Linha>((de, ate) =>
      supabase
        .from("nivel_historico")
        .select("lead_id, usuario_id, ocorreu_em")
        .eq("org_id", orgId)
        .eq("de_ordem", 4)
        .lt("para_ordem", 4)
        .gte("ocorreu_em", inicio.toISOString())
        .lt("ocorreu_em", fim.toISOString())
        .order("id")
        .range(de, ate)
    ),
  ]);

  // Cada volta cancela a entrada mais recente anterior dela, do mesmo lead.
  const restantes = [...(entradas ?? [])].sort((a, b) => a.ocorreu_em.localeCompare(b.ocorreu_em));
  for (const saida of [...(saidas ?? [])].sort((a, b) => a.ocorreu_em.localeCompare(b.ocorreu_em))) {
    for (let i = restantes.length - 1; i >= 0; i--) {
      if (restantes[i].lead_id === saida.lead_id && restantes[i].ocorreu_em <= saida.ocorreu_em) {
        restantes.splice(i, 1);
        break;
      }
    }
  }

  const porUsuario = new Map<string, number>();
  for (const linha of restantes) {
    if (!linha.usuario_id) continue;
    porUsuario.set(linha.usuario_id, (porUsuario.get(linha.usuario_id) ?? 0) + 1);
  }
  return { porUsuario, total: restantes.length };
}

// Inove Gôndolas (sem reunião): "enviados pro Elton" = leads que entraram no
// nível 3 ("Leads para o Elton") dentro do período, contados por quem enviou.
// Conta o lead uma vez só por entrada no período e ignora lead arquivado.
// Lead que o SDR enviou pro Elton (aparece embaixo do SDR no ranking).
export type LeadEnviado = {
  id: string;
  nome: string;
  telefone_e164: string | null;
  enviadoEm: string;
};

// Samuel (06/11/26): os envios de outubro do Luciano (33) e os de novembro (4)
// foram gravados no histórico, com a data certa de cada um — o ranking lê só
// o histórico (nível 3 = "Leads para o Elton").
export async function contarEnviadosAoCloserPorUsuario(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<{ porUsuario: Map<string, number>; total: number; leadsPorUsuario: Map<string, LeadEnviado[]> }> {
  type Linha = {
    lead_id: string;
    usuario_id: string | null;
    ocorreu_em: string;
    leads: { nome: string; telefone_e164: string | null } | null;
  };
  const { data } = await buscarTodas<Linha>((de, ate) =>
    (supabase
      .from("nivel_historico")
      .select("lead_id, usuario_id, ocorreu_em, leads!inner(arquivado_em, nome, telefone_e164)")
      .eq("org_id", orgId)
      .eq("para_ordem", 3)
      .neq("de_ordem", 3)
      .is("leads.arquivado_em", null)
      .gte("ocorreu_em", inicio.toISOString())
      .lt("ocorreu_em", fim.toISOString())
      .order("id")
      .range(de, ate)) as unknown as PromiseLike<{ data: Linha[] | null; error: unknown }>
  );

  const vistos = new Set<string>();
  const porUsuario = new Map<string, number>();
  const leadsPorUsuario = new Map<string, LeadEnviado[]>();
  // Do mais recente pro mais antigo — é o que o ranking mostra embaixo de cada SDR.
  const ordenadas = [...(data ?? [])].sort((a, b) => b.ocorreu_em.localeCompare(a.ocorreu_em));
  for (const linha of ordenadas) {
    if (vistos.has(linha.lead_id)) continue;
    vistos.add(linha.lead_id);
    if (!linha.usuario_id) continue;
    porUsuario.set(linha.usuario_id, (porUsuario.get(linha.usuario_id) ?? 0) + 1);
    const lista = leadsPorUsuario.get(linha.usuario_id) ?? [];
    lista.push({
      id: linha.lead_id,
      nome: linha.leads?.nome ?? "Sem nome",
      telefone_e164: linha.leads?.telefone_e164 ?? null,
      enviadoEm: linha.ocorreu_em,
    });
    leadsPorUsuario.set(linha.usuario_id, lista);
  }
  return { porUsuario, total: vistos.size, leadsPorUsuario };
}

export type MetricasUsuario = Metricas & {
  usuarioId: string;
  nome: string;
  funcao?: string | null;
  // Só na Inove Gôndolas: leads que o SDR enviou pro Elton no período.
  leadsEnviados?: LeadEnviado[];
  // Só quem é puramente Closer (nem SDR, nem admin) fica de fora do
  // botão "Copiar" — ele não faz o check-in diário de prospecção/ligação.
  // Admin que também é Closer continua podendo copiar (Samuel pediu).
  podeCopiarRelatorio: boolean;
};

// Performance individual de cada usuário da org no período — pra comparar
// SDRs lado a lado (só admin vê essa visão). Admin sempre entra aqui mesmo
// sem função escolhida — ele acumula todas as funções, não precisa se
// declarar SDR pra contar.
export async function calcularMetricasPorUsuario(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date,
  // somenteUsuarioId: calcula só a linha dessa pessoa (em vez de uma por usuário da
  // empresa) — usado quando o corretor só pode ver a própria linha (SAAB). Antes a
  // Visão geral calculava os ~12 usuários e depois escondia os colegas: ~150
  // consultas por abertura da tela, em cada corretor, pra nada.
  opcoes: { apenasDeclaradosNoPeriodo?: boolean; somenteUsuarioId?: string; somenteUsuarioIds?: string[] } = {}
): Promise<MetricasUsuario[]> {
  // A lista de usuários e a configuração da empresa (SDR original) não
  // dependem uma da outra — buscadas juntas (antes a segunda esperava todas
  // as métricas dos usuários terminarem).
  const [{ data: usuarios }, { data: flagsOrg }] = await Promise.all([
    supabase
      .from("usuarios")
      .select("id, nome, funcao, papel")
      .eq("org_id", orgId)
      .or("funcao.eq.sdr,papel.eq.admin")
      .order("nome"),
    supabase.from("orgs").select("sdr_original").eq("id", orgId).maybeSingle(),
  ]);

  const lista = (usuarios ?? []).filter(
    (u) =>
      (!opcoes.somenteUsuarioId || u.id === opcoes.somenteUsuarioId) &&
      (!opcoes.somenteUsuarioIds || opcoes.somenteUsuarioIds.includes(u.id))
  );

  // Visão geral rápida (Samuel, 02/12/26): todos os usuários saem de UMA consulta no
  // banco (função metricas_por_usuario — mesma lógica do calcularMetricas, validada
  // número a número contra o jeito antigo). O jeito antigo (~14 consultas por pessoa)
  // fica só de reserva, se a função der erro.
  const agora = new Date();
  const limiteDevidas = fim < agora ? fim : agora;
  const { data: linhasRpc, error: erroRpc } = lista.length
    ? await supabase.rpc("metricas_por_usuario", {
        p_org: orgId,
        p_inicio: inicio.toISOString(),
        p_fim: fim.toISOString(),
        p_limite_devidas: limiteDevidas.toISOString(),
        p_apenas_declarados: opcoes.apenasDeclaradosNoPeriodo ?? false,
        p_usuarios: lista.map((u) => u.id),
      })
    : { data: [], error: null };

  type LinhaMetricas = {
    usuario_id: string;
    leads_declarados: number;
    leads_trabalhados: number;
    ligacoes: number;
    ligacoes_atendidas: number;
    reunioes_marcadas: number;
    reunioes_marcadas_lead_novo: number;
    reunioes_reagendadas: number;
    reunioes_realizadas: number;
    reunioes_devidas: number;
    reunioes_com_pitch: number;
    propostas: number;
    no_show: number;
    vendas: number;
    faturamento: number | string;
    receita: number | string;
  };

  const resultado = erroRpc
    ? await Promise.all(
        lista.map(async (usuario) => {
          const metricas = await calcularMetricas(supabase, usuario.id, inicio, fim, opcoes);
          return {
            ...metricas,
            usuarioId: usuario.id,
            nome: usuario.nome,
            funcao: (usuario.funcao as string | null) ?? null,
            podeCopiarRelatorio: usuario.funcao !== "closer" || usuario.papel === "admin",
          };
        })
      )
    : lista.map((usuario) => {
        const linha = ((linhasRpc ?? []) as LinhaMetricas[]).find((l) => l.usuario_id === usuario.id);
        const leads = linha?.leads_trabalhados ?? 0;
        const marcadas = linha?.reunioes_marcadas ?? 0;
        const realizadas = linha?.reunioes_realizadas ?? 0;
        const devidas = linha?.reunioes_devidas ?? 0;
        const comPitch = linha?.reunioes_com_pitch ?? 0;
        const vendas = linha?.vendas ?? 0;
        const faturamento = Number(linha?.faturamento ?? 0);
        const metricas: Metricas = {
          leadsTrabalhados: leads,
          leadsTrabalhadosDeclarados: linha?.leads_declarados ?? 0,
          ligacoes: linha?.ligacoes ?? 0,
          ligacoesAtendidas: linha?.ligacoes_atendidas ?? 0,
          reunioesMarcadas: marcadas,
          reunioesMarcadasLeadNovo: linha?.reunioes_marcadas_lead_novo ?? 0,
          reunioesReagendadas: linha?.reunioes_reagendadas ?? 0,
          reunioesRealizadas: realizadas,
          reunioesComPitch: comPitch,
          reunioesDevidas: devidas,
          propostas: linha?.propostas ?? 0,
          noShow: linha?.no_show ?? 0,
          vendas,
          receita: Number(linha?.receita ?? 0),
          faturamento,
          ticketMedio: vendas > 0 ? faturamento / vendas : null,
          taxaAgendamento: leads > 0 ? marcadas / leads : null,
          taxaComparecimento: devidas > 0 ? realizadas / devidas : null,
          taxaVenda: comPitch > 0 ? vendas / comPitch : null,
          diasUteis: diasUteisEntre(inicio, limiteDevidas),
        };
        return {
          ...metricas,
          usuarioId: usuario.id,
          nome: usuario.nome,
          funcao: (usuario.funcao as string | null) ?? null,
          podeCopiarRelatorio: usuario.funcao !== "closer" || usuario.papel === "admin",
        };
      });

  // SDR ORIGINAL (orgs.sdr_original, Samuel 15/10/26): calls realizadas,
  // pitch, vendas e receita de cada SDR contam pelos leads em que ele marcou
  // a PRIMEIRA reunião — e não pela reunião que de fato aconteceu (que pode
  // ter sido marcada por outra pessoa depois de um reagendamento).
  if (flagsOrg?.sdr_original !== true) return resultado;

  const inicioISO = inicio.toISOString();
  const fimISO = fim.toISOString();
  const [{ data: realizadasOrg }, { data: vendidosOrg }, recebimentosOrg] = await Promise.all([
    supabase
      .from("reunioes")
      .select("lead_id, leads!inner(arquivado_em, status, proposta_valor)")
      .eq("org_id", orgId)
      .eq("status", "realizada")
      .is("leads.arquivado_em", null)
      .gte("agendada_para", inicioISO)
      .lt("agendada_para", fimISO),
    supabase
      .from("leads")
      .select("id, valor_venda")
      .eq("org_id", orgId)
      .eq("status", "vendido")
      .is("arquivado_em", null)
      .gte("vendido_em", inicioISO)
      .lt("vendido_em", fimISO),
    recebimentosDaOrg(supabase, orgId, inicioISO, fimISO, true),
  ]);

  const idsLeads = [
    ...new Set([
      ...(realizadasOrg ?? []).map((r) => r.lead_id),
      ...(vendidosOrg ?? []).map((l) => l.id),
      ...recebimentosOrg.map((r) => r.lead_id),
    ]),
  ];
  const sdrOriginalPorLead = new Map<string, string>();
  if (idsLeads.length > 0) {
    const { data: todasReunioes } = await supabase
      .from("reunioes")
      .select("lead_id, usuario_id")
      .in("lead_id", idsLeads)
      .order("marcada_em", { ascending: true });
    for (const r of todasReunioes ?? []) {
      if (!sdrOriginalPorLead.has(r.lead_id)) sdrOriginalPorLead.set(r.lead_id, r.usuario_id);
    }
  }

  return resultado.map((m) => {
    const realizadasDele = (realizadasOrg ?? []).filter((r) => sdrOriginalPorLead.get(r.lead_id) === m.usuarioId);
    const comPitch = realizadasDele.filter((r) => {
      const lead = r.leads as unknown as { status: string; proposta_valor: number | null };
      return lead.proposta_valor != null || lead.status === "vendido";
    }).length;
    const vendasDele = (vendidosOrg ?? []).filter((l) => sdrOriginalPorLead.get(l.id) === m.usuarioId);
    const receita = somarRecebimentos(
      recebimentosOrg.filter((r) => sdrOriginalPorLead.get(r.lead_id) === m.usuarioId)
    );
    const faturamento = vendasDele.reduce((soma, l) => soma + Number(l.valor_venda ?? 0), 0);
    return {
      ...m,
      reunioesRealizadas: realizadasDele.length,
      reunioesComPitch: comPitch,
      vendas: vendasDele.length,
      receita,
      faturamento,
      ticketMedio: vendasDele.length > 0 ? faturamento / vendasDele.length : null,
      taxaVenda: comPitch > 0 ? vendasDele.length / comPitch : null,
    };
  });
}

export type MetricasCloser = {
  usuarioId: string;
  nome: string;
  reunioesRealizadas: number;
  reunioesComPitch: number;
  vendas: number;
  taxaVenda: number | null;
  receita: number;
  faturamento: number;
  ticketMedio: number | null;
};

// Performance por Closer — pedida pro Samuel pra ficar logo abaixo da
// Performance por SDR na Visão geral. Diferente da versão por SDR: aqui
// tudo é filtrado por `reunioes.closer_id` (quem fez a call de fechamento
// de verdade), não por `usuario_id` (quem marcou a reunião) — um Closer
// nunca marca reunião, só realiza a que o SDR marcou. "Calls com
// proposta" e "Taxa de vendas" usam a mesma régua da versão por SDR:
// só conta reunião realizada com proposta registrada OU que virou venda
// (prova que teve pitch de verdade).
export async function calcularMetricasPorCloser(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<MetricasCloser[]> {
  const inicioISO = inicio.toISOString();
  const fimISO = fim.toISOString();

  const { data: closers } = await supabase
    .from("usuarios")
    .select("id, nome")
    .eq("org_id", orgId)
    .or("funcao.eq.closer,papel.eq.admin")
    .order("nome");

  const lista = closers ?? [];

  return Promise.all(
    lista.map(async (usuario) => {
      const [
        { count: reunioesRealizadas },
        { count: reunioesComPitch },
        { data: vendasData },
        receitaRecebida,
      ] =
        await Promise.all([
          supabase
            .from("reunioes")
            .select("id, leads!inner(arquivado_em)", { count: "exact", head: true })
            .eq("closer_id", usuario.id)
            .eq("status", "realizada")
            .is("leads.arquivado_em", null)
            .gte("agendada_para", inicioISO)
            .lt("agendada_para", fimISO),
          supabase
            .from("reunioes")
            .select("id, leads!inner(arquivado_em, proposta_valor, status)", { count: "exact", head: true })
            .eq("closer_id", usuario.id)
            .eq("status", "realizada")
            .is("leads.arquivado_em", null)
            .or("proposta_valor.not.is.null,status.eq.vendido", { foreignTable: "leads" })
            .gte("agendada_para", inicioISO)
            .lt("agendada_para", fimISO),
          supabase
            .from("reunioes")
            .select("leads!inner(valor_venda, status, vendido_em, arquivado_em)")
            .eq("closer_id", usuario.id)
            .eq("resultado", "vendeu")
            .eq("leads.status", "vendido")
            .is("leads.arquivado_em", null)
            .gte("leads.vendido_em", inicioISO)
            .lt("leads.vendido_em", fimISO),
          receitaRecebidaDe(supabase, "closer_id", usuario.id, inicioISO, fimISO),
        ]);

      const vendasDoCloser = (vendasData ?? []).map(
        (r) => r.leads as unknown as { valor_venda: number | null }
      );
      const vendas = vendasDoCloser.length;
      const receita = receitaRecebida;
      const faturamento = vendasDoCloser.reduce((soma, l) => soma + Number(l.valor_venda ?? 0), 0);
      const comPitch = reunioesComPitch ?? 0;

      return {
        usuarioId: usuario.id,
        nome: usuario.nome,
        reunioesRealizadas: reunioesRealizadas ?? 0,
        reunioesComPitch: comPitch,
        vendas,
        taxaVenda: comPitch > 0 ? vendas / comPitch : null,
        receita,
        faturamento,
        ticketMedio: vendas > 0 ? faturamento / vendas : null,
      };
    })
  );
}

export type BonusSdr = MetricasUsuario & {
  noShowPercentual: number | null;
  // Só no modelo "por_call": contagem de calls que entram na conta e se o
  // bônus por call foi travado por no-show acima do limite.
  callsQualificadas: number;
  callsNaoQualificadas: number;
  callsDeVenda: number;
  // Calls realizadas e qualificadas do período, por dia em que foram marcadas.
  callsQualificadasSemana: number;
  callsQualificadasFimDeSemana: number;
  callsFimDeSemana: number;
  travadoPorNoShow: boolean;
  bonusPorCallRealizada: number;
  bonusFimDeSemana: number;
  // Só no modelo "por_call": calls que viraram venda (pagam R$ por venda).
  bonusPorVenda: number;
  // O mesmo bônus por venda dividido por dia em que a call foi marcada
  // (semana x sábado/domingo) — soma igual a bonusPorVenda.
  bonusPorVendaSemana: number;
  bonusPorVendaFimDeSemana: number;
  vendasSemana: number;
  vendasFimDeSemana: number;
  bonusPorFaturamento: number;
  // Comissão sobre a receita (SDR que não tem fixo, ex.: Luiz Paulo — 10%).
  // 0 quando a pessoa não tem comissão. Soma no totalBonus.
  comissaoPercentual: number;
  comissaoSobreReceita: number;
  totalBonus: number;
  // Sábados/domingos de reposição (folga na semana) que caem no período —
  // valem como dia de semana no bônus. Formato "dd/mm". Só pra deixar claro na tela.
  diasReposicao: string[];
};

export type BonusSdrConfig = {
  // Data (AAAA-MM-DD) a partir da qual o bônus passa a contar; antes dela
  // fica zerado. null = conta desde o começo do período.
  bonus_inicio: string | null;
  // 'faixas' = 60/80/100 calls (modelo antigo); 'por_call' = valor por call
  // qualificada (ver migration 20261007120000).
  modelo: "faixas" | "por_call";
  valor_por_call: number;
  valor_por_call_venda: number;
  // Venda que veio de call MARCADA no sábado/domingo (modelo 'por_call').
  valor_por_call_venda_fim_semana: number;
  no_show_maximo: number;
  calls_tier1_qtd: number;
  calls_tier1_valor: number;
  calls_tier2_qtd: number;
  calls_tier2_valor: number;
  calls_tier3_qtd: number;
  calls_tier3_valor: number;
  valor_call_fim_semana: number;
  faturamento_tier1_valor: number;
  faturamento_tier1_bonus: number;
  faturamento_tier2_valor: number;
  faturamento_tier2_bonus: number;
  faturamento_tier3_valor: number;
  faturamento_tier3_bonus: number;
};

// Régua padrão da aba "BÔNUS SDRs" da planilha do Samuel — usada se a
// org ainda não tem uma linha em bonus_sdr_config (ex.: org imobiliário,
// que não usa essa mecânica e nunca ganha essa linha).
export const BONUS_SDR_CONFIG_PADRAO: BonusSdrConfig = {
  bonus_inicio: null,
  modelo: "faixas",
  valor_por_call: 20,
  valor_por_call_venda: 50,
  valor_por_call_venda_fim_semana: 100,
  no_show_maximo: 0.35,
  calls_tier1_qtd: 60,
  calls_tier1_valor: 300,
  calls_tier2_qtd: 80,
  calls_tier2_valor: 500,
  calls_tier3_qtd: 100,
  calls_tier3_valor: 1000,
  valor_call_fim_semana: 20,
  faturamento_tier1_valor: 50000,
  faturamento_tier1_bonus: 1000,
  faturamento_tier2_valor: 80000,
  faturamento_tier2_bonus: 2000,
  faturamento_tier3_valor: 100000,
  faturamento_tier3_bonus: 3000,
};

// Bônus da equipe de pré-vendas — três blocos que se somam, com os
// valores e metas vindos de bonus_sdr_config (editável em Configurações):
// 1. Volume de calls realizadas no mês, em 3 faixas
// 2. Valor fixo por call realizada que tinha sido MARCADA num fim de
//    semana (sábado ou domingo — olha a data do agendamento, não da call em si)
// 3. Faturamento das vendas fechadas no mês, em 3 faixas
export async function calcularBonusPorSdr(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<BonusSdr[]> {
  const { data: configData } = await supabase
    .from("bonus_sdr_config")
    .select("*")
    .eq("org_id", orgId)
    .maybeSingle();
  const config = (configData as BonusSdrConfig | null) ?? BONUS_SDR_CONFIG_PADRAO;

  // Antes de config.bonus_inicio nada conta: o período do bônus começa na
  // data dele (ou fica vazio, com tudo zerado, se o período acaba antes).
  const inicioDoBonus = config.bonus_inicio ? new Date(`${config.bonus_inicio}T00:00:00-03:00`) : null;
  if (inicioDoBonus && inicioDoBonus > inicio) {
    inicio = inicioDoBonus > fim ? fim : inicioDoBonus;
  }

  const metricasPorUsuario = await calcularMetricasPorUsuario(supabase, orgId, inicio, fim);
  const inicioISO = inicio.toISOString();
  const fimISO = fim.toISOString();

  // O bônus de uma call vai pro SDR ORIGINAL do lead — quem marcou a
  // primeira reunião dele — e não pra quem marcou a reunião que de fato
  // aconteceu (Samuel, 14/10/26): se a Julia marcou, o lead pediu pra
  // reagendar e o Samuel marcou a nova, a call continua sendo da Julia. Se
  // o lead nunca foi de outro SDR (ex.: o Samuel mesmo marcou), fica com ele.
  const limiteDevidasISO = (fim < new Date() ? fim : new Date()).toISOString();
  const [
    { data: realizadasDaOrg },
    { data: funcoesData },
    { data: vendidosNoPeriodo },
    { data: devidasDaOrg },
    recebimentosOrg,
  ] = await Promise.all([
    supabase
      .from("reunioes")
      .select("lead_id, usuario_id, marcada_em, qualificada, resultado, leads!inner(arquivado_em, status)")
      .eq("org_id", orgId)
      .eq("status", "realizada")
      .is("leads.arquivado_em", null)
      .gte("agendada_para", inicioISO)
      .lt("agendada_para", fimISO),
    supabase.from("usuarios").select("id, funcao, dias_reposicao, bonus_comissao_percentual").eq("org_id", orgId),
    // Vendas do período (pela data da venda) — receita e faturamento do SDR
    // também seguem o SDR original do lead.
    supabase
      .from("leads")
      .select("id, valor_venda")
      .eq("org_id", orgId)
      .eq("status", "vendido")
      .is("arquivado_em", null)
      .gte("vendido_em", inicioISO)
      .lt("vendido_em", fimISO),
    // Base do no-show do bônus (creditada ao SDR original): só reunião que já
    // foi resolvida — realizada ou no-show. Reunião esquecida como "marcada"
    // (o closer ainda não atualizou) e cancelada não contam contra o SDR
    // (Samuel, 15/10/26).
    supabase
      .from("reunioes")
      .select("lead_id, status, leads!inner(arquivado_em)")
      .eq("org_id", orgId)
      .is("leads.arquivado_em", null)
      .in("status", ["realizada", "nao_compareceu"])
      .gte("agendada_para", inicioISO)
      .lt("agendada_para", limiteDevidasISO),
    recebimentosDaOrg(supabase, orgId, inicioISO, fimISO, true),
  ]);
  const funcaoPorUsuario = new Map((funcoesData ?? []).map((u) => [u.id, u.funcao as string | null]));
  const comissaoPercentualPorUsuario = new Map(
    (funcoesData ?? []).map((u) => [u.id, Number(u.bonus_comissao_percentual ?? 0)])
  );
  // Sábados/domingos que o SDR trabalhou pra repor uma folga na semana: NÃO
  // contam como fim de semana no bônus (Samuel, 15/10/26). "AAAA-MM-DD".
  const diasReposicaoPorUsuario = new Map(
    (funcoesData ?? []).map((u) => [u.id, new Set((u.dias_reposicao as string[] | null) ?? [])])
  );

  const leadsDasCalls = [
    ...new Set([
      ...(realizadasDaOrg ?? []).map((r) => r.lead_id),
      ...(vendidosNoPeriodo ?? []).map((l) => l.id),
      ...(devidasDaOrg ?? []).map((r) => r.lead_id),
      ...recebimentosOrg.map((r) => r.lead_id),
    ]),
  ];
  const primeiraReuniaoPorLead = new Map<string, { usuario_id: string; marcada_em: string }>();
  if (leadsDasCalls.length > 0) {
    const { data: todasReunioes } = await supabase
      .from("reunioes")
      .select("lead_id, usuario_id, marcada_em")
      .in("lead_id", leadsDasCalls)
      .order("marcada_em", { ascending: true });
    for (const r of todasReunioes ?? []) {
      if (!primeiraReuniaoPorLead.has(r.lead_id)) {
        primeiraReuniaoPorLead.set(r.lead_id, { usuario_id: r.usuario_id, marcada_em: r.marcada_em });
      }
    }
  }

  // Samuel (16/11/26): o SDR da ABORDAGEM (quem abordou o lead e passou pra
  // outro SDR qualificar — leads.sdr_abordagem_id) também ganha o bônus da
  // call, da venda e da receita desse lead, igualzinho ao SDR responsável.
  // Os dois recebem (não divide).
  const abordagemPorLead = new Map<string, string>();
  if (leadsDasCalls.length > 0) {
    const { data: abordagens } = await supabase
      .from("leads")
      .select("id, sdr_abordagem_id")
      .in("id", leadsDasCalls)
      .not("sdr_abordagem_id", "is", null);
    for (const l of abordagens ?? []) {
      if (l.sdr_abordagem_id) abordagemPorLead.set(l.id, l.sdr_abordagem_id as string);
    }
  }

  // SDR ORIGINAL (quem marcou a primeira reunião do lead) vale pros CRMs de
  // serviço/mentoria com Closer (orgs.sdr_original — Samuel, 15/10/26). Nas
  // demais o crédito continua com quem marcou a reunião que aconteceu.
  const { data: orgFlags } = await supabase
    .from("orgs")
    .select("sdr_original")
    .eq("id", orgId)
    .maybeSingle();
  const usarSdrOriginal = orgFlags?.sdr_original === true;
  // O lead conta pra essa pessoa se ela é o SDR original (quem marcou a 1ª
  // reunião) OU o SDR da abordagem do lead.
  const creditadoA = (leadId: string, usuarioId: string) =>
    primeiraReuniaoPorLead.get(leadId)?.usuario_id === usuarioId ||
    (usarSdrOriginal && abordagemPorLead.get(leadId) === usuarioId);
  // Trava de no-show (Samuel, 15/10/26): vale nos CRMs de serviço com Closer
  // (mesmo grupo do SDR original). Conta só reunião já resolvida (realizada
  // ou no-show), creditada ao SDR original — a que o closer esqueceu de
  // atualizar não pesa contra o SDR.
  const noShowPorCall = usarSdrOriginal;

  const bonusPorUsuario = await Promise.all(
    metricasPorUsuario.map(async (m) => {
      const realizadasNoPeriodo = (realizadasDaOrg ?? []).filter((r) =>
        usarSdrOriginal ? creditadoA(r.lead_id, m.usuarioId) : r.usuario_id === m.usuarioId
      );

      // Vendas do período cujo SDR original é esse usuário.
      const vendasDele = (vendidosNoPeriodo ?? []).filter((l) => creditadoA(l.id, m.usuarioId));
      const vendasDeleQtd = usarSdrOriginal ? vendasDele.length : m.vendas;
      const receitaDele = usarSdrOriginal
        ? somarRecebimentos(
            recebimentosOrg.filter((r) => creditadoA(r.lead_id, m.usuarioId))
          )
        : m.receita;
      const faturamentoDele = usarSdrOriginal
        ? vendasDele.reduce((soma, l) => soma + Number(l.valor_venda ?? 0), 0)
        : m.faturamento;

      // Call marcada no sábado/domingo conta como "fim de semana" — menos nos
      // dias de reposição (o SDR folgou na semana e trabalhou nesse sábado).
      const ehFimDeSemana = (marcadaEm: string) => {
        const diaBr = new Date(new Date(marcadaEm).getTime() - FUSO_BRASIL_MS).toISOString().slice(0, 10);
        if (diasReposicaoPorUsuario.get(m.usuarioId)?.has(diaBr)) return false;
        return [0, 6].includes(diaDaSemana(marcadaEm));
      };

      const realizadas = realizadasNoPeriodo.map((r) => ({
        noFimDeSemana: ehFimDeSemana(primeiraReuniaoPorLead.get(r.lead_id)?.marcada_em ?? r.marcada_em),
        qualificada: r.qualificada !== false,
        venda: r.resultado === "vendeu" || (r.leads as unknown as { status: string }).status === "vendido",
      }));

      const callsMarcadasNoFimDeSemana = realizadas.filter((r) => r.noFimDeSemana).length;

      // 1 - 2: dependem do modelo da empresa.
      let bonusPorCallRealizada: number;
      let bonusFimDeSemana: number;
      let bonusPorVenda = 0;
      let bonusPorVendaSemana = 0;
      let bonusPorVendaFimDeSemana = 0;
      let nVendasSemana = 0;
      let nVendasFimDeSemana = 0;
      let travadoPorNoShow = false;
      // No modelo "por_call" o no-show também segue o SDR original do lead
      // (mesma regra das calls): a reunião que o Samuel marcou depois de a
      // Julia ter remarcado continua sendo dela.
      const devidasDele = noShowPorCall
        ? (devidasDaOrg ?? []).filter((r) => creditadoA(r.lead_id, m.usuarioId))
        : [];
      const devidasQtd = noShowPorCall ? devidasDele.length : m.reunioesDevidas;
      const realizadasQtd = noShowPorCall
        ? devidasDele.filter((r) => r.status === "realizada").length
        : m.reunioesRealizadas;
      const noShowPercentual = devidasQtd > 0 ? 1 - realizadasQtd / devidasQtd : null;
      if (noShowPorCall) {
        travadoPorNoShow = noShowPercentual !== null && noShowPercentual > config.no_show_maximo;
      }

      if (config.modelo === "por_call") {
        // 1) TODA call realizada e qualificada paga o valor da call NO MÊS EM
        //    QUE ACONTECE (R$ 20; R$ 40 se foi marcada no sábado/domingo) —
        //    tenha vendido ou não.
        // 2) Quando a venda fecha (no mês da venda, mesmo que a call seja de
        //    outro mês), o SDR recebe só a DIFERENÇA até o valor de venda:
        //    R$ 50 - R$ 20 = R$ 30 (semana) ou R$ 100 - R$ 40 = R$ 60 (fim de
        //    semana). Assim o mês fechado nunca muda depois (Samuel, 15/10/26).
        travadoPorNoShow = noShowPercentual !== null && noShowPercentual > config.no_show_maximo;
        const validas = realizadas.filter((r) => r.qualificada || r.venda);
        const nFimDeSemana = validas.filter((r) => r.noFimDeSemana).length;
        const nSemana = validas.length - nFimDeSemana;
        bonusPorCallRealizada = nSemana * config.valor_por_call;
        bonusFimDeSemana = nFimDeSemana * config.valor_call_fim_semana;

        const vendasFds = vendasDele.filter((l) => {
          const primeira = primeiraReuniaoPorLead.get(l.id);
          return primeira ? ehFimDeSemana(primeira.marcada_em) : false;
        }).length;
        const vendasSem = vendasDele.length - vendasFds;
        nVendasSemana = vendasSem;
        nVendasFimDeSemana = vendasFds;
        bonusPorVendaSemana = vendasSem * Math.max(0, config.valor_por_call_venda - config.valor_por_call);
        bonusPorVendaFimDeSemana =
          vendasFds * Math.max(0, config.valor_por_call_venda_fim_semana - config.valor_call_fim_semana);
        bonusPorVenda = bonusPorVendaSemana + bonusPorVendaFimDeSemana;
      } else {
        const realizadasParaFaixa = usarSdrOriginal ? realizadasNoPeriodo.length : m.reunioesRealizadas;
        bonusPorCallRealizada =
          realizadasParaFaixa >= config.calls_tier3_qtd
            ? config.calls_tier3_valor
            : realizadasParaFaixa >= config.calls_tier2_qtd
              ? config.calls_tier2_valor
              : realizadasParaFaixa >= config.calls_tier1_qtd
                ? config.calls_tier1_valor
                : 0;
        bonusFimDeSemana = callsMarcadasNoFimDeSemana * config.valor_call_fim_semana;
      }

      // No modelo 'por_call' as faixas olham a RECEITA (dinheiro que entrou),
      // não o valor vendido — Samuel pediu (07/10/26) pra não pagar em cima
      // de venda parcelada que ainda não foi recebida. As empresas no
      // modelo antigo continuam olhando o faturamento.
      const baseFaixas = config.modelo === "por_call" ? receitaDele : faturamentoDele;
      let bonusPorFaturamento =
        baseFaixas >= config.faturamento_tier3_valor
          ? config.faturamento_tier3_bonus
          : baseFaixas >= config.faturamento_tier2_valor
            ? config.faturamento_tier2_bonus
            : baseFaixas >= config.faturamento_tier1_valor
              ? config.faturamento_tier1_bonus
              : 0;

      // 'por_call': o bônus das calls comuns (semana e fim de semana) SEMPRE
      // vale. Já o bônus por venda e o bônus por receita não somam: vale só
      // o MAIOR dos dois (ex.: receita R$ 1.000 x vendas R$ 700 = R$ 1.000).
      // A trava de no-show derruba tudo (Samuel, 08/10/26).
      if (config.modelo === "por_call") {
        if (travadoPorNoShow) {
          bonusPorCallRealizada = 0;
          bonusFimDeSemana = 0;
          bonusPorVenda = 0;
          bonusPorVendaSemana = 0;
          bonusPorVendaFimDeSemana = 0;
          bonusPorFaturamento = 0;
        } else if (bonusPorFaturamento > bonusPorVenda) {
          bonusPorVenda = 0;
          bonusPorVendaSemana = 0;
          bonusPorVendaFimDeSemana = 0;
        } else {
          bonusPorFaturamento = 0;
        }
      }

      // Modelo por faixas (60/80/100 calls): no-show acima do limite também
      // derruba todos os bônus do mês.
      if (config.modelo !== "por_call" && travadoPorNoShow) {
        bonusPorCallRealizada = 0;
        bonusFimDeSemana = 0;
        bonusPorFaturamento = 0;
      }

      // Comissão (Samuel, 16/11/26): % sobre a receita (dinheiro recebido) das
      // vendas creditadas ao SDR — vale além dos bônus acima e não é derrubada
      // pela trava de no-show (é parte do que ele ganha em vez do fixo).
      const comissaoPercentual = comissaoPercentualPorUsuario.get(m.usuarioId) ?? 0;
      const comissaoSobreReceita = Math.round(receitaDele * (comissaoPercentual / 100) * 100) / 100;

      return {
        ...m,
        // Calls realizadas creditadas ao SDR original (bate com o bônus).
        reunioesRealizadas: usarSdrOriginal ? realizadasNoPeriodo.length : m.reunioesRealizadas,
        vendas: vendasDeleQtd,
        receita: receitaDele,
        faturamento: faturamentoDele,
        // Só conta contra o SDR reunião cuja data JÁ PASSOU (reunioesDevidas)
        // — reunião marcada pro futuro ainda não teve chance de acontecer,
        // não é no-show. Antes dividia por reunioesMarcadas (que inclui
        // futuro), o que fazia o % de no-show parecer bem pior do que era.
        noShowPercentual,
        callsQualificadas: realizadas.filter((r) => r.qualificada || r.venda).length,
        callsNaoQualificadas: realizadas.filter((r) => !r.qualificada && !r.venda).length,
        callsDeVenda: realizadas.filter((r) => r.venda).length,
        callsQualificadasSemana: realizadas.filter((r) => (r.qualificada || r.venda) && !r.noFimDeSemana).length,
        callsQualificadasFimDeSemana: realizadas.filter((r) => (r.qualificada || r.venda) && r.noFimDeSemana).length,
        callsFimDeSemana: callsMarcadasNoFimDeSemana,
        travadoPorNoShow,
        bonusPorCallRealizada,
        bonusFimDeSemana,
        bonusPorVenda,
        bonusPorVendaSemana,
        bonusPorVendaFimDeSemana,
        vendasSemana: nVendasSemana,
        vendasFimDeSemana: nVendasFimDeSemana,
        bonusPorFaturamento,
        comissaoPercentual,
        comissaoSobreReceita,
        totalBonus:
          bonusPorCallRealizada + bonusFimDeSemana + bonusPorVenda + bonusPorFaturamento + comissaoSobreReceita,
        diasReposicao: [...(diasReposicaoPorUsuario.get(m.usuarioId) ?? [])]
          .filter((dia) => {
            const meioDia = new Date(`${dia}T12:00:00-03:00`);
            return meioDia >= inicio && meioDia < fim;
          })
          .sort()
          .map((dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`),
      };
    })
  );

  // Só aparece na tela quem é SDR, ou quem (como o admin/Closer) teve alguma
  // call creditada no período — o Samuel não precisa aparecer na lista
  // quando todas as calls foram da Julia.
  return usarSdrOriginal
    ? bonusPorUsuario.filter(
        (b) => funcaoPorUsuario.get(b.usuarioId) === "sdr" || b.callsQualificadas + b.callsNaoQualificadas > 0
      )
    : bonusPorUsuario;
}

export type ResumoMes = {
  mes: number;
  metaReceita: number | null;
  faturamento: number;
  receita: number;
};

// Visão do ano inteiro, mês a mês — meta, faturamento e receita. Meses que
// já têm lead de verdade no CRM (a partir de quando começou a ser usado)
// são calculados ao vivo, somando os leads vendidos daquele mês. Meses de
// antes disso (só existiam na planilha) usam o resultado real que foi
// registrado à mão em `metas_mensais.faturamento_real`/`receita_real`.
export async function calcularResumoAno(
  supabase: SupabaseServerClient,
  orgId: string,
  ano: number
): Promise<ResumoMes[]> {
  const { data: metas } = await supabase
    .from("metas_mensais")
    .select("mes, meta_receita, faturamento_real, receita_real")
    .eq("org_id", orgId)
    .eq("ano", ano);

  const metaPorMes = new Map<
    number,
    { meta_receita: number | null; faturamento_real: number | null; receita_real: number | null }
  >();
  for (const linha of metas ?? []) {
    metaPorMes.set(linha.mes, linha);
  }

  // Meses que ainda não têm valor "fechado" guardado precisam ser somados na
  // hora. Antes era um mês depois do outro (12 idas ao banco em fila, a cada
  // vez que se trocava o filtro da Visão geral). Agora são 2 consultas pro
  // ano inteiro e a soma por mês é feita aqui, com as MESMAS fronteiras de
  // mês de antes (início inclusive, fim exclusivo) — o resultado é idêntico.
  const limites = Array.from({ length: 12 }, (_, i) => ({
    inicio: new Date(ano, i, 1).getTime(),
    fim: new Date(ano, i + 1, 1).getTime(),
  }));
  const precisaSomar = (mes: number) => {
    const registro = metaPorMes.get(mes);
    return !(registro && (registro.faturamento_real !== null || registro.receita_real !== null));
  };
  const mesesParaSomar = Array.from({ length: 12 }, (_, i) => i + 1).filter(precisaSomar);

  const faturamentoPorMes = new Array<number>(12).fill(0);
  const receitaPorMes = new Array<number>(12).fill(0);

  if (mesesParaSomar.length > 0) {
    const inicioAno = new Date(ano, 0, 1);
    const fimAno = new Date(ano + 1, 0, 1);
    const [{ data: vendas }, { data: recebimentos }, vendasExtrasAno] = await Promise.all([
      buscarTodas<{ valor_venda: number | string | null; vendido_em: string }>((de, ate) =>
        supabase
          .from("leads")
          .select("valor_venda, vendido_em")
          .eq("org_id", orgId)
          .eq("status", "vendido")
          .is("arquivado_em", null)
          .gte("vendido_em", inicioAno.toISOString())
          .lt("vendido_em", fimAno.toISOString())
          .order("vendido_em")
          .order("id")
          .range(de, ate) as unknown as PromiseLike<{
          data: { valor_venda: number | string | null; vendido_em: string }[] | null;
          error: unknown;
        }>
      ),
      buscarTodas<{ valor: number | string; recebido_em: string }>((de, ate) =>
        supabase
          .from("venda_recebimentos")
          .select("valor, recebido_em, leads!inner(status, arquivado_em)")
          .eq("org_id", orgId)
          .is("excluido_em", null)
          .eq("leads.status", "vendido")
          .is("leads.arquivado_em", null)
          .gte("recebido_em", inicioAno.toISOString())
          .lt("recebido_em", fimAno.toISOString())
          .order("recebido_em")
          .order("id")
          .range(de, ate) as unknown as PromiseLike<{
          data: { valor: number | string; recebido_em: string }[] | null;
          error: unknown;
        }>
      ),
      vendasExtrasDaOrg(supabase, orgId, inicioAno.toISOString(), fimAno.toISOString()),
    ]);

    const achaMes = (instante: number) => limites.findIndex((l) => instante >= l.inicio && instante < l.fim);
    for (const v of vendas) {
      const i = achaMes(new Date(v.vendido_em).getTime());
      if (i >= 0) faturamentoPorMes[i] += Number(v.valor_venda ?? 0);
    }
    for (const v of vendasExtrasAno) {
      const i = achaMes(new Date(v.vendido_em).getTime());
      if (i >= 0) faturamentoPorMes[i] += v.valor_venda;
    }
    for (const r of recebimentos) {
      const i = achaMes(new Date(r.recebido_em).getTime());
      if (i >= 0) receitaPorMes[i] += Number(r.valor);
    }
  }

  const resultado: ResumoMes[] = [];
  for (let mes = 1; mes <= 12; mes++) {
    const registro = metaPorMes.get(mes);
    const metaReceita = registro?.meta_receita != null ? Number(registro.meta_receita) : null;

    if (!precisaSomar(mes)) {
      resultado.push({
        mes,
        metaReceita,
        faturamento: Number(registro!.faturamento_real ?? 0),
        receita: Number(registro!.receita_real ?? 0),
      });
      continue;
    }

    resultado.push({ mes, metaReceita, faturamento: faturamentoPorMes[mes - 1], receita: receitaPorMes[mes - 1] });
  }

  return resultado;
}


// Inove Gôndolas (Samuel, 06/11/26): a "Evolução comercial" da Visão geral é de
// LEADS ENVIADOS PRO ELTON, mês a mês, com quem enviou cada um. Mesma regra do
// ranking: entrada no nível 3, lead contado uma vez por mês, sem lead excluído.
export type EnviadosMes = {
  mes: number;
  total: number;
  porUsuario: { usuarioId: string; nome: string; quantidade: number }[];
};

export async function calcularEnviadosPorMes(
  supabase: SupabaseServerClient,
  orgId: string,
  ano: number
): Promise<EnviadosMes[]> {
  type Linha = { lead_id: string; usuario_id: string | null; ocorreu_em: string };
  const inicioAno = new Date(`${ano}-01-01T00:00:00-03:00`);
  const fimAno = new Date(`${ano + 1}-01-01T00:00:00-03:00`);
  const [{ data }, { data: usuarios }] = await Promise.all([
    buscarTodas<Linha>((de, ate) =>
      supabase
        .from("nivel_historico")
        .select("lead_id, usuario_id, ocorreu_em, leads!inner(arquivado_em)")
        .eq("org_id", orgId)
        .eq("para_ordem", 3)
        .neq("de_ordem", 3)
        .is("leads.arquivado_em", null)
        .gte("ocorreu_em", inicioAno.toISOString())
        .lt("ocorreu_em", fimAno.toISOString())
        .order("id")
        .range(de, ate) as unknown as PromiseLike<{ data: Linha[] | null; error: unknown }>
    ),
    supabase.from("usuarios").select("id, nome").eq("org_id", orgId),
  ]);
  const nomes = new Map((usuarios ?? []).map((u) => [u.id as string, u.nome as string]));

  // Mês no fuso do Brasil (UTC-3), sem depender do fuso do servidor.
  const mesDe = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600 * 1000).getUTCMonth() + 1;
  const vistos = new Set<string>();
  const contagem = Array.from({ length: 12 }, () => new Map<string, number>());
  const totais = new Array<number>(12).fill(0);
  for (const linha of data ?? []) {
    const mes = mesDe(linha.ocorreu_em);
    const chave = `${mes}:${linha.lead_id}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    totais[mes - 1] += 1;
    if (linha.usuario_id) {
      contagem[mes - 1].set(linha.usuario_id, (contagem[mes - 1].get(linha.usuario_id) ?? 0) + 1);
    }
  }

  return Array.from({ length: 12 }, (_, i) => ({
    mes: i + 1,
    total: totais[i],
    porUsuario: [...contagem[i].entries()]
      .map(([usuarioId, quantidade]) => ({ usuarioId, nome: nomes.get(usuarioId) ?? "—", quantidade }))
      .sort((a, b) => b.quantidade - a.quantidade),
  }));
}

// Conversão por SAFRA DENTRO DO PERÍODO (Samuel, 15/10/26): das calls com
// pitch do período, quantos leads viraram venda DENTRO desse mesmo período.
// Venda de call de um período anterior não entra (não infla) e um período já
// fechado nunca muda depois. Conta leads (um lead com duas calls entra uma
// vez só).
export async function calcularSafraVendas(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<{ comPitch: number; vendidos: number }> {
  const { data } = await supabase
    .from("reunioes")
    .select("lead_id, leads!inner(arquivado_em, status, proposta_valor, vendido_em)")
    .eq("org_id", orgId)
    .eq("status", "realizada")
    .is("leads.arquivado_em", null)
    .gte("agendada_para", inicio.toISOString())
    .lt("agendada_para", fim.toISOString());

  type LeadSafra = { status: string; proposta_valor: number | null; vendido_em: string | null };
  const leads = new Map<string, LeadSafra>();
  for (const r of data ?? []) {
    const lead = r.leads as unknown as LeadSafra;
    // Só call com pitch de verdade: lead com proposta registrada ou já vendido.
    if (lead.proposta_valor != null || lead.status === "vendido") leads.set(r.lead_id, lead);
  }
  const lista = [...leads.values()];
  const vendidosNoPeriodo = lista.filter(
    (l) =>
      l.status === "vendido" &&
      l.vendido_em !== null &&
      new Date(l.vendido_em) >= inicio &&
      new Date(l.vendido_em) < fim
  );
  return { comPitch: lista.length, vendidos: vendidosNoPeriodo.length };
}


// Quantos LEADS DIFERENTES receberam ligação no período (Samuel, 18/11/26 — painel
// "Ligações" da Visão geral). Ignora ligação apagada e de lead arquivado, como o resto.
export async function contarLeadsDiferentesLigados(
  supabase: SupabaseServerClient,
  orgId: string,
  inicio: Date,
  fim: Date
): Promise<number> {
  const { data } = await buscarTodas<{ lead_id: string }>((de, ate) =>
    supabase
      .from("interacoes")
      .select("lead_id, leads!inner(arquivado_em)")
      .eq("org_id", orgId)
      .eq("tipo", "ligacao")
      .is("excluido_em", null)
      .is("leads.arquivado_em", null)
      .gte("ocorreu_em", inicio.toISOString())
      .lt("ocorreu_em", fim.toISOString())
      .order("id")
      .range(de, ate)
  );
  return new Set(data.map((l) => l.lead_id)).size;
}

// Soma as métricas de vários corretores (filtro por equipe/gerente na Visão geral,
// Samuel 08/12/26). Contagens somam; taxas e ticket são recalculados em cima da soma,
// do mesmo jeito que o cálculo de cada pessoa.
export function somarMetricas(lista: Metricas[], diasUteis: number): Metricas {
  const soma = (pegar: (m: Metricas) => number) => lista.reduce((t, m) => t + pegar(m), 0);
  const leads = soma((m) => m.leadsTrabalhados);
  const marcadas = soma((m) => m.reunioesMarcadas);
  const realizadas = soma((m) => m.reunioesRealizadas);
  const devidas = soma((m) => m.reunioesDevidas);
  const comPitch = soma((m) => m.reunioesComPitch);
  const vendas = soma((m) => m.vendas);
  const faturamento = soma((m) => m.faturamento);
  return {
    leadsTrabalhados: leads,
    leadsTrabalhadosDeclarados: soma((m) => m.leadsTrabalhadosDeclarados),
    ligacoes: soma((m) => m.ligacoes),
    ligacoesAtendidas: soma((m) => m.ligacoesAtendidas),
    reunioesMarcadas: marcadas,
    reunioesMarcadasLeadNovo: soma((m) => m.reunioesMarcadasLeadNovo),
    reunioesReagendadas: soma((m) => m.reunioesReagendadas),
    reunioesRealizadas: realizadas,
    reunioesComPitch: comPitch,
    reunioesDevidas: devidas,
    propostas: soma((m) => m.propostas),
    noShow: soma((m) => m.noShow),
    vendas,
    receita: soma((m) => m.receita),
    faturamento,
    ticketMedio: vendas > 0 ? faturamento / vendas : null,
    taxaAgendamento: leads > 0 ? marcadas / leads : null,
    taxaComparecimento: devidas > 0 ? realizadas / devidas : null,
    taxaVenda: comPitch > 0 ? vendas / comPitch : null,
    diasUteis,
  };
}
