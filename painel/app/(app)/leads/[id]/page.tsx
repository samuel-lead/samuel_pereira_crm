import { notFound } from "next/navigation";
import type { AnuncioLead } from "@/lib/iscas/anuncio";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { BotaoVoltar } from "@/components/botao-voltar";
import { RegistrarNotaForm } from "@/components/registrar-nota-form";
import { RegistrarLigacaoButton } from "@/components/registrar-ligacao-button";
import { ExcluirInteracaoButton } from "@/components/excluir-interacao-button";
import { PageHeader } from "@/components/page-header";
import { EditarLeadForm } from "@/components/editar-lead-form";
import { EditarVendaForm } from "@/components/editar-venda-form";
import { RecebimentosVenda } from "@/components/recebimentos-venda";
import { NovasVendasCliente } from "@/components/novas-vendas-cliente";
import { PropostaVendaCard } from "@/components/proposta-venda-card";
import { ORGS_VENDA_DIRETA } from "@/lib/scripts-sdr";
import { ProximoContatoForm } from "@/components/proximo-contato-form";
import { ReagendarReuniaoForm } from "@/components/reagendar-reuniao-form";
import { ExcluirLeadButton } from "@/components/excluir-lead-button";
import { ReativarLeadExcluidoButton } from "@/components/reativar-lead-excluido-button";
import { ReivindicarLeadButton } from "@/components/reivindicar-lead-button";
import { AtenderLeadAgoraCard } from "@/components/atender-lead-agora-card";
import { DiaFollowSelector } from "@/components/dia-follow-selector";
import { QualificadaReuniao } from "@/components/qualificada-reuniao";
import { AvatarUsuario } from "@/components/avatar-usuario";
import { AvatarLead } from "@/components/avatar-lead";
import { numerarNiveis, type NivelResumo, ordenarNiveisDoFunil, posicaoNoFunil, niveisVendasDaOrg } from "@/lib/niveis";
import type { PropostaConsorcio } from "@/lib/proposta-consorcio";
import { idsDaEquipeDoGerente } from "@/lib/equipes/gerente";
import {
  RespostasFormularioCard,
  NotaRespostasFormulario,
  SeloQualificacaoFormulario,
  lerNotaDeRespostas,
  type RespostasFormulario,
} from "@/components/respostas-formulario-card";
import { Reuniao, Sdr, Receita, ehImobiliario, funilGondolas, funilDiasAbordagem, usaComissaoDoVendedor } from "@/lib/terminologia";

const NIVEL_REUNIAO_MARCADA = 4;
const NIVEL_NO_SHOW = 5;
const NIVEL_REAGENDAMENTO = 6;

type Lead = {
  id: string;
  nome: string;
  telefone_e164: string | null;
  telefone2_e164?: string | null;
  telefone2_nome?: string | null;
  email: string | null;
  instagram: string | null;
  foto_url: string | null;
  origem: string | null;
  quem_indicou: string | null;
  produto: string | null;
  nivel_ordem: number;
  criterio_problema: string | null;
  criterio_urgencia: string;
  criterio_capacidade: string;
  status: string;
  valor_venda: number | null;
  receita_venda: number | null;
  vendido_em: string | null;
  declarado_em: string;
  responsavel_id: string | null;
  oportunidade_futura: boolean;
  motivo_base: string | null;
  motivo_base_detalhe: string | null;
  motivo_repescagem_futura: string | null;
  proposta_valor: number | null;
  proposta_enviada_em: string | null;
  proposta_observacao: string | null;
  proximo_follow_em: string | null;
  dia_follow: number | null;
  arquivado_em: string | null;
  imovel_id: string | null;
  unidade_id: string | null;
  imovel_captacao: boolean;
  venda_comissao_tipo: string | null;
  proposta_consorcio: PropostaConsorcio | null;
  venda_comissao_valor: number | null;
  sdr_abordagem_id: string | null;
  qualificacao_formulario: string | null;
  respostas_formulario: RespostasFormulario | null;
  anuncio_info: AnuncioLead | null;
  atendimento_rapido: boolean;
  primeiro_contato_em: string | null;
};

type Interacao = {
  id: string;
  tipo: string | null;
  canal: string | null;
  conteudo: string | null;
  ocorreu_em: string;
};

type Reuniao = {
  id: string;
  agendada_para: string;
  marcada_em: string;
  status: string;
  resultado: string | null;
  closer_id: string | null;
  usuario_id: string;
  reagendada: boolean;
  qualificada: boolean;
};

type NivelHistorico = {
  id: string;
  de_ordem: number;
  para_ordem: number;
  motivo: string | null;
  automatico: boolean;
  usuario_id: string | null;
  ocorreu_em: string;
};

const campoClasse =
  "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500";

const ROTULO_STATUS_REUNIAO: Record<string, string> = {
  marcada: "Marcada",
  realizada: "Realizada",
  nao_compareceu: "Não compareceu",
  cancelada: "Cancelada (avisou antes)",
};

// "marcada" que nasceu de um reagendamento (reagendada=true) tem seu
// próprio rótulo — mais fácil de entender na linha do tempo do que só
// "Marcada" igual a uma reunião marcada pela primeira vez.
function rotuloStatusReuniao(reuniao: { status: string; reagendada: boolean }) {
  if (reuniao.status === "marcada" && reuniao.reagendada) return "Remarcada";
  return ROTULO_STATUS_REUNIAO[reuniao.status] ?? reuniao.status;
}

function formatarData(iso: string) {
  // Sem timeZone explícito, o servidor formata no fuso dele (UTC na
  // Vercel), não no do Brasil — uma ligação das 15h aparecia como se
  // fosse mais tarde. Todo mundo aqui é do Brasil, então fixa o fuso.
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function EditarLeadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    marcarReuniao?: string;
    reuniaoAnteriorSumiu?: string;
  }>;
}) {
  const { id } = await params;
  const { marcarReuniao, reuniaoAnteriorSumiu } = await searchParams;
  const supabase = await createClient();
  const { user, usuario: usuarioAtual } = await usuarioAutenticado();

  const [
    { data: lead },
    { data: niveisData },
    { data: interacoesData },
    { data: reunioesData },
    { data: nivelHistoricoData },
    { data: usuariosData },
    { data: origensData },
    { data: produtosData },
    { data: imoveisData },
    { data: iscaRespostaData },
    { data: googleCalendarConectadoData },
  ] = await Promise.all([
    supabase
      .from("leads")
      .select(
        "id, nome, telefone_e164, telefone2_e164, telefone2_nome, email, instagram, foto_url, origem, quem_indicou, produto, nivel_ordem, criterio_problema, criterio_urgencia, criterio_capacidade, status, valor_venda, receita_venda, vendido_em, declarado_em, responsavel_id, oportunidade_futura, motivo_base, motivo_base_detalhe, motivo_repescagem_futura, proposta_valor, proposta_enviada_em, proposta_observacao, proximo_follow_em, dia_follow, arquivado_em, imovel_id, unidade_id, imovel_captacao, venda_comissao_tipo, venda_comissao_valor, proposta_consorcio, sdr_abordagem_id, qualificacao_formulario, respostas_formulario, anuncio_info, atendimento_rapido, primeiro_contato_em"
      )
      .eq("id", id)
      .single(),
    supabase.from("niveis").select("ordem, nome, numerado, destacado").order("ordem"),
    supabase
      .from("interacoes")
      .select("id, tipo, canal, conteudo, ocorreu_em")
      .eq("lead_id", id)
      .is("excluido_em", null)
      .order("ocorreu_em", { ascending: false }),
    supabase
      .from("reunioes")
      .select("id, agendada_para, marcada_em, status, resultado, closer_id, usuario_id, reagendada, qualificada")
      .eq("lead_id", id)
      .order("agendada_para", { ascending: false }),
    supabase
      .from("nivel_historico")
      .select("id, de_ordem, para_ordem, motivo, automatico, usuario_id, ocorreu_em")
      .eq("lead_id", id)
      .order("ocorreu_em", { ascending: false }),
    supabase
      .from("usuarios")
      .select("id, nome, funcao, papel, foto_url, comissao_percentual, comissao_tipo, comissao_valor_fixo")
      .order("nome"),
    supabase.from("origens").select("id, nome").order("nome"),
    supabase.from("produtos").select("nome").order("nome"),
    supabase
      .from("imoveis")
      .select("id, titulo, bairro, cidade")
      .is("arquivado_em", null)
      .order("titulo"),
    supabase
      .from("isca_respostas")
      .select("tempo_mercado, maior_desafio, prioridade, atuacao, disponibilidade_financeira")
      .eq("lead_id", id)
      .maybeSingle(),
    supabase.rpc("google_calendar_esta_conectado"),
  ]);

  const googleCalendarConectado = googleCalendarConectadoData === true;

  if (!lead) {
    notFound();
  }

  const leadTipado = lead as Lead;
  const { data: recebimentosData } = await supabase
    .from("venda_recebimentos")
    .select("id, valor, recebido_em")
    .eq("lead_id", leadTipado.id)
    .is("excluido_em", null)
    .is("venda_extra_id", null)
    .order("recebido_em", { ascending: true });
  const recebimentos = (recebimentosData ?? []).map((r) => ({
    id: r.id as string,
    valor: Number(r.valor),
    recebido_em: r.recebido_em as string,
  }));
  // Novas compras do mesmo cliente (além da 1ª venda), cada uma com seus pagamentos.
  const [{ data: vendasExtrasData }, { data: recebimentosExtrasData }] = await Promise.all([
    supabase
      .from("lead_vendas_extras")
      .select("id, produto, valor_venda, vendido_em")
      .eq("lead_id", leadTipado.id)
      .is("excluido_em", null)
      .order("vendido_em", { ascending: true }),
    supabase
      .from("venda_recebimentos")
      .select("id, valor, recebido_em, venda_extra_id")
      .eq("lead_id", leadTipado.id)
      .is("excluido_em", null)
      .not("venda_extra_id", "is", null)
      .order("recebido_em", { ascending: true }),
  ]);
  const vendasExtras = (vendasExtrasData ?? []).map((v) => ({
    id: v.id as string,
    produto: v.produto as string,
    valor_venda: Number(v.valor_venda),
    vendido_em: v.vendido_em as string,
    recebimentos: (recebimentosExtrasData ?? [])
      .filter((r) => r.venda_extra_id === v.id)
      .map((r) => ({ id: r.id as string, valor: Number(r.valor), recebido_em: r.recebido_em as string })),
  }));
  const niveis = ordenarNiveisDoFunil((niveisData ?? []) as NivelResumo[]);
  const interacoes = (interacoesData ?? []) as Interacao[];
  const reunioes = (reunioesData ?? []) as Reuniao[];
  const nivelHistorico = (nivelHistoricoData ?? []) as NivelHistorico[];
  const nomePorOrdem = new Map(niveis.map((n) => [n.ordem, n.nome]));
  const usuarios = usuariosData ?? [];
  const origens = origensData ?? [];
  const produtos = (produtosData ?? []).map((p) => p.nome);
  const imoveis = imoveisData ?? [];
  const souAdmin = usuarioAtual?.papel === "admin";
  const publicoOrg = usuarioAtual?.publico_org ?? "mentoria";
  const souCloserAtivo = reunioes.some(
    (r) => r.status === "marcada" && r.closer_id === user?.id
  );
  const reuniaoAtiva = reunioes.find((r) => r.status === "marcada") ?? null;
  // Reunião "esquecida": ainda "marcada", data já passada — só existe
  // quando o lead não está mais em "Reunião marcada" (senão essa seria a
  // reuniaoAtiva de verdade). Precisa perguntar antes de marcar uma nova
  // (sumiu = no-show, avisou antes = cancelada — nunca adivinha pela data).
  const reuniaoAnteriorPendente = reunioes.some(
    (r) => r.status === "marcada" && new Date(r.agendada_para).getTime() < Date.now()
  );
  const idsEquipeGerente = souAdmin || !user ? [] : await idsDaEquipeDoGerente(supabase, user.id);
  const souGerente =
    !souAdmin && leadTipado.responsavel_id !== user?.id && idsEquipeGerente.includes(leadTipado.responsavel_id ?? "");
  const podeEditar =
    souAdmin || leadTipado.responsavel_id === user?.id || souCloserAtivo || souGerente;
  // Admin também pega o lead pra si quando ele não tem responsável.
  const podeReivindicar = leadTipado.responsavel_id === null;
  const usuarioResponsavel = usuarios.find((u) => u.id === leadTipado.responsavel_id);
  // Comissão de quem é o responsável atual — só usada no imobiliário, pra
  // calcular a "receita" (comissão) ao marcar/editar a venda.
  const comissaoPercentualResponsavel = usuarioResponsavel?.comissao_percentual ?? null;
  const comissaoTipoResponsavel = usuarioResponsavel?.comissao_tipo ?? null;
  const comissaoValorFixoResponsavel = usuarioResponsavel?.comissao_valor_fixo ?? null;
  // Venda já registrada: mostra como ela foi calculada. Venda antiga (sem
  // isso salvo) cai no padrão do perfil.
  const tipoVenda = leadTipado.venda_comissao_tipo ?? comissaoTipoResponsavel;
  const percentualVenda =
    leadTipado.venda_comissao_tipo === "percentual"
      ? leadTipado.venda_comissao_valor
      : comissaoPercentualResponsavel;
  const valorFixoVenda =
    leadTipado.venda_comissao_tipo === "fixo" ? leadTipado.venda_comissao_valor : comissaoValorFixoResponsavel;
  const nomeResponsavel = usuarioResponsavel?.nome;
  const fotoResponsavel = usuarioResponsavel?.foto_url;
  // SDR original = quem marcou a primeira reunião — depois que a reunião é
  // realizada, o responsável do lead vira o Closer (ver transferir_lead_
  // para_closer), então esse é o único jeito de saber quem foi o SDR.
  const sdrOriginalId = reunioes.length
    ? [...reunioes].sort(
        (a, b) => new Date(a.marcada_em).getTime() - new Date(b.marcada_em).getTime()
      )[0].usuario_id
    : null;
  const nomeSdrOriginal = usuarios.find((u) => u.id === sdrOriginalId)?.nome;
  const nomeSdrAbordagem = usuarios.find((u) => u.id === leadTipado.sdr_abordagem_id)?.nome;
  const numerosVisiveis = Object.fromEntries(numerarNiveis(niveis));

  return (
    <>
      <PageHeader
        titulo={leadTipado.nome}
        acao={
          <BotaoVoltar
            fallbackHref="/leads"
            className="text-sm text-neutral-500 hover:text-neutral-700"
          />
        }
      />

      <main className="grid gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <AvatarLead
              nome={leadTipado.nome}
              fotoUrl={leadTipado.foto_url}
              tamanho="h-16 w-16 text-xl"
            />
            <div className="flex flex-col items-start gap-1">
              <SeloQualificacaoFormulario qualificacao={leadTipado.qualificacao_formulario} />
              <p className="text-xs text-neutral-400">
                Lead adicionado em {formatarData(leadTipado.declarado_em)}
              </p>
            </div>
          </div>

          {(nomeResponsavel || nomeSdrOriginal || nomeSdrAbordagem) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-sm shadow-sm">
              <p className="flex items-center gap-2">
                <span className="text-neutral-500">Responsável atual: </span>
                {nomeResponsavel && (
                  <AvatarUsuario nome={nomeResponsavel} fotoUrl={fotoResponsavel} tamanho="h-6 w-6 text-xs" />
                )}
                <span className="font-medium text-neutral-800">
                  {nomeResponsavel ?? "sem responsável"}
                </span>
              </p>
              {nomeSdrAbordagem && (
                <p>
                  <span className="text-neutral-500">{Sdr(publicoOrg)} da abordagem: </span>
                  <span className="font-medium text-neutral-800">{nomeSdrAbordagem}</span>
                </p>
              )}
              {nomeSdrOriginal && (
                <p>
                  <span className="text-neutral-500">
                    {nomeSdrAbordagem ? `${Sdr(publicoOrg)} da qualificação: ` : `${Sdr(publicoOrg)} responsável: `}
                  </span>
                  <span className="font-medium text-neutral-800">{nomeSdrOriginal}</span>
                </p>
              )}
            </div>
          )}

          {podeReivindicar && (
            <div className="destaque-proposta flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <span>Esse lead ainda não tem responsável.</span>
              <ReivindicarLeadButton leadId={leadTipado.id} />
            </div>
          )}

          {!podeEditar && !podeReivindicar && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Você só pode visualizar este lead — o responsável é{" "}
              <strong>{nomeResponsavel ?? "outra pessoa"}</strong>. Quem edita, move
              ou anota é só ela (ou um admin).
            </div>
          )}

          <AtenderLeadAgoraCard
            leadId={leadTipado.id}
            atendimentoRapido={leadTipado.atendimento_rapido}
            primeiroContatoEm={leadTipado.primeiro_contato_em}
            podeConfirmar={souAdmin || leadTipado.responsavel_id === user?.id}
            aindaNovo={leadTipado.nivel_ordem === 0 && leadTipado.status === "ativo" && !leadTipado.arquivado_em}
          />

          <RespostasFormularioCard
            qualificacao={leadTipado.qualificacao_formulario}
            respostas={leadTipado.respostas_formulario}
            anuncio={leadTipado.anuncio_info}
          />

          {iscaRespostaData && (
            <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                Respostas do cadastro na isca
              </p>
              {leadTipado.origem?.startsWith("Isca: ") && (
                <p>
                  <span className="text-neutral-500">Isca: </span>
                  <span className="font-medium text-neutral-800">
                    {leadTipado.origem.slice("Isca: ".length)}
                  </span>
                </p>
              )}
              {iscaRespostaData.tempo_mercado && (
                <p>
                  <span className="text-neutral-500">Tempo no mercado: </span>
                  <span className="font-medium text-neutral-800">{iscaRespostaData.tempo_mercado}</span>
                </p>
              )}
              {iscaRespostaData.atuacao && (
                <p>
                  <span className="text-neutral-500">Atuação: </span>
                  <span className="font-medium text-neutral-800">{iscaRespostaData.atuacao}</span>
                </p>
              )}
              {iscaRespostaData.maior_desafio && (
                <p>
                  <span className="text-neutral-500">Maior desafio: </span>
                  <span className="font-medium text-neutral-800">{iscaRespostaData.maior_desafio}</span>
                </p>
              )}
              {iscaRespostaData.prioridade !== null && (
                <p>
                  <span className="text-neutral-500">É prioridade resolver agora: </span>
                  <span className="font-medium text-neutral-800">
                    {iscaRespostaData.prioridade ? "Sim" : "Não"}
                  </span>
                </p>
              )}
              {iscaRespostaData.disponibilidade_financeira && (
                <p>
                  <span className="text-neutral-500">Disponibilidade financeira: </span>
                  <span className="font-medium text-neutral-800">
                    {iscaRespostaData.disponibilidade_financeira}
                  </span>
                </p>
              )}
            </div>
          )}

          <EditarLeadForm
            lead={leadTipado}
            niveis={niveis}
            numerosVisiveis={numerosVisiveis}
            usuarios={usuarios}
            origens={origens}
            imoveis={imoveis}
            souAdmin={souAdmin}
            souGerente={souGerente}
            idsEquipeGerente={idsEquipeGerente}
            podeEditar={podeEditar}
            preSelecionarReuniao={marcarReuniao === "1"}
            reuniaoAnteriorPendente={reuniaoAnteriorPendente}
            reuniaoAnteriorSumiuPredefinido={
              reuniaoAnteriorSumiu === "sim" || reuniaoAnteriorSumiu === "nao"
                ? reuniaoAnteriorSumiu
                : undefined
            }
            publicoOrg={publicoOrg}
            jaTeveReuniao={reunioes.length > 0}
            reuniaoAtivaAgendadaPara={reuniaoAtiva?.agendada_para ?? null}
            reuniaoAtivaCloserId={reuniaoAtiva?.closer_id ?? null}
            googleCalendarConectado={googleCalendarConectado}
          />
        </div>

        <div className="flex flex-col gap-4">
          {podeEditar &&
            leadTipado.nivel_ordem === NIVEL_REUNIAO_MARCADA &&
            reuniaoAtiva && (
              <ReagendarReuniaoForm
                leadId={leadTipado.id}
                reuniaoId={reuniaoAtiva.id}
                agendadaPara={reuniaoAtiva.agendada_para}
                rotulo={Reuniao(publicoOrg)}
              />
            )}

          {leadTipado.oportunidade_futura && leadTipado.motivo_repescagem_futura && (
            <div className="rounded-lg border border-green-200 bg-green-50 p-4 shadow-sm">
              <h2 className="text-sm font-semibold text-green-800">
                Motivo de vim para repescagem
              </h2>
              <p className="mt-1 text-sm text-green-700">
                {leadTipado.motivo_repescagem_futura}
              </p>
            </div>
          )}

          {podeEditar && leadTipado.status !== "vendido" && (
            <ProximoContatoForm
              leadId={leadTipado.id}
              proximoContatoEm={leadTipado.proximo_follow_em}
            />
          )}

          {leadTipado.status === "vendido" ? (
            <div className="rounded-lg border border-green-200 bg-green-50 p-4 shadow-sm">
              <h2 className="text-sm font-semibold text-green-800">
                ✓ Vendido
              </h2>
              {leadTipado.produto && (
                <p className="mt-1 text-sm text-green-700">
                  Produto: {leadTipado.produto}
                </p>
              )}
              <p className="mt-1 text-sm text-green-700">
                Venda:{" "}
                {leadTipado.valor_venda?.toLocaleString("pt-BR", {
                  style: "currency",
                  currency: "BRL",
                })}
              </p>
              <p className="text-sm text-green-700">
                {Receita(publicoOrg)}:{" "}
                {leadTipado.receita_venda?.toLocaleString("pt-BR", {
                  style: "currency",
                  currency: "BRL",
                }) ?? "não informada"}
              </p>
              {leadTipado.vendido_em && (
                <p className="mt-1 text-xs text-green-600">
                  {formatarData(leadTipado.vendido_em)}
                </p>
              )}
              <RecebimentosVenda
                leadId={leadTipado.id}
                recebimentos={recebimentos}
                publicoOrg={publicoOrg}
                podeEditar={podeEditar}
              />
              {!ehImobiliario(publicoOrg) && !usaComissaoDoVendedor(publicoOrg) && (
                <NovasVendasCliente
                  leadId={leadTipado.id}
                  vendasExtras={vendasExtras}
                  produtos={produtos}
                  publicoOrg={publicoOrg}
                  podeEditar={podeEditar}
                />
              )}
              {podeEditar && (
                <div className="mt-3">
                  <EditarVendaForm
                    leadId={leadTipado.id}
                    vendidoEm={leadTipado.vendido_em}
                    valorVenda={leadTipado.valor_venda}
                    receitaVenda={leadTipado.receita_venda}
                    produto={leadTipado.produto}
                    produtos={produtos}
                    publicoOrg={publicoOrg}
                    imoveis={imoveis}
                    imovelIdAtual={leadTipado.imovel_id}
                    unidadeIdAtual={leadTipado.unidade_id}
                    captacaoAtual={leadTipado.imovel_captacao}
                    comissaoTipo={tipoVenda}
                    comissaoPercentual={percentualVenda}
                    comissaoValorFixo={valorFixoVenda}
                  />
                </div>
              )}
            </div>
          ) : (
            podeEditar &&
            (ORGS_VENDA_DIRETA.includes(usuarioAtual?.org_id ?? "") ||
              // Inove Gôndolas (sem reunião): o Elton fecha venda em qualquer
              // etapa de Vendas, inclusive "Leads para o Elton" (nível 3).
              (funilGondolas(publicoOrg) && niveisVendasDaOrg(publicoOrg).includes(leadTipado.nivel_ordem)) ||
              (posicaoNoFunil(leadTipado.nivel_ordem) >= NIVEL_REUNIAO_MARCADA &&
                leadTipado.nivel_ordem !== NIVEL_NO_SHOW &&
                leadTipado.nivel_ordem !== NIVEL_REAGENDAMENTO)) && (
              <PropostaVendaCard
                vendaDireta={ORGS_VENDA_DIRETA.includes(usuarioAtual?.org_id ?? "")}
                orgId={usuarioAtual?.org_id}
                leadId={leadTipado.id}
                propostaAtual={{
                  valor: leadTipado.proposta_valor,
                  enviadaEm: leadTipado.proposta_enviada_em,
                  observacao: leadTipado.proposta_observacao,
                }}
                produtos={produtos}
                publicoOrg={publicoOrg}
                comissaoPercentual={comissaoPercentualResponsavel}
                comissaoTipo={comissaoTipoResponsavel}
                comissaoValorFixo={comissaoValorFixoResponsavel}
                imoveis={imoveis}
                imovelIdAtual={leadTipado.imovel_id}
              />
            )
          )}

          {podeEditar && <RegistrarLigacaoButton leadId={leadTipado.id} />}

          {podeEditar && (
            <div className="rounded-lg border border-neutral-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-neutral-800">
                Registrar nota
              </h2>
              <RegistrarNotaForm leadId={leadTipado.id} />
            </div>
          )}

          {podeEditar && !funilGondolas(publicoOrg) && !funilDiasAbordagem(publicoOrg) && (
            <DiaFollowSelector leadId={leadTipado.id} diaFollow={leadTipado.dia_follow} />
          )}

          <div className="rounded-lg border border-neutral-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-neutral-800">
              Linha do tempo
            </h2>

            {interacoes.length === 0 && reunioes.length === 0 && nivelHistorico.length === 0 ? (
              <p className="rounded-md border border-dashed border-neutral-300 px-3 py-6 text-center text-xs text-neutral-400">
                Nada registrado ainda
              </p>
            ) : (
              <ul className="space-y-3">
                {reunioes.map((reuniao) => (
                  <li key={`reuniao-${reuniao.id}`} className="border-l-2 border-amber-300 pl-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">
                      {Reuniao(publicoOrg)} · {rotuloStatusReuniao(reuniao)}
                    </p>
                    <p className="text-sm text-neutral-700">
                      Agendada para {formatarData(reuniao.agendada_para)}
                    </p>
                    <p className="text-xs text-neutral-400">
                      Marcada em {formatarData(reuniao.marcada_em)}
                    </p>
                    {reuniao.closer_id && (
                      <p className="text-xs text-neutral-500">
                        Closer: {usuarios.find((u) => u.id === reuniao.closer_id)?.nome ?? "—"}
                      </p>
                    )}
                    {reuniao.resultado && (
                      <p className="text-xs text-neutral-500">
                        Resultado: {reuniao.resultado}
                      </p>
                    )}
                    {reuniao.status === "realizada" && !ehImobiliario(publicoOrg) && (
                      <QualificadaReuniao
                        leadId={leadTipado.id}
                        reuniaoId={reuniao.id}
                        qualificada={reuniao.qualificada}
                        podeEditar={podeEditar}
                      />
                    )}
                  </li>
                ))}
                {interacoes.map((interacao) => (
                  <li
                    key={interacao.id}
                    className="group flex items-start justify-between gap-2 border-l-2 border-neutral-200 pl-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                        {interacao.tipo ?? "interação"}
                        {interacao.canal ? ` · ${interacao.canal}` : ""}
                      </p>
                      {(() => {
                        const respostas = interacao.conteudo ? lerNotaDeRespostas(interacao.conteudo) : null;
                        return respostas ? (
                          <NotaRespostasFormulario formulario={respostas.formulario} itens={respostas.itens} />
                        ) : (
                          <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-neutral-900">
                            {interacao.conteudo}
                          </p>
                        );
                      })()}
                      <p className="mt-0.5 text-xs text-neutral-400">
                        {formatarData(interacao.ocorreu_em)}
                      </p>
                    </div>
                    {podeEditar && (
                      <ExcluirInteracaoButton
                        leadId={leadTipado.id}
                        interacaoId={interacao.id}
                      />
                    )}
                  </li>
                ))}
                {nivelHistorico.map((h) => (
                  <li key={`nivel-${h.id}`} className="border-l-2 border-blue-300 pl-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">
                      Nível · {h.automatico ? "Automático" : "Manual"}
                    </p>
                    <p className="text-sm text-neutral-700">
                      {nomePorOrdem.get(h.de_ordem) ?? h.de_ordem} →{" "}
                      {nomePorOrdem.get(h.para_ordem) ?? h.para_ordem}
                    </p>
                    <p className="text-xs text-neutral-400">
                      {formatarData(h.ocorreu_em)}
                      {h.usuario_id &&
                        ` · ${usuarios.find((u) => u.id === h.usuario_id)?.nome ?? "—"}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {podeEditar && leadTipado.arquivado_em && (
            <ReativarLeadExcluidoButton leadId={leadTipado.id} />
          )}

          {podeEditar && !leadTipado.arquivado_em && leadTipado.status !== "vendido" && (
            <ExcluirLeadButton leadId={leadTipado.id} nome={leadTipado.nome} />
          )}
        </div>
      </main>
    </>
  );
}
