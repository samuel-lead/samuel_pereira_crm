import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { BarraFixaKanban } from "@/components/barra-fixa-kanban";
import { KanbanBoard } from "@/components/kanban-board";
import { ProximosContatosLista } from "@/components/proximos-contatos-lista";
import { FiltrosLeads } from "@/components/filtros-leads";
import { BuscaLeads } from "@/components/busca-leads";
import { MetaReceitaWidget } from "@/components/meta-receita-widget";
import { MinhaMetaVgv } from "@/components/minha-meta-vgv";
import { BaseDropzone } from "@/components/base-dropzone";
import { MetricasColapsaveis } from "@/components/metricas-colapsaveis";
import { FiltrosColapsaveis } from "@/components/filtros-colapsaveis";
import { StatCell } from "@/components/stat-cell";
import { CartaoVendas } from "@/components/cartao-vendas";
import Link from "next/link";
import { anexarUltimaAtividade } from "@/lib/leads/atividade";
import { aplicarBuscaLead } from "@/lib/busca-leads";
import { buscarTodas } from "@/lib/supabase/paginar";
import { diasUteisDesde, inicioDoDia, UM_DIA_MS } from "@/lib/datas";
import { RepescagemFutura, ehImobiliario, funilGondolas, noShowEmVendas } from "@/lib/terminologia";
import {
  buscarMetaReceitaMes,
  buscarMinhaMetaVgv,
  calcularMeuVgv,
  buscarUltimaVenda,
  calcularReceitaOrg,
  calcularFaturamentoOrg,
  calcularVendasHoje,
  inicioDoMes,
} from "@/lib/metricas";
import {
  niveisVendasDaOrg,
  colunasVendasDaOrg,
  niveisReativacaoDaOrg,
  NIVEL_OPORTUNIDADE_FUTURA,
  ORDEM_OPORTUNIDADE_FUTURA,
  numerarNiveis,
  type NivelResumo, ordenarNiveisDoFunil } from "@/lib/niveis";

const NIVEL_OPORTUNIDADES = 8;
const NIVEL_REUNIAO_MARCADA = 4;

function formatarMoeda(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarTempoDecorrido(dataISO: string) {
  const diffMs = Date.now() - new Date(dataISO).getTime();
  const minutos = Math.floor(diffMs / 60_000);
  const horas = Math.floor(minutos / 60);
  const dias = Math.floor(horas / 24);

  if (dias > 0) return `há ${dias} dia${dias === 1 ? "" : "s"}`;
  if (horas > 0) return `há ${horas} hora${horas === 1 ? "" : "s"}`;
  if (minutos > 0) return `há ${minutos} minuto${minutos === 1 ? "" : "s"}`;
  return "agora mesmo";
}


type LeadResumo = {
  id: string;
  nome: string;
  telefone_e164: string | null;
  telefone2_e164?: string | null;
  telefone2_nome?: string | null;
  instagram: string | null;
  origem: string | null;
  nivel_ordem: number;
  declarado_em: string;
  entrou_nivel_em: string;
  status: string;
  responsavel_id: string | null;
  usuario_id?: string | null;
  oportunidade_futura: boolean;
  reativado_da_base_em: string | null;
  reativado_origem: string | null;
  farming_origem?: boolean | null;
  funil?: string | null;
  valor_venda: number | null;
  proposta_valor: number | null;
  proximo_follow_em: string | null;
  reuniao_agendada_para?: string | null;
  isca_respostas: { nivel_qualificacao: string | null }[] | null;
  qualificacao_formulario: string | null;
  atendimento_rapido: boolean;
  anuncio_info: { utm_source?: string; utm_medium?: string; utm_campaign?: string; utm_content?: string; utm_term?: string; ad_id?: string } | null;
  primeiro_contato_em: string | null;
  jaTeveReuniao?: boolean;
  naoQualificado?: boolean;
  // Só existe no público imobiliário — vem do leads.imovel_id.
  imovel: { titulo: string; foto_url: string | null } | null;
};

export default async function VendasPage({
  searchParams,
}: {
  searchParams: Promise<{
    usuario?: string;
    origem?: string;
    busca?: string;
    parado?: string;
    contato?: string;
    imovel?: string;
  }>;
}) {
  const {
    usuario: usuarioFiltro,
    origem: origemFiltro,
    busca: buscaFiltro,
    parado: paradoFiltro,
    contato: contatoFiltro,
    imovel: imovelFiltroBruto,
  } = await searchParams;
  const supabase = await createClient();
  const { user, usuario: usuarioAtual } = await usuarioAutenticado();
  // Filtro por imóvel/empreendimento: só existe no imobiliário.
  const ehImob = ehImobiliario(usuarioAtual?.publico_org ?? "mentoria");
  const imovelFiltro = ehImob ? imovelFiltroBruto : undefined;

  // Em pedaços de 1000 (o Supabase corta em 1000 linhas por consulta, calado).
  const montarConsulta = (de: number, ate: number) => {
    let consulta = supabase
      .from("leads")
      .select(
        "id, nome, telefone_e164, telefone2_e164, telefone2_nome, instagram, foto_url, origem, nivel_ordem, declarado_em, entrou_nivel_em, status, responsavel_id, sdr_abordagem_id, usuario_id, oportunidade_futura, reativado_da_base_em, reativado_origem, farming_origem, funil, valor_venda, proposta_valor, proximo_follow_em, qualificacao_formulario, atendimento_rapido, primeiro_contato_em, anuncio_info, isca_respostas(nivel_qualificacao), imovel:imoveis(titulo, foto_url)"
      )
      .is("arquivado_em", null)
      .neq("status", "vendido")
      .in("nivel_ordem", niveisVendasDaOrg(usuarioAtual?.publico_org ?? "mentoria"));

    if (usuarioFiltro) {
      // Samuel (10/11/26): filtrar por um SDR também mostra os leads que ELE
      // abordou e passou pra outro SDR (sdr_abordagem_id), não só os que estão
      // com ele agora. O id vai direto no filtro, então só aceita formato de id.
      consulta = /^[0-9a-f-]{36}$/i.test(usuarioFiltro)
        ? consulta.or(`responsavel_id.eq.${usuarioFiltro},sdr_abordagem_id.eq.${usuarioFiltro}`)
        : consulta.eq("responsavel_id", usuarioFiltro);
    }
    if (origemFiltro) {
      consulta = consulta.eq("origem", origemFiltro);
    }
    if (imovelFiltro) {
      consulta = consulta.eq("imovel_id", imovelFiltro);
    }
    if (buscaFiltro) {
      consulta = aplicarBuscaLead(consulta, buscaFiltro);
    }

    return consulta
      .order("entrou_nivel_em", { ascending: false })
      .order("id")
      .range(de, ate);
  };

  const [
    { data: niveisData },
    { data: leadsData },
    { data: usuariosData },
    { data: origensData },
    { data: imoveisData },
  ] = await Promise.all([
    supabase.from("niveis").select("ordem, nome, numerado, destacado").order("ordem"),
    buscarTodas(montarConsulta),
    supabase.from("usuarios").select("id, nome, foto_url, funcao, papel").order("nome"),
    buscarTodas<{ origem: string | null }>((de, ate) =>
      supabase
        .from("leads")
        .select("origem")
        .is("arquivado_em", null)
        .neq("status", "vendido")
        .in("nivel_ordem", niveisVendasDaOrg(usuarioAtual?.publico_org ?? "mentoria"))
        .not("origem", "is", null)
        .order("id")
        .range(de, ate)
    ),
    ehImob
      ? supabase.from("imoveis").select("id, titulo").is("arquivado_em", null).order("titulo")
      : Promise.resolve({ data: null }),
  ]);
  const imoveisFiltro = ((imoveisData ?? []) as { id: string; titulo: string }[]).map((i) => ({
    id: i.id,
    nome: i.titulo,
  }));

  const origens = Array.from(
    new Set((origensData ?? []).map((lead) => lead.origem as string))
  ).sort();

  const publicoOrg = usuarioAtual?.publico_org ?? "mentoria";
  const todosNiveis = ordenarNiveisDoFunil((niveisData ?? []) as NivelResumo[]);
  const numerosVisiveis = numerarNiveis(todosNiveis);
  const niveis = [
    // Na ordem da lista da empresa (na Inove a Proposta enviada vem antes da Negociação).
    ...colunasVendasDaOrg(publicoOrg).flatMap((ordem) => todosNiveis.filter((nivel) => nivel.ordem === ordem)),
    // Inove Gôndolas não tem Oportunidades nem Repescagem futura (Samuel, 04/11/26).
    ...(funilGondolas(publicoOrg)
      ? []
      : [{ ...NIVEL_OPORTUNIDADE_FUTURA, nome: RepescagemFutura(publicoOrg) }]),
  ];
  const niveisReativacao = todosNiveis.filter((nivel) => niveisReativacaoDaOrg(publicoOrg).includes(nivel.ordem));
  const leads = (leadsData ?? []) as unknown as LeadResumo[];
  const souAdmin = usuarioAtual?.papel === "admin";
  const usuarios = usuariosData ?? [];

  const leadsComProposta = leads.filter(
    (lead) =>
      lead.proposta_valor != null &&
      (lead.nivel_ordem === 7 || lead.nivel_ordem === 8) &&
      !lead.oportunidade_futura
  );
  const totalPropostas = leadsComProposta.reduce(
    (soma, lead) => soma + Number(lead.proposta_valor),
    0
  );

  const agora = new Date();
  const inicioHoje = inicioDoDia(agora);
  const amanha = new Date(inicioHoje.getTime() + UM_DIA_MS);
  const inicioMes = inicioDoMes(agora);

  const orgId = usuarioAtual?.org_id ?? null;

  const leadIds = leads.map((lead) => lead.id);

  // anexarUltimaAtividade entra nesse MESMO Promise.all (antes rodava
  // depois, sequencial — mais uma ida-e-volta inteira só pra isso, sem
  // motivo, já que não depende de nada das outras consultas aqui). Menos
  // uma "onda" de rede por navegação nessa página.
  // Meta pessoal de VGV (Samuel, 11/12/26): só no imobiliário; corre junto com o resto.
  const minhaMetaVgvP =
    user && ehImobiliario(publicoOrg)
      ? Promise.all([
          buscarMinhaMetaVgv(supabase, user.id, inicioMes.getUTCFullYear(), inicioMes.getUTCMonth() + 1),
          calcularMeuVgv(supabase, user.id, inicioMes, amanha),
        ])
      : Promise.resolve(null);

  const [
    [receitaOrgMes, metaReceita, vendasHoje, ultimaVenda, vendasMes],
    { data: reunioesMarcadasData },
    { data: todasReunioesData },
    leadsComAtividadeBase,
    minhaMetaVgv,
  ] = await Promise.all([
      orgId
        ? Promise.all([
            ehImobiliario(publicoOrg)
              ? calcularFaturamentoOrg(supabase, orgId, inicioMes, amanha)
              : calcularReceitaOrg(supabase, orgId, inicioMes, amanha),
            buscarMetaReceitaMes(supabase, orgId, inicioMes.getUTCFullYear(), inicioMes.getUTCMonth() + 1),
            calcularVendasHoje(supabase, orgId, inicioHoje, amanha),
            buscarUltimaVenda(supabase, orgId),
            // Mesma função de "vendas hoje", só que passando o início do mês
            // em vez de hoje — ela já é genérica por período.
            calcularVendasHoje(supabase, orgId, inicioMes, amanha),
          ])
        : Promise.resolve([null, null, null, null, null] as const),
      leadIds.length
        ? supabase
            .from("reunioes")
            .select("lead_id, agendada_para")
            .in("lead_id", leadIds)
            .eq("status", "marcada")
            .order("marcada_em", { ascending: false })
        : Promise.resolve({ data: [] as { lead_id: string; agendada_para: string }[] }),
      // Todas as reuniões já registradas (não só as "marcada" de agora) —
      // usado pelo "Mover para..." do celular, mesma trava do menu Nível
      // dentro do card (ver nivelDeveApareceNoMenu).
      leadIds.length
        ? supabase.from("reunioes").select("lead_id, status, agendada_para, qualificada").in("lead_id", leadIds)
        : Promise.resolve({
            data: [] as { lead_id: string; status: string; agendada_para: string; qualificada: boolean }[],
          }),
      anexarUltimaAtividade(supabase, leads),
      minhaMetaVgvP,
    ]);

  // Um lead pode ter mais de uma reunião "marcada" ao longo do tempo (ex.:
  // remarcações) — pega só a mais recente pra mostrar no card.
  const reuniaoAgendadaPorLead = new Map<string, string>();
  for (const reuniao of reunioesMarcadasData ?? []) {
    if (!reuniaoAgendadaPorLead.has(reuniao.lead_id)) {
      reuniaoAgendadaPorLead.set(reuniao.lead_id, reuniao.agendada_para);
    }
  }

  const leadsComReuniaoRegistrada = new Set((todasReunioesData ?? []).map((r) => r.lead_id));

  // Samuel pediu (22/10/26): o card mostra "Lead não qualificado" quando a
  // reunião realizada MAIS RECENTE do lead foi marcada assim (mesma regra do
  // aviso no topo do card aberto). Imobiliário não tem essa pergunta.
  const ultimaRealizadaPorLead = new Map<string, { agendada_para: string; qualificada: boolean }>();
  for (const r of todasReunioesData ?? []) {
    if (r.status !== "realizada") continue;
    const atual = ultimaRealizadaPorLead.get(r.lead_id);
    if (!atual || new Date(r.agendada_para) > new Date(atual.agendada_para)) {
      ultimaRealizadaPorLead.set(r.lead_id, r);
    }
  }

  const atividadePorLead = new Map(
    leadsComAtividadeBase.map((lead) => [lead.id, lead.ultima_atividade_em])
  );
  // Visita "marcada" que já passou da data (o lead sumiu ou avisou) — o
  // botão "Reagendar visita" do No-show pergunta o que aconteceu (mesma conta
  // do Pré-vendas, ver consultaReuniaoAnteriorPendente em pagina-de-leads.tsx).
  const leadsComReuniaoPendente = new Set(
    (reunioesMarcadasData ?? [])
      .filter((r) => new Date(r.agendada_para).getTime() < Date.now())
      .map((r) => r.lead_id)
  );
  const leadsComAtividade = leads.map((lead) => ({
    ...lead,
    temReuniaoAnteriorPendente: leadsComReuniaoPendente.has(lead.id),
    reuniao_agendada_para: reuniaoAgendadaPorLead.get(lead.id) ?? null,
    nivelQualificacao: lead.isca_respostas?.[0]?.nivel_qualificacao ?? lead.qualificacao_formulario ?? null,
    jaTeveReuniao: leadsComReuniaoRegistrada.has(lead.id),
    naoQualificado:
      !ehImobiliario(publicoOrg) &&
      !lead.oportunidade_futura &&
      ultimaRealizadaPorLead.get(lead.id)?.qualificada === false,
    ultima_atividade_em: atividadePorLead.get(lead.id) ?? lead.entrou_nivel_em,
  }));

  // Mesmo critério do selo vermelho "Xd parado" de cada card, igual em
  // Pré-vendas. Lead com próximo contato marcado ou com reunião marcada
  // não conta ENQUANTO a data não chegou — já tem o próximo passo
  // combinado. Assim que a data passa sem ninguém ter mexido (reunião
  // "esquecida", sem resultado registrado), volta a contar como parado.
  // "Repescagem futura de ICP" nunca conta, não precisa de data marcada.
  // Além do "parado" (1 dia útil sem atividade), conta também como
  // "atrasado" quem tem próximo contato ou reunião com data já vencida —
  // não precisa esperar o dia útil passar pra saber que travou.
  function ehParado(lead: (typeof leadsComAtividade)[number]) {
    const proximoContatoPendente =
      !!lead.proximo_follow_em && new Date(lead.proximo_follow_em).getTime() > Date.now();
    const contatoAtrasado =
      !!lead.proximo_follow_em && new Date(lead.proximo_follow_em).getTime() < Date.now();
    const reuniaoMarcadaPendente =
      !!lead.reuniao_agendada_para && new Date(lead.reuniao_agendada_para).getTime() > Date.now();
    const reuniaoAtrasada =
      !!lead.reuniao_agendada_para && new Date(lead.reuniao_agendada_para).getTime() < Date.now();
    const parado =
      diasUteisDesde(lead.ultima_atividade_em) >= 1 &&
      !proximoContatoPendente &&
      !reuniaoMarcadaPendente &&
      !lead.oportunidade_futura;
    return parado || contatoAtrasado || reuniaoAtrasada;
  }

  const leadsParados = leadsComAtividade.filter(ehParado).length;

  // Clicar no selo "X leads parados" filtra o quadro inteiro pra mostrar só
  // eles — sem precisar abrir cada coluna procurando.
  const mostrarSoParados = paradoFiltro === "1";
  const leadsExibidos = mostrarSoParados
    ? leadsComAtividade.filter(ehParado)
    : leadsComAtividade;

  const leadsPorNivel: Record<number, typeof leadsComAtividade> = {};
  for (const lead of leadsExibidos) {
    // "Oportunidades futuras" é uma divisão visual dentro do nível 7, não
    // um nível separado — separa aqui na hora de montar as colunas.
    const chave =
      lead.nivel_ordem === NIVEL_OPORTUNIDADES && lead.oportunidade_futura
        ? ORDEM_OPORTUNIDADE_FUTURA
        : lead.nivel_ordem;
    const lista = leadsPorNivel[chave] ?? [];
    lista.push(lead);
    leadsPorNivel[chave] = lista;
  }

  // "Reunião marcada" fica ordenada pela reunião mais próxima primeiro —
  // é o que precisa de atenção agora, não quem entrou na coluna por
  // último (Samuel pediu essa ordem específica).
  if (leadsPorNivel[NIVEL_REUNIAO_MARCADA]) {
    leadsPorNivel[NIVEL_REUNIAO_MARCADA] = [...leadsPorNivel[NIVEL_REUNIAO_MARCADA]].sort((a, b) => {
      if (!a.reuniao_agendada_para) return 1;
      if (!b.reuniao_agendada_para) return -1;
      return new Date(a.reuniao_agendada_para).getTime() - new Date(b.reuniao_agendada_para).getTime();
    });
  }

  // Leads com próximo contato marcado — modo à parte do Kanban por nível:
  // troca as colunas por uma lista só, dividida em "hoje" e "futuros".
  const leadsComProximoContato = leadsComAtividade.filter((lead) => !!lead.proximo_follow_em);
  const mostrarSoContato = contatoFiltro === "1";

  const parametrosFiltro = new URLSearchParams();
  if (usuarioFiltro) parametrosFiltro.set("usuario", usuarioFiltro);
  if (origemFiltro) parametrosFiltro.set("origem", origemFiltro);
  if (imovelFiltro) parametrosFiltro.set("imovel", imovelFiltro);
  if (buscaFiltro) parametrosFiltro.set("busca", buscaFiltro);
  const parametrosSemParado = parametrosFiltro.toString();
  parametrosFiltro.set("parado", "1");
  const parametrosComParado = parametrosFiltro.toString();
  const hrefLigarParado = `/reunioes${parametrosComParado ? `?${parametrosComParado}` : ""}`;
  const hrefTirarParado = `/reunioes${parametrosSemParado ? `?${parametrosSemParado}` : ""}`;

  const parametrosParaContato = new URLSearchParams();
  if (usuarioFiltro) parametrosParaContato.set("usuario", usuarioFiltro);
  if (origemFiltro) parametrosParaContato.set("origem", origemFiltro);
  if (imovelFiltro) parametrosParaContato.set("imovel", imovelFiltro);
  if (buscaFiltro) parametrosParaContato.set("busca", buscaFiltro);
  parametrosParaContato.set("contato", "1");
  const hrefLigarContato = `/reunioes?${parametrosParaContato.toString()}`;
  const hrefTirarContato = `/reunioes${parametrosSemParado ? `?${parametrosSemParado}` : ""}`;

  return (
    <>
      <BarraFixaKanban>
        <PageHeader
          titulo="Gestão de vendas"
          acao={
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
              <BuscaLeads />
              <FiltrosColapsaveis>
                <FiltrosLeads
                  usuarios={usuarios}
                  origens={origens}
                  usuarioInicial={usuarioFiltro}
                  origemInicial={origemFiltro}
                  imoveis={ehImob ? imoveisFiltro : undefined}
                  imovelInicial={imovelFiltro}
                  baseHref="/reunioes"
                />
              </FiltrosColapsaveis>
            </div>
          }
        />

        <MetricasColapsaveis>
        <div className="space-y-2.5 border-b border-neutral-200 px-6 py-4">
          <div className="flex flex-wrap items-stretch gap-3">
            <div className="flex flex-1 flex-wrap divide-x divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
              <StatCell
                label={mostrarSoParados ? "Leads parados/atrasados" : "Leads em vendas"}
                value={mostrarSoParados ? leadsExibidos.length : leads.length}
                sub={
                  mostrarSoParados ? (
                    <Link href={hrefTirarParado} className="font-medium text-red-600 hover:underline">
                      Ver todos ✕
                    </Link>
                  ) : (
                    leadsParados > 0 && (
                      <Link
                        href={hrefLigarParado}
                        title="Clique pra ver só os leads parados ou atrasados"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:underline"
                      >
                        <span className="relative flex h-2.5 w-2.5">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-90 [animation-duration:0.8s]" />
                          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-600" />
                        </span>
                        {leadsParados} parado{leadsParados === 1 ? "" : "s"}/atrasado
                        {leadsParados === 1 ? "" : "s"}
                      </Link>
                    )
                  )
                }
              />
              {vendasHoje !== null && vendasHoje.vendas > 0 && (
                <CartaoVendas
                  label="Vendas hoje"
                  vendas={vendasHoje.vendas}
                  faturamento={vendasHoje.faturamento}
                  receita={vendasHoje.receita}
                  publicoOrg={publicoOrg}
                />
              )}
              {vendasMes !== null && (
                <CartaoVendas
                  label="Vendas no mês"
                  vendas={vendasMes.vendas}
                  faturamento={vendasMes.faturamento}
                  receita={vendasMes.receita}
                  publicoOrg={publicoOrg}
                />
              )}
              <StatCell
                label="Propostas em aberto"
                value={leadsComProposta.length}
                sub={leadsComProposta.length > 0 ? formatarMoeda(totalPropostas) : undefined}
              />
              {ultimaVenda !== null && (
                <StatCell label="Última venda" value={formatarTempoDecorrido(ultimaVenda)} />
              )}
            </div>

            {/* Inove Gôndolas (Samuel, 06/11/26): sem meta de receita. */}
            {/* Imobiliário: aqui cada corretor vê a SUA meta de VGV; a da equipe fica na Visão geral. */}
            {minhaMetaVgv ? (
              <MinhaMetaVgv compacta meta={minhaMetaVgv[0]} vgvAtual={minhaMetaVgv[1]} />
            ) : receitaOrgMes !== null && !funilGondolas(publicoOrg) && (
              <MetaReceitaWidget
                metaReceita={metaReceita}
                compacta
                receitaAtual={receitaOrgMes}
                podeEditar={souAdmin}
                publicoOrg={publicoOrg}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-1 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              {(leadsComProximoContato.length > 0 || mostrarSoContato) &&
                (mostrarSoContato ? (
                  <Link href={hrefTirarContato} className="font-medium text-teal-600 hover:underline">
                    Ver todos ✕
                  </Link>
                ) : (
                  <Link
                    href={hrefLigarContato}
                    title="Clique pra ver só os leads com próximo contato marcado"
                    className="inline-flex items-center gap-1.5 font-medium text-teal-600 hover:underline"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-teal-500" />
                    {leadsComProximoContato.length} com próximo contato
                  </Link>
                ))}
            </div>

            {receitaOrgMes !== null && (
              <div className="w-96">
                <BaseDropzone publicoOrg={publicoOrg} />
              </div>
            )}
          </div>
        </div>
        </MetricasColapsaveis>
      </BarraFixaKanban>

      <main className="flex flex-col px-4 py-4 md:h-[calc(100vh-var(--kanban-barra-altura,0px))] md:overflow-hidden md:px-6 md:py-6">
        {mostrarSoContato ? (
          <ProximosContatosLista leads={leadsComProximoContato} usuarios={usuarios} />
        ) : (
          <KanbanBoard
            niveis={niveis}
            todosNiveis={todosNiveis}
            leadsPorNivel={leadsPorNivel}
            souAdmin={souAdmin}
            usuarioAtualId={user?.id ?? null}
            usuarios={usuarios}
            niveisReativacao={niveisReativacao}
            mostrarValor
            numerosVisiveis={numerosVisiveis}
            publicoOrg={publicoOrg}
            permitirReagendarRapido={noShowEmVendas(publicoOrg)}
            remarcarJunto={noShowEmVendas(publicoOrg) && !ehImob}
            mostrarDiasNaFase={ehImobiliario(publicoOrg)}
          />
        )}
      </main>
    </>
  );
}
