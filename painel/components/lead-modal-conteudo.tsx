"use client";

import { posicaoNoFunil, niveisVendasDaOrg } from "@/lib/niveis";
import { useEffect, useRef, useState } from "react";
import { RegistrarNotaForm } from "@/components/registrar-nota-form";
import { ExcluirInteracaoButton } from "@/components/excluir-interacao-button";
import { EditarLeadForm, type EstadoRodapeSalvarLead } from "@/components/editar-lead-form";
import { EditarVendaForm } from "@/components/editar-venda-form";
import { CancelarVendaButton } from "@/components/cancelar-venda-button";
import { PropostaVendaCard } from "@/components/proposta-venda-card";
import { ORGS_VENDA_DIRETA } from "@/lib/scripts-sdr";
import { ExcluirLeadButton } from "@/components/excluir-lead-button";
import { IndicacaoPegaButton } from "@/components/indicacao-pega-button";
import { ReativarLeadExcluidoButton } from "@/components/reativar-lead-excluido-button";
import { ReivindicarLeadButton } from "@/components/reivindicar-lead-button";
import { AtenderLeadAgoraCard } from "@/components/atender-lead-agora-card";
import { PassarLeadParaSdr } from "@/components/passar-lead-para-sdr";
import { DiaFollowSelector } from "@/components/dia-follow-selector";
import { QualificadaReuniao } from "@/components/qualificada-reuniao";
import { RecebimentosVenda } from "@/components/recebimentos-venda";
import { NovasVendasCliente } from "@/components/novas-vendas-cliente";
import { EditarMotivoRepescagem } from "@/components/editar-motivo-repescagem";
import { AvatarUsuario } from "@/components/avatar-usuario";
import { IconeLapis } from "@/components/icons";
import {
  RespostasFormularioCard,
  NotaRespostasFormulario,
  lerNotaDeRespostas,
} from "@/components/respostas-formulario-card";
import { Reuniao, Sdr, Receita, ehImobiliario, funilGondolas, funilDiasAbordagem, semCloser, usaComissaoDoVendedor } from "@/lib/terminologia";
import type { DetalhesLead } from "@/lib/leads/actions";

const NIVEL_REUNIAO_MARCADA = 4;
const NIVEL_NO_SHOW = 5;
const NIVEL_REAGENDAMENTO = 6;

const ROTULO_STATUS_REUNIAO: Record<string, string> = {
  marcada: "Marcada",
  realizada: "Realizada",
  nao_compareceu: "Não compareceu",
  cancelada: "Cancelada (avisou antes)",
};

function rotuloStatusReuniao(reuniao: { status: string; reagendada: boolean }) {
  if (reuniao.status === "marcada" && reuniao.reagendada) return "Remarcada";
  return ROTULO_STATUS_REUNIAO[reuniao.status] ?? reuniao.status;
}

function formatarData(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Mesmo conteúdo de app/(app)/leads/[id]/page.tsx, mas recebendo os dados
// já prontos (buscados por components/modal-lead.tsx via server action)
// em vez de buscar sozinho — é o que permite isso rodar num pop-up, sem
// virar uma rota nova.
export function LeadModalConteudo({
  dados,
  marcarReuniao,
  reuniaoAnteriorSumiu,
  abrirProposta,
  nivelPretendido,
  travaSalvarPorCache,
  documentoAberto,
}: {
  dados: DetalhesLead;
  marcarReuniao?: boolean;
  reuniaoAnteriorSumiu?: "sim" | "nao";
  // Veio do Kanban (arrastou e confirmou "teve proposta") ou do próprio
  // formulário aqui dentro (mudou o nível manualmente e confirmou também)
  // — nos dois casos, rola até o card de Proposta e destaca, pra ninguém
  // esquecer de preencher (Samuel pediu essa trava).
  abrirProposta?: boolean;
  // Nível que a pessoa já tinha escolhido no Kanban, mas o movimento foi
  // recusado por falta de proposta registrada — abre o formulário já com
  // esse nível selecionado (ver contexto-lead-modal.tsx).
  nivelPretendido?: number;
  // Pop-up abriu com dado de cache (hover antes de clicar) e a busca
  // fresca por baixo dos panos ainda não confirmou — trava "Salvar
  // alterações" até confirmar, senão dava pra reenviar um nível/estado
  // velho sem querer (ver components/modal-lead.tsx).
  travaSalvarPorCache?: boolean;
  // Script de pré-qualificação está aberto do lado — força a coluna única
  // aqui (em vez do grid de 2 colunas), porque o card fica mais estreito
  // pra dividir a tela com o popup e o breakpoint do Tailwind olha pra
  // largura da JANELA, não do card (foi exatamente isso que espremia tudo
  // antes). Ver components/modal-lead.tsx.
  documentoAberto?: boolean;
}) {
  const [focarProposta, setFocarProposta] = useState(!!abrirProposta);
  const propostaRef = useRef<HTMLDivElement>(null);
  // Rodapé de "Salvar alterações" — vem de dentro do EditarLeadForm (ver
  // comentário em editar-lead-form.tsx), mas é desenhado aqui, fora das
  // duas colunas, pra ficar preso no rodapé do card inteiro ao rolar
  // (Samuel pediu: "não está ficando no rodapé, só quando eu salvo").
  const [rodape, setRodape] = useState<EstadoRodapeSalvarLead | null>(null);
  // Diferente das perguntas do formulário (que param em 3 piscadas): aqui
  // só para quando a proposta é registrada de verdade — não tem timer.
  // Samuel foi explícito: "quando eu preencher a proposta e registrar,
  // para de piscar", não antes disso.
  const brilhoPropostaAtivo = focarProposta && dados.lead.proposta_valor == null;

  useEffect(() => {
    if (!focarProposta) return;
    propostaRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focarProposta]);

  useEffect(() => {
    if (dados.lead.proposta_valor != null) setFocarProposta(false);
  }, [dados.lead.proposta_valor]);
  const {
    lead,
    niveis,
    interacoes,
    reunioes,
    recebimentos,
    vendasExtras,
    nivelHistorico,
    usuarios,
    origens,
    produtos,
    imoveis,
    souAdmin,
    souDonoPlataforma,
    publicoOrg,
    podeEditar,
    podeConfirmarAtendimento,
    podeReivindicar,
    nomeResponsavel,
    fotoResponsavel,
    nomeSdrOriginal,
    nomeSdrAbordagem,
    podePassarParaSdr,
    souGerente,
    idsEquipeGerente,
    opcoesSdrParaPassar,
    reuniaoAtiva,
    reuniaoAnteriorPendente,
    numerosVisiveis,
    iscaResposta,
    googleCalendarConectado,
  } = dados;

  const nomePorOrdem = new Map(niveis.map((n) => [n.ordem, n.nome]));
  // Comissão de quem é o responsável atual pelo lead — usada só no
  // imobiliário, pra calcular a "receita" (comissão) ao marcar/editar a
  // venda (ver components/marcar-vendido-form.tsx).
  const responsavelAtual = usuarios.find((u) => u.id === lead.responsavel_id);
  const comissaoPercentualResponsavel = responsavelAtual?.comissao_percentual ?? null;
  const comissaoTipoResponsavel = responsavelAtual?.comissao_tipo ?? null;
  const comissaoValorFixoResponsavel = responsavelAtual?.comissao_valor_fixo ?? null;
  // Venda já registrada: mostra como ela foi calculada. Venda antiga (sem
  // isso salvo) cai no padrão do perfil.
  const tipoVenda = lead.venda_comissao_tipo ?? comissaoTipoResponsavel;
  const percentualVenda =
    lead.venda_comissao_tipo === "percentual" ? lead.venda_comissao_valor : comissaoPercentualResponsavel;
  const valorFixoVenda =
    lead.venda_comissao_tipo === "fixo" ? lead.venda_comissao_valor : comissaoValorFixoResponsavel;

  return (
    <div
      className={`grid gap-5 px-5 py-5 ${
        documentoAberto ? "" : "lg:grid-cols-[minmax(0,1fr)_320px]"
      }`}
    >
      <div className="flex flex-col gap-4">
        <p className="text-xs text-neutral-400">
          Lead adicionado em {formatarData(lead.declarado_em)}
        </p>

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
            {podePassarParaSdr && <PassarLeadParaSdr leadId={lead.id} opcoes={opcoesSdrParaPassar} />}
          </div>
        )}

        {podeReivindicar && (
          <div className="destaque-proposta flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <span>
              {lead.responsavel_id === null
                ? "Esse lead ainda não tem responsável."
                : `Esse lead está com ${nomeResponsavel ?? (semCloser(publicoOrg) ? "outra pessoa" : "o Closer")} agora, mas foi você quem marcou a reunião.`}
            </span>
            <ReivindicarLeadButton leadId={lead.id} />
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
          leadId={lead.id}
          atendimentoRapido={lead.atendimento_rapido}
          primeiroContatoEm={lead.primeiro_contato_em}
          podeConfirmar={podeConfirmarAtendimento}
          aindaNovo={lead.nivel_ordem === 0 && lead.status === "ativo" && !lead.arquivado_em}
        />

        <RespostasFormularioCard
          qualificacao={lead.qualificacao_formulario}
          respostas={lead.respostas_formulario}
          anuncio={lead.anuncio_info}
        />

        {iscaResposta && (
          <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
              Respostas do cadastro na isca
            </p>
            {lead.origem?.startsWith("Isca: ") && (
              <p>
                <span className="text-neutral-500">Isca: </span>
                <span className="font-medium text-neutral-800">
                  {lead.origem.slice("Isca: ".length)}
                </span>
              </p>
            )}
            {iscaResposta.tempo_mercado && (
              <p>
                <span className="text-neutral-500">Tempo no mercado: </span>
                <span className="font-medium text-neutral-800">{iscaResposta.tempo_mercado}</span>
              </p>
            )}
            {iscaResposta.atuacao && (
              <p>
                <span className="text-neutral-500">Atuação: </span>
                <span className="font-medium text-neutral-800">{iscaResposta.atuacao}</span>
              </p>
            )}
            {iscaResposta.maior_desafio && (
              <p>
                <span className="text-neutral-500">Maior desafio: </span>
                <span className="font-medium text-neutral-800">{iscaResposta.maior_desafio}</span>
              </p>
            )}
            {iscaResposta.prioridade !== null && (
              <p>
                <span className="text-neutral-500">É prioridade resolver agora: </span>
                <span className="font-medium text-neutral-800">
                  {iscaResposta.prioridade ? "Sim" : "Não"}
                </span>
              </p>
            )}
            {iscaResposta.disponibilidade_financeira && (
              <p>
                <span className="text-neutral-500">Disponibilidade financeira: </span>
                <span className="font-medium text-neutral-800">
                  {iscaResposta.disponibilidade_financeira}
                </span>
              </p>
            )}
          </div>
        )}

        <EditarLeadForm
          lead={lead}
          niveis={niveis}
          numerosVisiveis={numerosVisiveis}
          usuarios={usuarios}
          origens={origens}
          imoveis={imoveis}
          souAdmin={souAdmin}
          souGerente={souGerente}
          idsEquipeGerente={idsEquipeGerente}
          podeEditar={podeEditar}
          preSelecionarReuniao={!!marcarReuniao}
          nivelPretendido={nivelPretendido}
          reuniaoAnteriorPendente={reuniaoAnteriorPendente}
          reuniaoAnteriorSumiuPredefinido={reuniaoAnteriorSumiu}
          publicoOrg={publicoOrg}
          jaTeveReuniao={reunioes.length > 0}
          reuniaoAtivaAgendadaPara={reuniaoAtiva?.agendada_para ?? null}
          reuniaoAtivaCloserId={reuniaoAtiva?.closer_id ?? null}
          googleCalendarConectado={googleCalendarConectado}
          travaSalvarPorCache={travaSalvarPorCache}
          aoConfirmarTeveProposta={() => setFocarProposta(true)}
          aoMudarEstadoRodape={setRodape}
        />
      </div>

      <div className="flex flex-col gap-4">
        {lead.oportunidade_futura && lead.motivo_repescagem_futura && (
          <EditarMotivoRepescagem leadId={lead.id} motivo={lead.motivo_repescagem_futura} />
        )}

        {lead.status === "vendido" ? (
          <div className="rounded-lg border border-green-200 bg-green-50 p-4 shadow-sm">
            <h2 className="text-sm font-semibold text-green-800">✓ Vendido</h2>
            {lead.produto && (
              <p className="mt-1 text-sm text-green-700">Produto: {lead.produto}</p>
            )}
            <p className="mt-1 text-sm text-green-700">
              Venda:{" "}
              {lead.valor_venda?.toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
              })}
            </p>
            <p className="text-sm text-green-700">
              {Receita(publicoOrg)}:{" "}
              {lead.receita_venda?.toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
              }) ?? "não informada"}
            </p>
            {lead.vendido_em && (
              <p className="mt-1 text-xs text-green-600">{formatarData(lead.vendido_em)}</p>
            )}
            <RecebimentosVenda
              leadId={lead.id}
              recebimentos={recebimentos}
              publicoOrg={publicoOrg}
              podeEditar={podeEditar}
            />
            {!ehImobiliario(publicoOrg) && !usaComissaoDoVendedor(publicoOrg) && (
              <NovasVendasCliente
                leadId={lead.id}
                vendasExtras={vendasExtras}
                produtos={produtos}
                publicoOrg={publicoOrg}
                podeEditar={podeEditar}
              />
            )}
            {podeEditar && (
              <div className="mt-3">
                <EditarVendaForm
                  leadId={lead.id}
                  vendidoEm={lead.vendido_em}
                  valorVenda={lead.valor_venda}
                  receitaVenda={lead.receita_venda}
                  produto={lead.produto}
                  produtos={produtos}
                  publicoOrg={publicoOrg}
                  imoveis={imoveis}
                  imovelIdAtual={lead.imovel_id}
                  unidadeIdAtual={lead.unidade_id}
                  captacaoAtual={lead.imovel_captacao}
                  comissaoTipo={tipoVenda}
                  comissaoPercentual={percentualVenda}
                  comissaoValorFixo={valorFixoVenda}
                />
              </div>
            )}
            {podeEditar && (
              <div className="mt-3">
                <CancelarVendaButton leadId={lead.id} nome={lead.nome} publicoOrg={publicoOrg} />
              </div>
            )}
          </div>
        ) : (
          podeEditar &&
          (ORGS_VENDA_DIRETA.includes(dados.orgId) ||
            // Inove Gôndolas (sem reunião): o Elton fecha venda em qualquer
            // etapa de Vendas, inclusive "Leads para o Elton" (nível 3).
            (funilGondolas(publicoOrg) && niveisVendasDaOrg(publicoOrg).includes(lead.nivel_ordem)) ||
            (posicaoNoFunil(lead.nivel_ordem) >= NIVEL_REUNIAO_MARCADA &&
              lead.nivel_ordem !== NIVEL_NO_SHOW &&
              lead.nivel_ordem !== NIVEL_REAGENDAMENTO)) && (
            <div
              ref={propostaRef}
              // scroll-mt-16 não bastava mais depois que o cabeçalho ganhou
              // uma segunda linha de botões (ficou mais alto) — ao rolar
              // até aqui, o título "Proposta" ficava escondido atrás do
              // cabeçalho fixo (sticky). Samuel pegou isso ao vivo.
              className={`scroll-mt-40 rounded-lg ${brilhoPropostaAtivo ? "destaque-proposta" : ""}`}
            >
              <PropostaVendaCard
                vendaDireta={ORGS_VENDA_DIRETA.includes(dados.orgId)}
                orgId={dados.orgId}
                leadId={lead.id}
                propostaAtual={{
                  valor: lead.proposta_valor,
                  enviadaEm: lead.proposta_enviada_em,
                  observacao: lead.proposta_observacao,
                }}
                produtos={produtos}
                publicoOrg={publicoOrg}
                comissaoPercentual={comissaoPercentualResponsavel}
                comissaoTipo={comissaoTipoResponsavel}
                comissaoValorFixo={comissaoValorFixoResponsavel}
                imoveis={imoveis}
                imovelIdAtual={lead.imovel_id}
              />
            </div>
          )
        )}

        {/* Logo abaixo de Vendas/Proposta, no topo da coluna da direita
            (Samuel pediu em 16/10/26) — e só aparece quando o lead já teve
            reunião realizada. */}
        {souDonoPlataforma &&
          !lead.arquivado_em &&
          reunioes.some((r) => r.status === "realizada") && (
          <IndicacaoPegaButton leadId={lead.id} jaPegou={!!lead.indicacao_pega_em} />
        )}

        {podeEditar && (
          <div className="rounded-lg border border-neutral-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <IconeLapis className="h-4 w-4" />
              </span>
              <h2 className="text-base font-bold text-neutral-900">Registrar nota</h2>
            </div>
            <RegistrarNotaForm leadId={lead.id} />
          </div>
        )}

        {/* Só faz sentido em Pré-vendas — depois que a reunião é marcada
            (aba Vendas: Reuniões marcadas, Follow após reunião,
            Oportunidades, Base...) esse contador de sequência de follow
            não tem mais uso. Samuel pediu pra sumir de lá. Exceção: No-show
            e Precisa reagendar, que ele pediu de volta (07/10/26) porque o
            SDR segue fazendo follow com o lead nessas duas abas. */}
        {/* Inove Gôndolas (Samuel, 06/11/26): o quadro já tem as colunas Dia 1 a
            Dia 5, então esse seletor dentro do card não existe lá. */}
        {/* CRM do Samuel (15/12/26): o quadro já tem as colunas Dia 1 a Dia 5
            (funilDiasAbordagem), então o seletor "Dia do Follow" também não
            existe dentro do card dele. */}
        {podeEditar &&
          !funilGondolas(publicoOrg) &&
          !funilDiasAbordagem(publicoOrg) &&
          (posicaoNoFunil(lead.nivel_ordem) < NIVEL_REUNIAO_MARCADA ||
            lead.nivel_ordem === NIVEL_NO_SHOW ||
            lead.nivel_ordem === NIVEL_REAGENDAMENTO) && (
          <DiaFollowSelector leadId={lead.id} diaFollow={lead.dia_follow} />
        )}

        <div className="rounded-lg border border-neutral-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-neutral-800">Linha do tempo</h2>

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
                    <p className="text-xs text-neutral-500">Resultado: {reuniao.resultado}</p>
                  )}
                  {reuniao.status === "realizada" && !ehImobiliario(publicoOrg) && (
                    <QualificadaReuniao
                      leadId={lead.id}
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
                    <p className="mt-0.5 text-xs text-neutral-400">{formatarData(interacao.ocorreu_em)}</p>
                  </div>
                  {podeEditar && (
                    <ExcluirInteracaoButton leadId={lead.id} interacaoId={interacao.id} />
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

        {podeEditar && lead.arquivado_em && (
          <ReativarLeadExcluidoButton leadId={lead.id} />
        )}

        {podeEditar && !lead.arquivado_em && lead.status !== "vendido" && (
          <ExcluirLeadButton leadId={lead.id} nome={lead.nome} />
        )}
      </div>

      {rodape && (
        <div className="sticky bottom-0 z-10 -mx-5 -mb-5 space-y-2 border-t border-neutral-200 bg-white px-5 py-4 shadow-[0_-4px_12px_-4px_rgba(0,0,0,0.08)] lg:col-span-2">
          {rodape.erro && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-600">{rodape.erro}</p>
          )}

          {rodape.avisoGoogleAgenda && (
            <p className="destaque-proposta rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Sem o e-mail do lead, salva só no CRM (não vai pro Google Agenda).
            </p>
          )}

          {rodape.travaSalvarPorCache && (
            <p className="text-xs text-neutral-400">Confirmando dados mais recentes desse lead...</p>
          )}

          {rodape.podeEditar && (
            <button
              type="submit"
              form={rodape.formId}
              disabled={rodape.pendente || rodape.travaSalvarPorCache}
              className="w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
            >
              {rodape.rotuloBotao}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
