"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { atualizarLead, reativarLead, type EstadoFormulario } from "@/lib/leads/actions";
import { temNotaPendente, salvarNotaPendente } from "@/lib/nota-pendente";
import { OrigemSelect } from "@/components/origem-select";
import { ImovelSelect } from "@/components/imovel-select";
import { ResponsavelSelect } from "@/components/responsavel-select";
import { CampoDataHora } from "@/components/campo-data-hora";
import { MenuSelect } from "@/components/menu-select";
import {
  rotuloNivel,
  niveisReativacaoDaOrg,
  motivosBaseDaOrg,
  nivelDeveApareceNoMenu,
  type NivelResumo,
} from "@/lib/niveis";
import {
  reuniao,
  Reuniao,
  Sdr,
  ehImobiliario,
  ehGondolas,
  semCloserNaoImobiliario,
  RepescagemFutura,
  funilConsorcio,
  funilGondolas,
  semReuniaoNoFunil,
} from "@/lib/terminologia";
import { IconeCalendario, IconeCarta, IconeReativar } from "@/components/icons";
import { PropostaConsorcioForm } from "@/components/proposta-consorcio-form";
import type { PropostaConsorcio } from "@/lib/proposta-consorcio";
import { useLeadModalAtivo } from "@/components/contexto-lead-modal";
import { SegundoWhatsappCampos } from "@/components/segundo-whatsapp-campos";

// Funil de consórcio (Banker): o nível 3 é "Simulação enviada".
const NIVEL_SIMULACAO_ENVIADA = "3";
const NIVEL_REUNIAO_MARCADA = "4";
const NIVEL_NO_SHOW = "5";
const NIVEL_REAGENDAMENTO = "6";
const NIVEL_FOLLOW_POS_REUNIAO = "7";
const NIVEL_OPORTUNIDADES = "8";
const NIVEL_BASE = "9";
const OPCAO_OPORTUNIDADE_FUTURA = "oportunidade_futura";

// Imobiliário não separa SDR de Closer — o mesmo Corretor qualifica e faz
// a visita, não existe "passar o bastão" pra outra pessoa fechar. Por isso
// quem pode ser escolhido pra "fazer a reunião/visita" muda: mentoria
// escolhe entre quem é Closer, imobiliário escolhe entre quem é Corretor
// (mesmo valor de banco "sdr", só o rótulo troca).
function funcaoDeQuemFaz(publicoOrg: string) {
  return ehImobiliario(publicoOrg) ? "sdr" : "closer";
}

function rotuloDeQuemFaz(publicoOrg: string) {
  return ehImobiliario(publicoOrg) ? Sdr(publicoOrg) : "Closer";
}

function agoraParaInputLocal() {
  const agora = new Date();
  const local = new Date(agora.getTime() - agora.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

type Lead = {
  id: string;
  nome: string;
  telefone_e164: string | null;
  telefone2_e164?: string | null;
  telefone2_nome?: string | null;
  email: string | null;
  documento?: string | null;
  instagram: string | null;
  origem: string | null;
  quem_indicou: string | null;
  nivel_ordem: number;
  proposta_valor: number | null;
  criterio_problema: string | null;
  criterio_urgencia: string;
  criterio_capacidade: string;
  responsavel_id: string | null;
  oportunidade_futura: boolean;
  motivo_base: string | null;
  motivo_base_detalhe: string | null;
  motivo_repescagem_futura: string | null;
  status: string;
  imovel_id: string | null;
  // Proposta de consórcio (Banker) — só preenchida no funil de consórcio.
  proposta_consorcio?: PropostaConsorcio | null;
};

const campoClasse =
  "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500";
const labelClasse = "text-sm font-medium text-neutral-700";
const estadoInicial: EstadoFormulario = { erro: null };

// Dentro do pop-up (Samuel pediu), o rodapé com "Salvar alterações" sai
// daqui de dentro e é desenhado por lead-modal-conteudo.tsx, fora da coluna
// do formulário — só assim ele fica preso no rodapé do card INTEIRO ao
// rolar, e não só enquanto esse formulário (que é só a coluna da esquerda)
// ainda está visível. O botão continua submetendo esse form normalmente
// via o atributo HTML `form="<id>"`, mesmo estando fora dele no DOM.
export type EstadoRodapeSalvarLead = {
  formId: string;
  erro: string | null;
  pendente: boolean;
  travaSalvarPorCache: boolean;
  avisoGoogleAgenda: boolean;
  rotuloBotao: string;
  podeEditar: boolean;
};

// Lead na Base: o card inteiro (aberto por aqui, "por dentro") não tem
// mais nível pra escolher nem "Agendar reunião" — só esse botão, igual ao
// que já existe "por fora" no rodapé do card em base-leads-board.tsx.
// Samuel pediu: sem escolha de nível — Reativar sempre manda pra
// Pré-vendas → Novos Leads, só com o responsável (admin) e confirmar.
// Não pode ser um <form> de verdade porque esse componente já vive dentro
// do <form> principal do lead (HTML não permite form aninhado) — por
// isso o responsável fica em estado local em vez de FormData.
function BlocoReativarLead({
  leadId,
  responsavelAtualId,
  usuarios,
  souAdmin,
  publicoOrg = "mentoria",
  preSelecionarReuniao = false,
}: {
  leadId: string;
  responsavelAtualId?: string | null;
  niveisReativacao?: { ordem: number; nome: string }[];
  numerosVisiveis?: Record<number, number>;
  usuarios: { id: string; nome: string; funcao?: string | null; papel?: string | null }[];
  souAdmin: boolean;
  publicoOrg?: string;
  preSelecionarReuniao?: boolean;
}) {
  // Veio do "Reativar → Reunião marcada" do Kanban: já abre pedindo a data e
  // hora da reunião (antes o card abria sem campo nenhum e não dava pra
  // marcar — Samuel pegou isso ao vivo, 07/12/26).
  const comReuniao = preSelecionarReuniao && !semReuniaoNoFunil(publicoOrg);
  const [aberto, setAberto] = useState(comReuniao);
  const [responsavelId, setResponsavelId] = useState(responsavelAtualId ?? "");
  const [dataReuniao, setDataReuniao] = useState("");
  const [closerId, setCloserId] = useState("");
  const [pendente, iniciarTransicao] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const modalAtivo = useLeadModalAtivo();
  const blocoRef = useRef<HTMLDivElement>(null);

  // O card abre no topo e esse bloco fica lá embaixo — sem rolar sozinho a
  // pessoa não via o campo da data (Samuel reclamou, 07/12/26). Pequeno atraso
  // pra esperar o card terminar de abrir.
  useEffect(() => {
    if (!comReuniao) return;
    const t = setTimeout(() => blocoRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    return () => clearTimeout(t);
  }, [comReuniao]);

  function aoConfirmar() {
    setErro(null);
    if (comReuniao && !dataReuniao) {
      setErro(`Informe a data e hora da ${reuniao(publicoOrg)}.`);
      return;
    }
    iniciarTransicao(() => {
      const chamada = comReuniao
        ? reativarLead(
            leadId,
            Number(NIVEL_REUNIAO_MARCADA),
            souAdmin ? responsavelId : undefined,
            dataReuniao,
            closerId || null
          )
        : reativarLead(leadId, 0, souAdmin ? responsavelId : undefined);
      chamada.then((erro) => {
        setErro(erro);
        if (!erro) {
          setAberto(false);
          modalAtivo?.recarregar();
        }
      });
    });
  }

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 py-2.5 text-sm font-bold text-neutral-700 transition hover:bg-neutral-100 hover:text-neutral-900"
      >
        <IconeReativar className="h-4 w-4" />
        Reativar
      </button>
    );
  }

  return (
    <div
      ref={blocoRef}
      className={`scroll-mt-40 space-y-2 rounded-lg border p-3 ${
        comReuniao ? "border-green-300 bg-green-50/40 ring-2 ring-green-200" : "border-neutral-200 bg-neutral-50"
      }`}
    >
      <p className="text-xs font-medium text-neutral-700">
        {comReuniao
          ? `Esse lead volta direto pra "${Reuniao(publicoOrg)} marcada". Preencha quando ela vai acontecer.`
          : 'Esse lead será redirecionado para a área de Pré-vendas, na aba "Novos Leads".'}
      </p>
      {comReuniao && (
        <div className="space-y-2 rounded-md border border-green-200 bg-green-50 p-3">
          <div className="space-y-1">
            <label className="text-sm font-medium text-green-800" htmlFor="reativar_reuniao_data">
              Data e hora da {reuniao(publicoOrg)}
            </label>
            <CampoDataHora
              id="reativar_reuniao_data"
              required
              value={dataReuniao}
              onChange={setDataReuniao}
              min={agoraParaInputLocal()}
              disabled={pendente}
              className={`${campoClasse} bg-white`}
            />
          </div>
          {!semCloserNaoImobiliario(publicoOrg) && (
            <div className="space-y-1">
              <label className="text-sm font-medium text-green-800">
                {rotuloDeQuemFaz(publicoOrg)} (quem vai fazer a {reuniao(publicoOrg)})
              </label>
              <MenuSelect
                titulo={`${rotuloDeQuemFaz(publicoOrg)} da ${reuniao(publicoOrg)}`}
                placeholder="Ainda não definido"
                disabled={pendente}
                value={closerId}
                onChange={setCloserId}
                options={usuarios
                  .filter(
                    (u) =>
                      u.funcao === funcaoDeQuemFaz(publicoOrg) || (ehImobiliario(publicoOrg) && u.papel === "admin")
                  )
                  .map((u) => ({ value: u.id, label: u.nome }))}
              />
            </div>
          )}
        </div>
      )}
      {souAdmin && (
        <MenuSelect
          titulo="Quem vai ser o responsável"
          placeholder="Quem vai ser o responsável..."
          disabled={pendente}
          value={responsavelId}
          onChange={setResponsavelId}
          options={[
            { value: "", label: "— Sem responsável —" },
            ...usuarios
              .filter((u) => u.funcao === "sdr" || u.papel === "admin")
              .map((u) => ({ value: u.id, label: u.nome })),
          ]}
        />
      )}
      {erro && <p className="text-[11px] text-red-600">{erro}</p>}
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={pendente}
          onClick={aoConfirmar}
          className="flex-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
        >
          {pendente ? "Reativando..." : "Confirmar"}
        </button>
        <button
          type="button"
          onClick={() => {
            setAberto(false);
            setErro(null);
          }}
          className="rounded-md border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-100"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

export function EditarLeadForm({
  lead,
  niveis,
  numerosVisiveis,
  usuarios,
  imoveis = [],
  origens,
  souAdmin = true,
  souGerente = false,
  idsEquipeGerente = [],
  podeEditar = true,
  preSelecionarReuniao = false,
  nivelPretendido,
  reuniaoAnteriorPendente = false,
  reuniaoAnteriorSumiuPredefinido,
  publicoOrg = "mentoria",
  jaTeveReuniao = true,
  reuniaoAtivaAgendadaPara = null,
  reuniaoAtivaCloserId = null,
  googleCalendarConectado = false,
  travaSalvarPorCache = false,
  aoConfirmarTeveProposta,
  aoMudarEstadoRodape,
}: {
  lead: Lead;
  niveis: NivelResumo[];
  numerosVisiveis: Record<number, number>;
  usuarios: { id: string; nome: string; funcao?: string | null; papel?: string | null }[];
  origens: { id: string; nome: string }[];
  // Só usado no público imobiliário — pra vincular "esse lead quer esse
  // imóvel" (ver components/imovel-select.tsx). Mentoria nem chama com
  // isso preenchido.
  imoveis?: { id: string; titulo: string; bairro: string | null; cidade: string | null }[];
  souAdmin?: boolean;
  // Gerente do corretor responsável (equipes): troca o responsável, mas só por alguém da equipe dele.
  souGerente?: boolean;
  idsEquipeGerente?: string[];
  podeEditar?: boolean;
  preSelecionarReuniao?: boolean;
  // Card abriu sozinho porque o Kanban recusou o movimento (proposta não
  // registrada) — o nível que a pessoa tinha pedido já vem selecionado
  // aqui, pra "Salvar alterações" completar o movimento junto com a
  // proposta, sem precisar arrastar de novo (Samuel pegou isso ao vivo:
  // "preciso salvar duas vezes").
  nivelPretendido?: number;
  publicoOrg?: string;
  // Existe uma reunião anterior ainda "marcada" com a data já passada —
  // precisa perguntar se a pessoa sumiu ou avisou antes de remarcar.
  reuniaoAnteriorPendente?: boolean;
  // Veio do aviso que já apareceu no Kanban na hora de arrastar o card —
  // a resposta já está definida, não precisa perguntar de novo aqui dentro.
  reuniaoAnteriorSumiuPredefinido?: "sim" | "nao";
  // Esse lead já teve alguma reunião registrada alguma vez (não importa o
  // status) — usado só pra desabilitar no menu os níveis que a trava do
  // servidor ia recusar de qualquer jeito (ver sincronizarReuniao).
  jaTeveReuniao?: boolean;
  // Data da reunião que está "marcada" agora, se houver — usado só pra
  // desabilitar a opção "Sim" na pergunta "essa reunião aconteceu?" quando
  // a data ainda não chegou (mesma trava do servidor, mas visual).
  reuniaoAtivaAgendadaPara?: string | null;
  // Closer definido na reunião marcada agora, se houver — pré-preenche o
  // seletor de closer quando o lead já está em "Reunião marcada" (ver
  // bloco logo abaixo de vaiEntrarEmReuniaoMarcada).
  reuniaoAtivaCloserId?: string | null;
  // Se a EMPRESA (org) já conectou o Google Calendar — sem isso, o
  // botão nunca promete salvar na agenda, mesmo com e-mail preenchido
  // (Samuel pediu: só aparece pra quem realmente conectou).
  googleCalendarConectado?: boolean;
  // Pop-up abriu com dado de cache e a busca fresca ainda não confirmou
  // — trava "Salvar alterações" até confirmar (ver modal-lead.tsx).
  travaSalvarPorCache?: boolean;
  // Avisa o pop-up (lead-modal-conteudo.tsx) que a pessoa confirmou "teve
  // proposta" ao mover manualmente pra Follow/Oportunidades — o pop-up
  // rola até o card de Proposta e destaca, em vez de fechar sozinho.
  aoConfirmarTeveProposta?: () => void;
  // Quando passado (só dentro do pop-up), o rodapé de "Salvar alterações"
  // não é desenhado aqui — esse callback avisa o estado pra fora, e quem
  // desenha o botão de verdade é lead-modal-conteudo.tsx (ver comentário
  // acima de EstadoRodapeSalvarLead). Sem esse prop (ex.: página cheia do
  // lead, painel do imobiliário), continua tudo como sempre.
  aoMudarEstadoRodape?: (estado: EstadoRodapeSalvarLead | null) => void;
}) {
  const modalAtivo = useLeadModalAtivo();
  // Nota digitada e não adicionada: salva ela primeiro e só depois o card (Samuel,
  // 18/11/26 — antes a nota se perdia quando clicava direto em "Salvar alterações").
  const jaSalvouNotaRef = useRef(false);
  async function aoEnviarComNota(evento: React.FormEvent<HTMLFormElement>) {
    if (jaSalvouNotaRef.current) {
      jaSalvouNotaRef.current = false;
      return;
    }
    if (!temNotaPendente(lead.id)) return;
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const erro = await salvarNotaPendente(lead.id);
    if (erro) return; // a caixa de nota mostra o erro; o card não é salvo
    jaSalvouNotaRef.current = true;
    formulario.requestSubmit();
  }
  const acaoComId = atualizarLead.bind(null, lead.id, !modalAtivo);
  const [estado, acaoFormulario, pendente] = useActionState(acaoComId, estadoInicial);
  const enviandoRef = useRef(false);

  // Só roda dentro do pop-up (fora dele, quem sinaliza sucesso é o
  // redirect — ver atualizarLead). Samuel pediu explicitamente que
  // "Salvar alterações" feche o pop-up sozinho, sem precisar clicar fora.
  useEffect(() => {
    if (pendente) {
      enviandoRef.current = true;
      return;
    }
    if (enviandoRef.current) {
      enviandoRef.current = false;
      if (estado.erro === null) {
        // "Salvar alterações" sempre fecha o pop-up. Com "Teve proposta? Sim",
        // o servidor só aceita salvar depois da proposta registrada (senão
        // devolve erro e nem chega aqui), então não há mais nada pra
        // preencher — manter aberto era o bug que Samuel pegou.
        modalAtivo?.fechar();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendente, estado]);

  // Funil de consórcio (Banker): sem reunião — "Proposta iniciada" (4) e
  // "Aguardando assinatura" (7) são níveis comuns, sem data nem closer.
  const consorcio = funilConsorcio(publicoOrg);
  // Sem reunião marcada no funil (Banker e Inove Gôndolas): mesmas travas de
  // menu, sem data nem closer de reunião. A proposta de consórcio continua
  // só da Banker (usa `consorcio`).
  const semReuniao = semReuniaoNoFunil(publicoOrg);
  const gondolas = funilGondolas(publicoOrg);

  const [nivelSelecionado, setNivelSelecionado] = useState(
    preSelecionarReuniao
      ? NIVEL_REUNIAO_MARCADA
      : nivelPretendido !== undefined
        ? String(nivelPretendido)
        : String(lead.nivel_ordem)
  );

  // Rola até o campo de data sempre que a pessoa entra em "vai marcar
  // reunião" — seja porque já veio assim do botão do card (marcarReuniao),
  // seja porque clicou em "Agendar {reunião}" aqui dentro do formulário.
  // Sem isso ela abria lá em cima, obrigando a descer pra achar o que veio
  // fazer (Samuel pediu isso explicitamente).
  const camposReuniaoRef = useRef<HTMLDivElement>(null);
  const [oportunidadeFutura, setOportunidadeFutura] = useState(lead.oportunidade_futura);
  // Veio do Kanban com o nível já escolhido (nivelPretendido): as perguntas
  // "reunião aconteceu?" e "teve proposta?" já foram feitas e respondidas
  // "sim" lá (senão o card nem abria) — não pergunta de novo. Lead com
  // proposta já registrada também já responde "teve proposta" sozinho.
  const respondidoNoKanban = nivelPretendido !== undefined;
  const [reuniaoAconteceu, setReuniaoAconteceu] = useState(respondidoNoKanban ? "sim" : "");
  // "O lead era qualificado?" — só aparece quando a reunião aconteceu e não
  // teve proposta (serviço/mentoria). Já vem "Sim" marcado: o Closer só
  // troca pra "Não" se o lead realmente não era qualificado.
  const [leadQualificadoResposta, setLeadQualificadoResposta] = useState("sim");
  const [tevePropostaResposta, setTevePropostaResposta] = useState(
    respondidoNoKanban || lead.proposta_valor != null ? "sim" : ""
  );
  const [reuniaoAnteriorSumiu, setReuniaoAnteriorSumiu] = useState("");
  const [origemAtual, setOrigemAtual] = useState(lead.origem ?? "");
  const ehIndicacao = origemAtual.toLowerCase().includes("indica");
  // Toda origem de indicação: o campo "Quem indicou" fica em destaque (o nome
  // aparece no card do lead).
  const destacarQuemIndicou = ehIndicacao;
  const [motivoBaseSelecionado, setMotivoBaseSelecionado] = useState(lead.motivo_base ?? "");
  const [motivoRepescagemFutura, setMotivoRepescagemFutura] = useState(
    lead.motivo_repescagem_futura ?? ""
  );

  // Campos controlados (não só defaultValue) — sem isso, quando o
  // "Salvar alterações" falha (ex.: faltou urgência), o React reseta
  // esses campos pro valor original depois da tentativa, apagando o que
  // a pessoa tinha acabado de digitar (Samuel pegou isso ao vivo com o
  // perfil do lead sumindo). email também precisa ser controlado, senão
  // o texto do botão ("...e no Google Agenda") pode ficar desincronizado
  // do que está realmente escrito no campo depois de uma tentativa que
  // falhou.
  const [emailAtual, setEmailAtual] = useState(lead.email ?? "");
  const [quemIndicouAtual, setQuemIndicouAtual] = useState(lead.quem_indicou ?? "");
  const [criterioProblemaAtual, setCriterioProblemaAtual] = useState(lead.criterio_problema ?? "");
  const [criterioUrgenciaAtual, setCriterioUrgenciaAtual] = useState(lead.criterio_urgencia);
  const [criterioCapacidadeAtual, setCriterioCapacidadeAtual] = useState(lead.criterio_capacidade);

  // "Oportunidades futuras" não é um nível de verdade no banco — é o nível
  // 7 (Leads para fim do mês) + essa marcação. Mas o SDR quer escolher ela
  // direto no menu Nível, sem precisar primeiro escolher outro nível e
  // depois achar um checkbox separado. Por isso entra como uma opção a
  // mais dentro do <select>, logo abaixo de "Leads para fim do mês".
  function aoMudarNivel(novoValor: string) {
    if (novoValor === OPCAO_OPORTUNIDADE_FUTURA) {
      setNivelSelecionado(NIVEL_OPORTUNIDADES);
      setOportunidadeFutura(true);
    } else {
      setNivelSelecionado(novoValor);
      if (novoValor !== NIVEL_OPORTUNIDADES) setOportunidadeFutura(false);
    }
  }
  const valorMenuNivel =
    nivelSelecionado === NIVEL_OPORTUNIDADES && oportunidadeFutura
      ? OPCAO_OPORTUNIDADE_FUTURA
      : nivelSelecionado;
  const vaiEntrarEmReuniaoMarcada =
    !semReuniao &&
    nivelSelecionado === NIVEL_REUNIAO_MARCADA &&
    String(lead.nivel_ordem) !== NIVEL_REUNIAO_MARCADA;

  useEffect(() => {
    if (vaiEntrarEmReuniaoMarcada) {
      camposReuniaoRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [vaiEntrarEmReuniaoMarcada]);

  function aoClicarAgendarReuniao() {
    aoMudarNivel(NIVEL_REUNIAO_MARCADA);
  }

  const vaiEntrarEmBase =
    nivelSelecionado === NIVEL_BASE && String(lead.nivel_ordem) !== NIVEL_BASE;
  // Saindo de "Reunião marcada" pra "Follow após reunião" ou
  // "Oportunidades": a taxa de comparecimento só pode contar reunião que
  // realmente aconteceu, então confirma antes de deixar salvar.
  const vaiConfirmarReuniao =
    !semReuniao &&
    String(lead.nivel_ordem) === NIVEL_REUNIAO_MARCADA &&
    (nivelSelecionado === NIVEL_FOLLOW_POS_REUNIAO || nivelSelecionado === NIVEL_OPORTUNIDADES);
  // "Sobre o lead" só faz sentido a partir de Reunião marcada — é ali que
  // o SDR precisa preencher pra marcar a call. Antes disso (Sem conversa,
  // Em qualificação, Topou reunião sem horário) só existe "Registrar
  // nota", pra não confundir o SDR achando que precisa preencher isso
  // toda vez que só liga e anota o retorno. Uma vez preenchido, continua
  // aparecendo pra sempre, mesmo o lead indo pra No-show/Base/Oportunidade.
  // Banker (consórcio) não tem "Sobre o lead" (perfil, urgência, capacidade) —
  // Samuel pediu pra tirar (27/10/26).
  // Inove Gôndolas: o SDR preenche o perfil do lead ANTES de enviar pro Elton,
  // então o bloco já aparece a partir de "Em qualificação".
  const mostrarSobreLead = gondolas
    ? Number(nivelSelecionado) >= 2
    : !consorcio && Number(nivelSelecionado) >= Number(NIVEL_REUNIAO_MARCADA);
  // Depois de vendido, o lead saiu do funil de vez — mudar o nível dele
  // não faz mais sentido (não existe "voltar pra qualificação" de quem já
  // fechou). O valor fica travado no que já estava, só sem aparecer.
  const vendido = lead.status === "vendido";
  const nomeResponsavelAtual =
    usuarios.find((u) => u.id === lead.responsavel_id)?.nome ?? "Ninguém definido";
  // Lead na Base ou em "Repescagem futura de ICP": sem nível pra
  // escolher, sem "Agendar reunião" — só o botão "Reativar", igual nos
  // dois casos (Samuel pediu explicitamente que a Repescagem futura
  // ficasse igual à Base).
  const estaNaBase = String(lead.nivel_ordem) === NIVEL_BASE || lead.oportunidade_futura;
  // Aqui dentro do card (diferente do botão rápido do Kanban/Base, que usa
  // NIVEIS_REATIVACAO sem "Reunião marcada" porque não tem como perguntar
  // data/closer num espaço tão pequeno) dá pra reativar direto pra
  // "Reunião marcada" — o card tem espaço pra pedir data e closer.
  const niveisReativacao = niveis.filter(
    (n) =>
      niveisReativacaoDaOrg(publicoOrg).includes(n.ordem) || (!semReuniao && n.ordem === Number(NIVEL_REUNIAO_MARCADA))
  );

  // Mesmas travas de painel/lib/leads/actions.ts (sincronizarReuniao), só
  // que aplicadas aqui pra desabilitar a opção no menu em vez de deixar
  // escolher e mostrar erro só depois de clicar em "Salvar alterações".
  // Ficar no nível que já está sempre é permitido (não muda nada).
  // ehFutura = true só quando quem está checando é a opção "Repescagem
  // futura de ICP" — ela usa o mesmo nível 8 por baixo, mas não exige
  // reunião registrada (só a "Oportunidades" normal exige).
  function nivelPermitido(ordemDestino: string, ehFutura = false): boolean {
    const nivelAtual = String(lead.nivel_ordem);
    if (ordemDestino === nivelAtual) return true;
    // Consórcio não tem as travas de reunião (quais níveis existem já é
    // decidido por nivelDeveApareceNoMenu).
    if (semReuniao) return true;

    if (
      nivelAtual === NIVEL_REUNIAO_MARCADA &&
      ordemDestino !== NIVEL_NO_SHOW &&
      ordemDestino !== NIVEL_REAGENDAMENTO &&
      ordemDestino !== NIVEL_FOLLOW_POS_REUNIAO &&
      ordemDestino !== NIVEL_OPORTUNIDADES
    ) {
      return false;
    }

    // No-show e "Precisa reagendar" só existem vindo de "Reunião marcada"
    // — os dois descrevem o que aconteceu com UMA reunião marcada
    // específica, não dá pra pular pra eles de qualquer nível. Mesma trava
    // de lib/leads/actions.ts, só que aqui bloqueia antes de tentar salvar
    // (Samuel reparou que essa aqui estava faltando).
    if (
      (ordemDestino === NIVEL_NO_SHOW || ordemDestino === NIVEL_REAGENDAMENTO) &&
      nivelAtual !== NIVEL_REUNIAO_MARCADA
    ) {
      return false;
    }

    // Base e "Oportunidades futuras" ficam de fora dessa trava (Samuel
    // pediu explicitamente os dois) — só Follow e a "Oportunidades" normal
    // exigem reunião registrada.
    if (
      (ordemDestino === NIVEL_FOLLOW_POS_REUNIAO ||
        (ordemDestino === NIVEL_OPORTUNIDADES && !ehFutura && !ehImobiliario(publicoOrg))) &&
      !jaTeveReuniao
    ) {
      return false;
    }

    return true;
  }

  // Diferente de nivelPermitido (que só desabilita, deixando visível e
  // acinzentado): esses dois casos nem devem aparecer na lista. Samuel foi
  // enfático — "já aconteceu, não tem como voltar" pros níveis de antes da
  // reunião, e No-show/Reagendamento só fazem sentido saindo de "Reunião
  // marcada" — de qualquer outro nível nem é opção.
  // Delega pra lib/niveis.ts — única fonte de verdade, também usada pelo
  // "Mover para..." do celular (kanban-board.tsx), pra nunca mais os dois
  // ficarem diferentes um do outro.
  function deveApareceNoMenu(ordemDestino: string): boolean {
    return nivelDeveApareceNoMenu(lead.nivel_ordem, jaTeveReuniao, Number(ordemDestino), publicoOrg);
  }

  const saindoDeReuniaoMarcada = !semReuniao && String(lead.nivel_ordem) === NIVEL_REUNIAO_MARCADA;
  const temNivelBloqueadoPorReuniaoMarcada =
    saindoDeReuniaoMarcada && niveis.some((n) => !nivelPermitido(String(n.ordem)));

  const reuniaoAtivaEhFutura = Boolean(
    reuniaoAtivaAgendadaPara && new Date(reuniaoAtivaAgendadaPara) > new Date()
  );

  // Só faz sentido oferecer Google Agenda com a reunião MARCADA de
  // verdade (tem data pra sincronizar) — diferente de "Sobre o lead"
  // (mostrarSobreLead), que continua aparecendo em diante (Oportunidades,
  // Base) pra dar pra rever/editar o perfil. Usar mostrarSobreLead aqui
  // fazia o aviso de Google Agenda aparecer até em Oportunidades/Base,
  // onde não tem reunião nenhuma pra salvar (Samuel pegou isso ao vivo).
  // Perfil, urgência e capacidade são obrigatórios pra salvar a reunião
  // de qualquer jeito (trava do servidor, ver atualizarLead) — só o
  // e-mail é opcional. Sem a empresa ter conectado o Google Calendar, a
  // opção nem existe — nunca promete algo que não vai acontecer.
  // Cliente (lead já vendido) nunca oferece Google Agenda: a reunião já
  // aconteceu e virou venda, não tem nada pra sincronizar — o nível dele
  // pode continuar sendo "Reunião marcada" no banco, por isso só olhar o
  // nível não bastava (Samuel pegou isso ao vivo na aba Clientes).
  const emReuniaoMarcada = !semReuniao && nivelSelecionado === NIVEL_REUNIAO_MARCADA && !vendido;
  const prontoParaAgenda =
    emReuniaoMarcada && googleCalendarConectado && !!emailAtual.trim();

  const formId = `formulario-editar-lead-${lead.id}`;
  const avisoGoogleAgenda = emReuniaoMarcada && googleCalendarConectado && !prontoParaAgenda;
  const rotuloBotao = pendente
    ? "Salvando..."
    : travaSalvarPorCache
      ? "Confirmando..."
      : prontoParaAgenda
        ? "Salvar alterações e no Google Agenda"
        : "Salvar alterações";

  useEffect(() => {
    if (!aoMudarEstadoRodape) return;
    aoMudarEstadoRodape({
      formId,
      erro: estado.erro,
      pendente,
      travaSalvarPorCache,
      avisoGoogleAgenda,
      rotuloBotao,
      podeEditar,
    });
    return () => aoMudarEstadoRodape(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    formId,
    estado.erro,
    pendente,
    travaSalvarPorCache,
    avisoGoogleAgenda,
    rotuloBotao,
    podeEditar,
  ]);

  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
      <form id={formId} action={acaoFormulario} onSubmit={aoEnviarComNota} className="space-y-4">
        <fieldset disabled={!podeEditar} className="space-y-4">
        <div className="space-y-1">
          <label className={labelClasse} htmlFor="nome">
            Nome *
          </label>
          <input
            id="nome"
            name="nome"
            required
            defaultValue={lead.nome}
            className={campoClasse}
          />
        </div>

        <div className="space-y-1">
          <label className={labelClasse} htmlFor="telefone">
            {ehImobiliario(publicoOrg) ? "WhatsApp 1" : "Telefone"}
          </label>
          <input
            id="telefone"
            name="telefone"
            defaultValue={lead.telefone_e164 ?? ""}
            className={campoClasse}
          />
        </div>

        {ehImobiliario(publicoOrg) && (
          <SegundoWhatsappCampos
            telefoneInicial={lead.telefone2_e164}
            nomeInicial={lead.telefone2_nome}
            classeRotulo={labelClasse}
            classeCampo={campoClasse}
          />
        )}

        <div className="space-y-1">
          <label className={labelClasse} htmlFor="email">
            E-mail
          </label>
          <input
            id="email"
            name="email"
            type="email"
            value={emailAtual}
            onChange={(e) => setEmailAtual(e.target.value)}
            className={campoClasse}
          />
        </div>

        <div className="space-y-1">
          <label className={labelClasse} htmlFor="documento">
            CPF ou CNPJ
          </label>
          <input
            id="documento"
            name="documento"
            placeholder="Só se tiver — serve pra buscar o lead"
            defaultValue={lead.documento ?? ""}
            className={campoClasse}
          />
        </div>

        <div className="space-y-1">
          <label className={labelClasse} htmlFor="instagram">
            Instagram
          </label>
          <input
            id="instagram"
            name="instagram"
            placeholder="@usuario ou link do perfil"
            defaultValue={lead.instagram ?? ""}
            className={campoClasse}
          />
        </div>

        <div className="space-y-1">
          <label className={labelClasse}>Origem</label>
          <OrigemSelect
            origens={origens}
            valorInicial={lead.origem ?? ""}
            onChange={setOrigemAtual}
          />
        </div>

        {ehImobiliario(publicoOrg) && (
          <div className="space-y-1">
            <label className={labelClasse}>Imóvel de interesse</label>
            <ImovelSelect imoveis={imoveis} valorInicial={lead.imovel_id} />
          </div>
        )}

        {ehIndicacao && (
          <div
            className={`space-y-1 ${
              destacarQuemIndicou
                ? "rounded-lg border-2 border-amber-400 bg-amber-50 p-3 dark:border-amber-500 dark:bg-amber-950/30"
                : ""
            }`}
          >
            <label
              className={`${labelClasse} ${
                destacarQuemIndicou ? "font-bold text-amber-800 dark:text-amber-300" : ""
              }`}
              htmlFor="quem_indicou"
            >
              {destacarQuemIndicou ? "⚠️ Escreva quem indicou" : "Quem indicou?"}
            </label>
            {destacarQuemIndicou && (
              <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                O nome de quem indicou aparece no card do lead, na frente da origem.
              </p>
            )}
            <textarea
              id="quem_indicou"
              name="quem_indicou"
              rows={3}
              value={quemIndicouAtual}
              onChange={(e) => setQuemIndicouAtual(e.target.value)}
              placeholder="Nome de quem indicou, características, se já é cliente..."
              className={`${campoClasse} ${destacarQuemIndicou ? "border-amber-400 bg-white" : ""}`}
            />
            <p className="text-xs text-neutral-400">
              Fica salvo aqui — não precisa digitar de novo da próxima vez.
            </p>
          </div>
        )}

        <div className="space-y-1">
          <label className={labelClasse} htmlFor="responsavel_id">
            Responsável
          </label>
          {souAdmin || souGerente ? (
            <>
              {/* Samuel (16/11/26): o "key" refaz o campo quando o responsável
                  muda por fora (ex.: botão "Passar pra outro SDR") — antes ele
                  ficava mostrando o responsável antigo e, ao salvar, mandava o
                  lead de volta pra ele. */}
              <ResponsavelSelect
                key={lead.responsavel_id ?? "sem-responsavel"}
                usuarios={souAdmin ? usuarios : usuarios.filter((u) => idsEquipeGerente.includes(u.id))}
                valorInicial={lead.responsavel_id}
                funcaoFiltro="sdr"
                permiteVazio={souAdmin}
                incluirAdmins={souAdmin}
              />
              <input type="hidden" name="responsavel_inicial" value={lead.responsavel_id ?? ""} />
            </>
          ) : (
            <p className={`${campoClasse} bg-neutral-50 text-neutral-600`}>
              {nomeResponsavelAtual}{" "}
              <span className="text-xs text-neutral-400">
                (só um admin pode reatribuir o lead)
              </span>
            </p>
          )}
        </div>

        {vendido ? (
          <input type="hidden" name="nivel_ordem" value={nivelSelecionado} />
        ) : estaNaBase ? (
          <>
            <input type="hidden" name="nivel_ordem" value={nivelSelecionado} />
            <BlocoReativarLead
              leadId={lead.id}
              responsavelAtualId={lead.responsavel_id}
              usuarios={usuarios}
              souAdmin={souAdmin}
              publicoOrg={publicoOrg}
              preSelecionarReuniao={preSelecionarReuniao}
            />
          </>
        ) : (
        <div className="space-y-1.5">
          {/* Samuel pediu: o Nível estava difícil de achar dentro do card —
              agora fica num cartão azul com título grande e o seletor
              maior, que chama o olho logo de cara. */}
          <div className="space-y-2 rounded-xl border-2 border-blue-200 bg-blue-50 p-4">
          <label className="block text-lg font-extrabold tracking-tight text-neutral-900" htmlFor="nivel_ordem">
            Nível do lead
          </label>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <MenuSelect
                id="nivel_ordem"
                variante="destaque"
                value={valorMenuNivel}
                onChange={aoMudarNivel}
                buscar={false}
                options={niveis
                  .filter(
                    (nivel) =>
                      // Base saiu daqui — agora só se move pra lá arrastando
                      // o card até o botão "Base de leads" (Samuel pediu,
                      // pra centralizar o fluxo num só lugar, com o motivo
                      // obrigatório). Continua existindo no "Mover para..."
                      // rápido do celular (sem mouse não dá pra arrastar).
                      String(nivel.ordem) !== NIVEL_BASE &&
                      (semReuniao ||
                        String(nivel.ordem) !== NIVEL_REUNIAO_MARCADA ||
                        String(lead.nivel_ordem) === NIVEL_REUNIAO_MARCADA ||
                        // Acabou de clicar em "Agendar reunião" — mesmo essa
                        // opção não aparecendo mais na lista normal, o campo
                        // precisa mostrar "Reuniões marcadas" selecionado
                        // (não "Selecione..."), pra ficar claro o que vai
                        // acontecer e dar pra trocar de volta se quiser.
                        nivelSelecionado === NIVEL_REUNIAO_MARCADA) &&
                      // Nível 8 sempre passa aqui, mesmo sem reunião — é o
                      // flatMap logo abaixo que decide entre mostrar só a
                      // "Repescagem futura" ou as duas opções, porque as
                      // duas nascem dessa mesma linha (ver comentário lá).
                      (String(nivel.ordem) === NIVEL_OPORTUNIDADES ||
                        deveApareceNoMenu(String(nivel.ordem)))
                  )
                  .flatMap((nivel) => {
                    const opcao = {
                      value: String(nivel.ordem),
                      label: rotuloNivel(nivel, numerosVisiveis[nivel.ordem]),
                      disabled: !nivelPermitido(String(nivel.ordem)),
                    };
                    if (String(nivel.ordem) !== NIVEL_OPORTUNIDADES) return [opcao];
                    // Inove Gôndolas não tem Oportunidades nem Repescagem futura.
                    if (gondolas) return [];
                    const futura = {
                      value: OPCAO_OPORTUNIDADE_FUTURA,
                      label: RepescagemFutura(publicoOrg),
                      disabled: !nivelPermitido(NIVEL_OPORTUNIDADES, true),
                      indentado: true,
                    };
                    // A "Oportunidades" normal exige reunião registrada —
                    // sem isso só sobra a "Repescagem futura", que não exige
                    // (Samuel pediu essa exceção explicitamente).
                    // Imobiliário: "Leads em negociação" não exige visita.
                    if ((!jaTeveReuniao && !ehImobiliario(publicoOrg)) || semReuniao) return [futura];
                    return [opcao, futura];
                  })}
              />
            </div>
            {/* "Reuniões marcadas" saiu da lista de opções — tem campo
                próprio (data, closer) que não cabe num clique só, então
                vira um botão dedicado do lado do SELETOR de nível (não só
                do título) — Samuel confirmou essa posição depois de ver
                ao vivo, maior e destacado igual o botão do card. */}
            {/* Inove Gôndolas: no lugar de "Agendar reunião", o SDR envia o lead
                pro closer (Elton) — o nível passa a ser "Leads para o Elton" e,
                ao salvar, ele vira o responsável. */}
            {!vendido && gondolas && Number(lead.nivel_ordem) < 3 && nivelSelecionado !== "3" && (
              <button
                type="button"
                onClick={() => aoMudarNivel("3")}
                className="flex shrink-0 items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-sm font-bold text-neutral-700 transition hover:bg-neutral-100 hover:text-neutral-900"
              >
                <IconeCarta className="h-4 w-4" />
                Enviar para {usuarios.find((u) => u.funcao === "closer")?.nome ?? "o closer"}
              </button>
            )}
            {!vendido && !semReuniao && String(lead.nivel_ordem) !== NIVEL_REUNIAO_MARCADA && (
              <button
                type="button"
                onClick={aoClicarAgendarReuniao}
                className="flex shrink-0 items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-sm font-bold text-neutral-700 transition hover:bg-neutral-100 hover:text-neutral-900"
              >
                <IconeCalendario className="h-4 w-4" />
                Agendar {reuniao(publicoOrg)}
              </button>
            )}
          </div>
          </div>
          <input type="hidden" name="nivel_ordem" value={nivelSelecionado} />

          {consorcio &&
            !vendido &&
            (nivelSelecionado === NIVEL_SIMULACAO_ENVIADA ||
              nivelSelecionado === NIVEL_REUNIAO_MARCADA ||
              nivelSelecionado === NIVEL_FOLLOW_POS_REUNIAO) && (
              <PropostaConsorcioForm
                key={`proposta-${lead.id}`}
                inicial={lead.proposta_consorcio ?? null}
                soSimulacao={nivelSelecionado === NIVEL_SIMULACAO_ENVIADA}
              />
            )}

          {temNivelBloqueadoPorReuniaoMarcada && (
            <p className="text-xs text-neutral-400">
              Alguns níveis estão bloqueados: saindo de &quot;{Reuniao(publicoOrg)} marcada&quot; só
              dá pra ir pra &quot;No-show&quot;, &quot;Precisa reagendar&quot;, &quot;Follow após reunião&quot; ou
              &quot;Oportunidades&quot;.
            </p>
          )}
          {vaiEntrarEmReuniaoMarcada && (
            <div
              ref={camposReuniaoRef}
              className="mt-2 scroll-mt-40 space-y-3 rounded-md border border-green-200 bg-green-50 p-3"
            >
              {souAdmin ? (
                <div className="space-y-1">
                <label className="text-sm font-medium text-green-800" htmlFor="marcada_em">
                  Data em que foi marcada
                </label>
                <CampoDataHora
                  id="marcada_em"
                  name="marcada_em"
                  required
                  defaultValue={agoraParaInputLocal()}
                  className={`${campoClasse} bg-white`}
                />
                <p className="text-xs text-green-700">
                  Já vem preenchido com agora — troque se estiver registrando
                  uma {reuniao(publicoOrg)} que foi marcada em outro dia.
                </p>
              </div>
              ) : (
                <p className="text-xs text-green-700">
                  Essa {reuniao(publicoOrg)} fica registrada como marcada <strong>hoje, agora</strong>.
                  Preencha só a data e hora de quando ela vai acontecer.
                </p>
              )}

              <div className="space-y-1">
                <label className="text-sm font-medium text-green-800" htmlFor="reuniao_data">
                  Data e hora da {reuniao(publicoOrg)}
                </label>
                <CampoDataHora
                  id="reuniao_data"
                  name="reuniao_data"
                  required
                  min={agoraParaInputLocal()}
                  className={`${campoClasse} bg-white`}
                />
              </div>

              {!semCloserNaoImobiliario(publicoOrg) && (
              <div className="space-y-1">
                <label className="text-sm font-medium text-green-800" htmlFor="closer_id">
                  {rotuloDeQuemFaz(publicoOrg)} (quem vai fazer a {reuniao(publicoOrg)})
                </label>
                <ResponsavelSelect
                  usuarios={usuarios}
                  name="closer_id"
                  placeholder="Ainda não definido"
                  funcaoFiltro={funcaoDeQuemFaz(publicoOrg)}
                  // Imobiliário: o gerente (admin) também faz visita — Samuel
                  // pediu pra poder se escolher na lista, não só os corretores.
                  incluirAdmins={ehImobiliario(publicoOrg)}
                />
              </div>
              )}

              {reuniaoAnteriorPendente && reuniaoAnteriorSumiuPredefinido && (
                <>
                  <input
                    type="hidden"
                    name="reuniao_anterior_sumiu"
                    value={reuniaoAnteriorSumiuPredefinido}
                  />
                  <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700">
                    {reuniaoAnteriorSumiuPredefinido === "sim"
                      ? "Você já confirmou no aviso: a pessoa sumiu, não avisou nada."
                      : "Você já confirmou no aviso: ela avisou antes que precisava remarcar."}
                  </p>
                </>
              )}

              {reuniaoAnteriorPendente && !reuniaoAnteriorSumiuPredefinido && (
                <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3">
                  <p className="text-sm font-medium text-amber-800">
                    Esse lead tem uma {reuniao(publicoOrg)} anterior marcada que já
                    passou da data. O que aconteceu?
                  </p>
                  <div className="flex flex-col gap-2">
                    <label className="flex items-center gap-1.5 text-sm text-amber-800">
                      <input
                        type="radio"
                        name="reuniao_anterior_sumiu"
                        value="sim"
                        checked={reuniaoAnteriorSumiu === "sim"}
                        onChange={() => setReuniaoAnteriorSumiu("sim")}
                        required
                      />
                      A pessoa sumiu, não avisou nada
                    </label>
                    <label className="flex items-center gap-1.5 text-sm text-amber-800">
                      <input
                        type="radio"
                        name="reuniao_anterior_sumiu"
                        value="nao"
                        checked={reuniaoAnteriorSumiu === "nao"}
                        onChange={() => setReuniaoAnteriorSumiu("nao")}
                      />
                      Ela avisou antes que precisava remarcar
                    </label>
                  </div>
                  <p className="text-xs text-amber-700">
                    Só quem sumiu sem avisar conta como no-show na métrica de
                    comparecimento.
                  </p>
                </div>
              )}
            </div>
          )}

          {!vaiEntrarEmReuniaoMarcada &&
            !semReuniao &&
            !semCloserNaoImobiliario(publicoOrg) &&
            nivelSelecionado === NIVEL_REUNIAO_MARCADA &&
            String(lead.nivel_ordem) === NIVEL_REUNIAO_MARCADA && (
              <div className="mt-2 space-y-1 rounded-md border border-green-200 bg-green-50 p-3">
                <label className="text-sm font-medium text-green-800" htmlFor="closer_id">
                  {rotuloDeQuemFaz(publicoOrg)} (quem vai fazer a {reuniao(publicoOrg)})
                </label>
                <ResponsavelSelect
                  usuarios={usuarios}
                  valorInicial={reuniaoAtivaCloserId}
                  name="closer_id"
                  placeholder="Ainda não definido"
                  funcaoFiltro={funcaoDeQuemFaz(publicoOrg)}
                  // Imobiliário: o gerente (admin) também faz visita — Samuel
                  // pediu pra poder se escolher na lista, não só os corretores.
                  incluirAdmins={ehImobiliario(publicoOrg)}
                />
              </div>
            )}

          {vaiConfirmarReuniao && respondidoNoKanban && (
            <>
              <input type="hidden" name="reuniao_aconteceu" value="sim" />
              <input type="hidden" name="teve_proposta" value="sim" />
            </>
          )}

          {vaiConfirmarReuniao && !respondidoNoKanban && (
            <div
              className={`mt-2 space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 ${
                reuniaoAconteceu === "" ? "destaque-proposta" : ""
              }`}
            >
              <p className="text-sm font-medium text-amber-800">
                Essa {reuniao(publicoOrg)} realmente aconteceu?
              </p>
              <div className="flex gap-4">
                <label
                  className={`flex items-center gap-1.5 text-sm text-amber-800 ${reuniaoAtivaEhFutura ? "opacity-40" : ""}`}
                >
                  <input
                    type="radio"
                    name="reuniao_aconteceu"
                    value="sim"
                    checked={reuniaoAconteceu === "sim"}
                    onChange={() => setReuniaoAconteceu("sim")}
                    disabled={reuniaoAtivaEhFutura}
                    required
                  />
                  Sim
                </label>
                <label className="flex items-center gap-1.5 text-sm text-amber-800">
                  <input
                    type="radio"
                    name="reuniao_aconteceu"
                    value="nao"
                    checked={reuniaoAconteceu === "nao"}
                    onChange={() => setReuniaoAconteceu("nao")}
                  />
                  Não
                </label>
              </div>
              {reuniaoAtivaEhFutura ? (
                <p className="text-xs text-amber-700">
                  &quot;Sim&quot; está bloqueado porque essa {reuniao(publicoOrg)} está marcada pra
                  uma data que ainda não chegou (
                  {new Date(reuniaoAtivaAgendadaPara!).toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}
                  ) — confira se a data está certa.
                </p>
              ) : oportunidadeFutura ? (
                <p className="text-xs text-amber-700">
                  Marcando &quot;Não&quot;, a reunião fica registrada como não realizada — mas o
                  lead ainda pode ir pra {RepescagemFutura(publicoOrg)} (marque a opção logo
                  abaixo).
                </p>
              ) : (
                <p className="text-xs text-amber-700">
                  Se marcar &quot;Não&quot;, o lead continua em &quot;{Reuniao(publicoOrg)} marcada&quot;
                  — mova pra &quot;No-show&quot; ou &quot;Precisa reagendar&quot; se for o caso.
                </p>
              )}
            </div>
          )}

          {vaiConfirmarReuniao && !respondidoNoKanban && reuniaoAconteceu === "sim" && (
            <div
              className={`mt-2 space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 ${
                tevePropostaResposta === "" ? "destaque-proposta" : ""
              }`}
            >
              <p className="text-sm font-medium text-amber-800">
                Essa {reuniao(publicoOrg)} teve proposta?
              </p>
              <div className="flex gap-4">
                <label className="flex items-center gap-1.5 text-sm text-amber-800">
                  <input
                    type="radio"
                    name="teve_proposta"
                    value="sim"
                    checked={tevePropostaResposta === "sim"}
                    onChange={() => {
                      setTevePropostaResposta("sim");
                      // Já acende a Proposta lá no menu lateral na hora,
                      // não só depois de salvar — Samuel pediu esse
                      // feedback imediato.
                      aoConfirmarTeveProposta?.();
                    }}
                    required
                  />
                  Sim
                </label>
                <label className="flex items-center gap-1.5 text-sm text-amber-800">
                  <input
                    type="radio"
                    name="teve_proposta"
                    value="nao"
                    checked={tevePropostaResposta === "nao"}
                    onChange={() => setTevePropostaResposta("nao")}
                  />
                  Não
                </label>
              </div>
              {tevePropostaResposta === "sim" && (
                <p className="text-xs text-amber-700">
                  Depois de salvar, registre a proposta no menu lateral à direita.
                </p>
              )}
            </div>
          )}

          {vaiConfirmarReuniao &&
            !respondidoNoKanban &&
            !ehImobiliario(publicoOrg) &&
            reuniaoAconteceu === "sim" &&
            tevePropostaResposta === "nao" && (
              <div className="mt-2 space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-medium text-amber-800">O lead era qualificado?</p>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 text-sm text-amber-800">
                    <input
                      type="radio"
                      name="lead_qualificado"
                      value="sim"
                      checked={leadQualificadoResposta === "sim"}
                      onChange={() => setLeadQualificadoResposta("sim")}
                    />
                    Sim
                  </label>
                  <label className="flex items-center gap-1.5 text-sm text-amber-800">
                    <input
                      type="radio"
                      name="lead_qualificado"
                      value="nao"
                      checked={leadQualificadoResposta === "nao"}
                      onChange={() => setLeadQualificadoResposta("nao")}
                    />
                    Não
                  </label>
                </div>
              </div>
            )}

          {nivelSelecionado === NIVEL_OPORTUNIDADES && (
            <div className="mt-2 rounded-md border border-green-200 bg-green-50 p-3">
              <label className="flex items-start gap-2 text-sm text-green-800">
                <input
                  type="checkbox"
                  name="oportunidade_futura"
                  checked={oportunidadeFutura}
                  onChange={(e) => setOportunidadeFutura(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  {ehImobiliario(publicoOrg) ? (
                    <>
                      {RepescagemFutura(publicoOrg)} — fez a {reuniao(publicoOrg)}, é um bom
                      perfil de comprador, mas não está podendo investir nesse mês.
                    </>
                  ) : (
                    <>
                      {RepescagemFutura(publicoOrg)} — fez a {reuniao(publicoOrg)}, é ICP qualificado
                      (perfil de cliente ideal), mas não está podendo investir nesse mês.
                    </>
                  )}
                </span>
              </label>
              {oportunidadeFutura && (
                <div className="mt-2 space-y-1">
                  <label
                    className="text-xs font-medium text-green-800"
                    htmlFor="motivo_repescagem_futura"
                  >
                    Por que ele está indo pra {RepescagemFutura(publicoOrg)}?
                  </label>
                  <textarea
                    id="motivo_repescagem_futura"
                    name="motivo_repescagem_futura"
                    rows={2}
                    required
                    value={motivoRepescagemFutura}
                    onChange={(e) => setMotivoRepescagemFutura(e.target.value)}
                    placeholder="Ex.: fechou o orçamento do mês, só decide em janeiro..."
                    className="w-full rounded-md border border-green-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              )}
            </div>
          )}

          {vaiEntrarEmBase && (
            <div className="mt-2 space-y-1 rounded-md border border-neutral-300 bg-neutral-50 p-3">
              <label className="text-sm font-medium text-neutral-700" htmlFor="motivo_base">
                Por que esse lead está indo pra Base?
              </label>
              <input type="hidden" name="motivo_base" value={motivoBaseSelecionado} />
              <MenuSelect
                id="motivo_base"
                value={motivoBaseSelecionado}
                onChange={setMotivoBaseSelecionado}
                placeholder="Selecione o motivo..."
                options={motivosBaseDaOrg(publicoOrg).map((motivo) => ({
                  value: motivo.valor,
                  label: motivo.nome,
                }))}
              />

              {motivoBaseSelecionado === "desqualificado" && (
                <div className="space-y-1 pt-1">
                  <label className="text-xs font-medium text-neutral-700" htmlFor="motivo_base_detalhe">
                    Por que esse lead está desqualificado? Descreva o perfil dele.
                  </label>
                  <textarea
                    id="motivo_base_detalhe"
                    name="motivo_base_detalhe"
                    required
                    rows={3}
                    defaultValue={lead.motivo_base_detalhe ?? ""}
                    placeholder={
                      ehGondolas(publicoOrg)
                        ? "Ex.: loja pequena, sem previsão de reforma nem verba — não é o perfil agora."
                        : ehImobiliario(publicoOrg)
                          ? "Ex.: só queria saber o preço por curiosidade, sem orçamento pra comprar agora — não é o perfil do imóvel."
                          : "Ex.: não tem equipe de vendas hoje, só corretor autônomo — não é o perfil da mentoria agora."
                    }
                    className={campoClasse}
                  />
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {mostrarSobreLead ? (
          <fieldset className="space-y-3 rounded-md border border-neutral-200 bg-neutral-50 p-3">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
              Sobre o lead
            </legend>

            <div className="space-y-1">
              <label className={labelClasse} htmlFor="criterio_problema">
                {ehGondolas(publicoOrg)
                  ? "Informações do lead — como é o negócio dele?"
                  : "Me conte sobre o lead — qual é o perfil dele?"}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(ehGondolas(publicoOrg)
                  ? [
                      "Tipo de loja",
                      "Tamanho da loja",
                      "Quantas gôndolas precisa",
                      "Loja nova ou reforma",
                      "Quem decide a compra",
                    ]
                  : [
                      "Situação hoje",
                      "O que já tentou",
                      ehImobiliario(publicoOrg) ? "Que tipo de imóvel deseja" : "Onde quer chegar",
                      "Autonomia de decisão",
                    ]
                ).map((dica) => (
                  <span
                    key={dica}
                    className="rounded-full bg-neutral-200 px-2.5 py-0.5 text-xs text-neutral-600"
                  >
                    {dica}
                  </span>
                ))}
              </div>
              <textarea
                id="criterio_problema"
                name="criterio_problema"
                rows={4}
                value={criterioProblemaAtual}
                onChange={(e) => setCriterioProblemaAtual(e.target.value)}
                className={`${campoClasse} bg-white`}
              />
            </div>

            {/* Inove Gôndolas (Samuel, 04/11/26): só o campo descritivo, sem
                urgência nem verba. Os valores antigos seguem guardados. */}
            {gondolas && (
              <>
                <input type="hidden" name="criterio_urgencia" value={lead.criterio_urgencia} />
                <input type="hidden" name="criterio_capacidade" value={lead.criterio_capacidade} />
              </>
            )}

            {!gondolas && (
            <div className="space-y-1">
              <label className={labelClasse} htmlFor="criterio_urgencia">
                {ehGondolas(publicoOrg)
                  ? "Quando precisa das gôndolas?"
                  : ehImobiliario(publicoOrg)
                    ? "Tem urgência em comprar o imóvel?"
                    : "Tem urgência em resolver"}
              </label>
              <MenuSelect
                id="criterio_urgencia"
                name="criterio_urgencia"
                value={criterioUrgenciaAtual}
                onChange={setCriterioUrgenciaAtual}
                buscar={false}
                options={
                  ehGondolas(publicoOrg)
                    ? [
                        { value: "desconhecida", label: "Ainda não sei" },
                        { value: "alta", label: "Alta — loja nova ou reforma em andamento" },
                        { value: "media", label: "Média — vai comprar nos próximos meses" },
                        { value: "baixa", label: "Baixa — só pesquisando preço" },
                      ]
                    : [
                        { value: "desconhecida", label: "Ainda não sei" },
                        { value: "alta", label: "Alta" },
                        { value: "media", label: "Média" },
                        { value: "baixa", label: "Baixa" },
                      ]
                }
              />
            </div>

            )}

            {!gondolas && (
            <div className="space-y-1">
              <label className={labelClasse} htmlFor="criterio_capacidade">
                {ehGondolas(publicoOrg)
                  ? "Tem verba para investir nas gôndolas?"
                  : ehImobiliario(publicoOrg)
                    ? "Consegue pagar o imóvel desejado?"
                    : "Consegue pagar a solução"}
              </label>
              <MenuSelect
                id="criterio_capacidade"
                name="criterio_capacidade"
                value={criterioCapacidadeAtual}
                onChange={setCriterioCapacidadeAtual}
                buscar={false}
                options={
                  ehGondolas(publicoOrg)
                    ? [
                        { value: "desconhecida", label: "Ainda não sei" },
                        { value: "sim", label: "Sim — tem verba" },
                        { value: "parcial", label: "Parcial — precisa de prazo ou parcelas" },
                        { value: "nao", label: "Não — sem verba agora" },
                      ]
                    : [
                        { value: "desconhecida", label: "Ainda não sei" },
                        { value: "sim", label: "Sim" },
                        { value: "parcial", label: "Parcial" },
                        { value: "nao", label: "Não" },
                      ]
                }
              />
            </div>
            )}
          </fieldset>
        ) : (
          <>
            <input type="hidden" name="criterio_problema" value={lead.criterio_problema ?? ""} />
            <input type="hidden" name="criterio_urgencia" value={lead.criterio_urgencia} />
            <input type="hidden" name="criterio_capacidade" value={lead.criterio_capacidade} />
          </>
        )}
      </fieldset>

        {!aoMudarEstadoRodape && (
          <div className="sticky bottom-0 -mx-6 -mb-6 space-y-2 rounded-b-lg border-t border-neutral-200 bg-white px-6 py-4">
            {estado.erro && (
              <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-600">
                {estado.erro}
              </p>
            )}

            {avisoGoogleAgenda && (
              <p className="destaque-proposta rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Sem o e-mail do lead, salva só no CRM (não vai pro Google Agenda).
              </p>
            )}

            {travaSalvarPorCache && (
              <p className="text-xs text-neutral-400">
                Confirmando dados mais recentes desse lead...
              </p>
            )}

            {podeEditar && (
              <button
                type="submit"
                disabled={pendente || travaSalvarPorCache}
                className="w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
              >
                {rotuloBotao}
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
}
