"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { buscarDetalhesDoLead, type DetalhesLead } from "@/lib/leads/actions";
import { ContextoLeadModalAtivo } from "@/components/contexto-lead-modal";
import { LeadModalConteudo } from "@/components/lead-modal-conteudo";
import { AvatarLead } from "@/components/avatar-lead";
import { RegistrarLigacaoButton } from "@/components/registrar-ligacao-button";
import { ProximoContatoBotao } from "@/components/proximo-contato-botao";
import { ReagendarReuniaoBotao } from "@/components/reagendar-reuniao-botao";
import { BotaoDocumentoExterno } from "@/components/botao-documento-externo";
import { IconeTelefone } from "@/components/icons";
import {
  ORGS_COM_SCRIPT_DO_SAMUEL,
  SCRIPT_PRE_QUALIFICACAO,
  SCRIPT_PRE_QUALIFICACAO_GONDOLAS,
  SCRIPT_PRE_QUALIFICACAO_SAMUEL,
} from "@/lib/scripts-sdr";
import { lerLeadDoCache, salvarLeadNoCache } from "@/lib/leads/cache-lead";
import { SeloQualificacaoFormulario } from "@/components/respostas-formulario-card";
import { ehGondolas, ehImobiliario, funilConsorcio, Reuniao } from "@/lib/terminologia";

// Mesmos níveis de lib/niveis.ts (4 = Reunião marcada, 7 = Follow após
// reunião, 8 = Oportunidades pro fim do mês) — Samuel pediu explicitamente
// pra tirar o botão de pré-qualificação nesses três, porque nessa altura
// do funil a call já foi marcada/feita, não faz mais sentido pedir pra
// qualificar de novo antes de marcar.
const NIVEIS_SEM_PRE_QUALIFICACAO = [4, 7, 8];
const NIVEL_REUNIAO_MARCADA = 4;

// A reunião realizada mais recente foi marcada como não qualificada? (só
// mentoria/consultoria — imobiliário não tem essa pergunta.)
function leadNaoQualificado(dados: DetalhesLead): boolean {
  if (ehImobiliario(dados.publicoOrg)) return false;
  // Lead em Repescagem futura está lá justamente por ser qualificado (Samuel,
  // 23/10/26) — nunca mostra o aviso de não qualificado.
  if (dados.lead.oportunidade_futura) return false;
  const ultima = dados.reunioes
    .filter((r) => r.status === "realizada")
    .sort((a, b) => new Date(b.agendada_para).getTime() - new Date(a.agendada_para).getTime())[0];
  return !!ultima && ultima.qualificada === false;
}

// Pop-up que abre por cima da tela atual ao clicar num lead, sem trocar
// de rota — não usa nenhuma técnica de rota do Next.js (foi exatamente
// uma rota interceptada que causou aquele 404 real em produção antes;
// esse componente não mexe em rota nenhuma, só em estado do React), então
// não corre o mesmo risco.
export function ModalLead({
  leadId,
  marcarReuniao,
  reuniaoAnteriorSumiu,
  abrirProposta,
  nivelPretendido,
  aoFechar,
}: {
  leadId: string;
  marcarReuniao?: boolean;
  reuniaoAnteriorSumiu?: "sim" | "nao";
  abrirProposta?: boolean;
  nivelPretendido?: number;
  aoFechar: () => void;
}) {
  // Se a pessoa passou o mouse no card antes de clicar, os dados já
  // podem estar prontos aqui (ver lib/leads/cache-lead.ts) — o pop-up
  // abre com o conteúdo na hora, sem "Carregando...". Mesmo assim busca
  // de novo por baixo dos panos pra garantir que está atualizado.
  const [dados, setDados] = useState<DetalhesLead | null>(() => lerLeadDoCache(leadId) ?? null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(() => !lerLeadDoCache(leadId));

  // Se a primeira exibição veio do cache, o dado pode estar desatualizado
  // (ex.: o card foi arrastado pra outro nível no Kanban depois do cache
  // ter sido gravado — ver lib/leads/cache-lead.ts). A busca "por baixo dos
  // panos" logo abaixo traz o dado certo, mas só atualizar `dados` não
  // bastava: o formulário de edição guarda o nível escolhido no próprio
  // estado dele, que só lê o valor inicial na hora que monta — continuava
  // preso no nível velho do cache mesmo depois do dado certo chegar, e
  // salvar qualquer outra coisa reenviava esse nível velho, empurrando o
  // lead de volta pra "Novos Leads". Remontar o conteúdo do pop-up nessa
  // hora (via o "key" abaixo) resolve. Só acontece uma vez por abertura —
  // recargas depois disso (ex.: após salvar algo) não mexem nesse contador,
  // pra não apagar o que a pessoa estiver digitando.
  const [revisao, setRevisao] = useState(0);
  const vindoDoCacheRef = useRef(!!lerLeadDoCache(leadId));
  // Enquanto isso for true, o formulário ainda pode estar mostrando o
  // nível/"Repescagem futura" antigos do cache — trava o "Salvar
  // alterações" até a busca por baixo dos panos confirmar (ver comentário
  // grande acima sobre o remonte por "revisao"). Sem essa trava, clicar em
  // salvar rápido demais (antes da resposta chegar) reenviava o estado
  // velho e desmarcava a "Repescagem futura de ICP" sozinho — foi
  // exatamente isso que aconteceu com um lead do Samuel.
  const [confirmandoCache, setConfirmandoCache] = useState(() => !!lerLeadDoCache(leadId));

  // Quando o SDR abre o script de pré-qualificação (mentoria), o card do
  // lead encolhe pra esquerda e divide a tela com o popup do script, em
  // vez de ficar por baixo dele — Samuel pediu de volta esse layout depois
  // de testar o popup flutuando por cima. As duas larguras vêm de um único
  // lugar (o próprio popup, via aoMudarEstadoDocumento) pra nunca ficarem
  // dessincronizadas: aqui só se usa o valor, não se recalcula ele.
  const [documentoAberto, setDocumentoAberto] = useState(false);
  const [larguraDocumento, setLarguraDocumento] = useState(400);

  const carregar = useCallback(async () => {
    const resultado = await buscarDetalhesDoLead(leadId);
    setDados(resultado.dados);
    setErro(resultado.erro);
    setCarregando(false);
    if (resultado.dados) salvarLeadNoCache(leadId, resultado.dados);
    if (vindoDoCacheRef.current) {
      vindoDoCacheRef.current = false;
      setRevisao((r) => r + 1);
    }
    setConfirmandoCache(false);
  }, [leadId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === "Escape") aoFechar();
    }
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aoFechar]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 pt-10 sm:pt-16"
      onClick={aoFechar}
    >
      <div
        className={
          documentoAberto
            ? "fixed inset-y-6 left-6 flex flex-col overflow-hidden rounded-xl bg-[#f4f5f7] shadow-2xl"
            : "relative w-full max-w-5xl rounded-xl bg-[#f4f5f7] shadow-2xl"
        }
        style={documentoAberto ? { right: larguraDocumento + 48 } : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar"
          className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white text-neutral-500 shadow-md hover:bg-neutral-100 hover:text-neutral-800"
        >
          ✕
        </button>

        <div
          className={
            documentoAberto ? "flex h-full min-h-0 flex-col" : "max-h-[85vh] overflow-y-auto rounded-xl"
          }
        >
          {carregando ? (
            <div className="flex h-64 items-center justify-center text-sm text-neutral-400">
              Carregando...
            </div>
          ) : erro || !dados ? (
            <div className="flex h-64 flex-col items-center justify-center gap-2 px-6 text-center">
              <p className="text-sm text-red-600">{erro ?? "Não deu pra carregar esse lead"}</p>
            </div>
          ) : (
            // O Provider precisa envolver o cabeçalho TAMBÉM, não só o
            // conteúdo de baixo — os botões de "Marcar próximo contato" e
            // "Registrar ligação" moraram pro cabeçalho, mas ainda chamam
            // modalAtivo?.recarregar() pra atualizar a tela na hora. Como
            // esse cabeçalho ficava FORA do Provider, useLeadModalAtivo()
            // voltava null ali e o "?." engolia a chamada de recarregar em
            // silêncio — os dois botões gravavam certinho no banco, mas a
            // tela só mostrava o valor novo depois de fechar e abrir o
            // card de novo (Samuel pegou isso ao vivo nos dois).
            <ContextoLeadModalAtivo.Provider
              value={{ recarregar: carregar, fechar: aoFechar }}
            >
              <div className="sticky top-0 z-20 flex shrink-0 flex-col gap-3 rounded-t-xl border-b border-neutral-200 bg-white px-5 py-4 pr-14">
                <div className="flex min-w-0 items-center gap-3">
                  <AvatarLead
                    nome={dados.lead.nome}
                    fotoUrl={dados.lead.foto_url}
                    tamanho="h-14 w-14 text-lg"
                    ampliavel
                  />
                  <div className="flex min-w-0 flex-col items-start gap-1">
                    <h1 className="max-w-full truncate text-lg font-bold text-neutral-900">
                      {dados.lead.nome}
                    </h1>
                    <SeloQualificacaoFormulario qualificacao={dados.lead.qualificacao_formulario} />
                  </div>
                </div>

                {/* Samuel pediu essas ações no cabeçalho: nome sempre inteiro
                    numa linha própria em cima (nunca tampado pelos botões),
                    botões numa linha logo abaixo, lado a lado — dá pra ligar,
                    marcar o próximo contato e abrir o script sem rolar a
                    página. Mesmo cabeçalho pros dois públicos — pré-
                    qualificação continua exclusiva de mentoria (ver abaixo). */}
                {(dados.podeEditar || leadNaoQualificado(dados)) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Samuel pediu (22/10/26): "Lead não qualificado" bem
                        destacado aqui no topo, ao lado dos botões, em vez de
                        só aparecer escondido na linha do tempo. Só vale pra
                        reunião realizada (mesma regra de lá) e não existe no
                        imobiliário. */}
                    {leadNaoQualificado(dados) && (
                      <span className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-bold text-red-700">
                        <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden />
                        Lead não qualificado
                      </span>
                    )}
                    {dados.podeEditar && dados.lead.status !== "vendido" && (
                      <ProximoContatoBotao
                        leadId={dados.lead.id}
                        proximoContatoEm={dados.lead.proximo_follow_em}
                      />
                    )}
                    {/* "Reunião marcada pra..." saiu do lado direito do card
                        e veio pro topo, junto dos outros — Samuel pediu
                        explicitamente pra tirar de lá. */}
                    {dados.podeEditar && dados.lead.nivel_ordem === NIVEL_REUNIAO_MARCADA && dados.reuniaoAtiva && (
                      <ReagendarReuniaoBotao
                        leadId={dados.lead.id}
                        reuniaoId={dados.reuniaoAtiva.id}
                        agendadaPara={dados.reuniaoAtiva.agendada_para}
                        rotulo={Reuniao(dados.publicoOrg)}
                      />
                    )}
                    {dados.podeEditar && (
                      <div className="w-fit">
                        <RegistrarLigacaoButton leadId={dados.lead.id} variante="destaque" />
                      </div>
                    )}
                    {dados.podeEditar &&
                      !ehImobiliario(dados.publicoOrg) &&
                      // Banker (consórcio) não usa o roteiro de pré-qualificação pra
                      // marcar call — não tem call (Samuel, 27/10/26).
                      !funilConsorcio(dados.publicoOrg) &&
                      (dados.souAdmin || dados.souSdr) &&
                      !NIVEIS_SEM_PRE_QUALIFICACAO.includes(dados.lead.nivel_ordem) && (
                      <div className="w-fit">
                        <BotaoDocumentoExterno
                          url={
                            ehGondolas(dados.publicoOrg)
                              ? SCRIPT_PRE_QUALIFICACAO_GONDOLAS.url
                              : ORGS_COM_SCRIPT_DO_SAMUEL.includes(dados.orgId)
                                ? SCRIPT_PRE_QUALIFICACAO_SAMUEL.url
                                : SCRIPT_PRE_QUALIFICACAO.url
                          }
                          label={SCRIPT_PRE_QUALIFICACAO.label}
                          Icone={IconeTelefone}
                          variante="destaque"
                          aoMudarEstado={(estado) => {
                            setDocumentoAberto(estado.aberto);
                            setLarguraDocumento(estado.largura);
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className={documentoAberto ? "min-h-0 flex-1 overflow-y-auto" : undefined}>
                <LeadModalConteudo
                  key={revisao}
                  dados={dados}
                  marcarReuniao={marcarReuniao}
                  reuniaoAnteriorSumiu={reuniaoAnteriorSumiu}
                  abrirProposta={abrirProposta}
                  nivelPretendido={nivelPretendido}
                  travaSalvarPorCache={confirmandoCache}
                  documentoAberto={documentoAberto}
                />
              </div>
            </ContextoLeadModalAtivo.Provider>
          )}
        </div>
      </div>
    </div>
  );
}
