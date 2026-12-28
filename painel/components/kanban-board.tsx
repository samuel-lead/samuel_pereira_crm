"use client";

import { BotaoAtenderLeadAgora } from "@/components/atender-lead-agora-card";
import { rotuloDoAnuncio, type AnuncioLead } from "@/lib/iscas/anuncio";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  corDoNivel,
  numerarNiveis,
  rotuloNivel,
  nivelDeveApareceNoMenu,
  posicaoNoFunil,
  ORDEM_OPORTUNIDADE_FUTURA,
  motivosBaseDaOrg,
  MOTIVOS_BASE,
  type NivelResumo,
} from "@/lib/niveis";
import { moverLeadNivel, reativarLead, marcarProximoContato } from "@/lib/leads/actions";
import { linkWhatsApp, abrirWhatsApp } from "@/lib/whatsapp";
import { diasDesde, diasUteisDesde } from "@/lib/datas";
import { formatarTelefone, handleInstagram, linkInstagram, origemParaCard } from "@/lib/texto";
import {
  IconeWhatsapp,
  IconeInstagram,
  IconeAtividade,
  IconeTelefone,
  IconeTag,
  IconeCalendario,
  IconeCarta,
  IconeMoeda,
  IconeReativar,
  IconeCasa,
} from "@/components/icons";
import { AvatarLead } from "@/components/avatar-lead";
import { CampoDataHora } from "@/components/campo-data-hora";
import { MenuSelect } from "@/components/menu-select";
import { ResponsavelSelect } from "@/components/responsavel-select";
import { Sdr, Reuniao, reuniao, RepescagemFutura, Receita, ehImobiliario, funilConsorcio, funilGondolas, semReuniaoNoFunil } from "@/lib/terminologia";
import { useConfirmacaoTravaTela } from "@/components/confirmacao-modal";
import { useAbrirLeadModal } from "@/components/contexto-lead-modal";
import { prefetchLead } from "@/lib/leads/cache-lead";

const NIVEL_REUNIAO_MARCADA = 4;
const NIVEL_NO_SHOW = 5;
const NIVEL_REAGENDAMENTO = 6;
const NIVEL_FOLLOW_POS_REUNIAO = 7;
const NIVEL_REUNIAO_FEITA = 8;
const NIVEL_BASE = 9;

type LeadResumo = {
  id: string;
  nome: string;
  telefone_e164: string | null;
  telefone2_e164?: string | null;
  telefone2_nome?: string | null;
  instagram?: string | null;
  foto_url?: string | null;
  origem: string | null;
  quem_indicou?: string | null;
  nivel_ordem: number;
  responsavel_id: string | null;
  // Quem criou o lead (o SDR de origem). Na Inove Gôndolas, onde não há
  // reunião, é o que mostra "veio do Luciano" depois que o lead vai pro Elton.
  usuario_id?: string | null;
  sdr_abordagem_id?: string | null;
  declarado_em?: string;
  entrou_nivel_em?: string;
  ultima_atividade_em?: string;
  valor_venda?: number | null;
  receita_venda?: number | null;
  produto?: string | null;
  proposta_valor?: number | null;
  proximo_follow_em?: string | null;
  reuniao_agendada_para?: string | null;
  // "Repescagem futura de ICP" — o lead fica de propósito esperando ser
  // retomado depois, nunca conta como parado.
  oportunidade_futura?: boolean;
  // Existe uma reunião anterior ainda "marcada" com a data já passada —
  // ao arrastar esse lead pra "Reunião marcada" de novo, precisa perguntar
  // se a pessoa sumiu ou avisou antes de remarcar (ver sincronizarReuniao).
  temReuniaoAnteriorPendente?: boolean;
  // Só existe pra lead que veio de uma isca (respondeu o questionário) —
  // "super_qualificado" | "qualificado" | "desqualificado" | null.
  nivelQualificacao?: string | null;
  // Lead de tráfego (Veend): a responsável é cobrada no WhatsApp até confirmar o atendimento.
  atendimento_rapido?: boolean;
  anuncio_info?: AnuncioLead | null;
  primeiro_contato_em?: string | null;
  // A reunião realizada mais recente foi marcada como "não qualificada".
  naoQualificado?: boolean;
  // Uma vez reativado da Base, fica marcado pra sempre — não é um estado
  // que "acaba", é um fato histórico que ajuda a entender o lead.
  reativado_da_base_em?: string | null;
  reativado_origem?: string | null;
  // Passou pelo funil Farming (e já saiu dele, ex.: marcou reunião) — mostra o selo "Veio do Farming".
  farming_origem?: boolean | null;
  farming_motivo_base?: string | null;
  farming_motivo_detalhe?: string | null;
  funil?: string | null;
  // Já teve alguma reunião registrada alguma vez (não importa o status) —
  // usado só pelo "Mover para..." do celular, pra aplicar exatamente a
  // mesma trava do menu Nível dentro do card (ver nivelDeveApareceNoMenu).
  jaTeveReuniao?: boolean;
  // Só existe no público imobiliário — imóvel vinculado ao lead (ver
  // components/imovel-select.tsx). Cópia do card do CRM 100Bug, pedido do
  // Samuel: foto do imóvel no card do Kanban.
  imovel?: { titulo: string; foto_url: string | null } | null;
};

const SELO_QUALIFICACAO: Record<string, { texto: string; classe: string }> = {
  super_qualificado: { texto: "Super qualificado", classe: "bg-violet-100 text-violet-700" },
  qualificado: { texto: "Qualificado", classe: "bg-green-100 text-green-700" },
  desqualificado: { texto: "Desqualificado", classe: "bg-neutral-100 text-neutral-500" },
};

// Nomes de nível tipo "No Show (Marcou reunião e sumiu)" não cabem
// inteiros na coluna do Kanban — separa o "(...)" pra mostrar bem menor
// embaixo do nome principal, em vez de cortar tudo com "...".
function separarExplicacao(nome: string): { titulo: string; explicacao: string | null } {
  const indice = nome.indexOf(" (");
  if (indice === -1 || !nome.endsWith(")")) {
    return { titulo: nome, explicacao: null };
  }
  return { titulo: nome.slice(0, indice), explicacao: nome.slice(indice + 1) };
}

function formatarDataHora(iso: string) {
  // Sem timeZone explícito, o servidor formata no fuso dele (UTC na
  // Vercel), não no do Brasil — todo mundo aqui é do Brasil, fixa o fuso.
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Mesmo padrão "Hoje/Amanhã/Dia da semana, DD/MM, HH:mm" já usado nas
// Próximas reuniões do dashboard e nos Leads recentes — Samuel pediu pra
// mostrar o dia da semana da reunião aqui no card também, igual lá.
function formatarDataHoraComDia(iso: string) {
  const data = new Date(iso);
  const hoje = new Date();
  const amanha = new Date(hoje.getTime() + 24 * 60 * 60 * 1000);
  const mesmodia = (a: Date, b: Date) =>
    a.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) ===
    b.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  const hora = data.toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });

  if (mesmodia(data, hoje)) return `Hoje, ${hora}`;
  if (mesmodia(data, amanha)) return `Amanhã, ${hora}`;

  const diaSemana = data.toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
  });
  const diaSemanaCapitalizado = diaSemana.charAt(0).toUpperCase() + diaSemana.slice(1);
  const dataCurta = data.toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
  });
  return `${diaSemanaCapitalizado}, ${dataCurta}, ${hora}`;
}

// Texto do "Hoje / 1d / 2d" do card. O número de dias úteis só aumenta depois de
// 24h completas (de propósito, pro alarme de "parado"), então um lead de ontem às
// 19h ainda marcava "Hoje"/"0d" até às 19h de hoje. Pra LER na tela, vale o dia do
// calendário: se não é hoje, mostra pelo menos "1d" (Samuel, 08/12/26).
function rotuloDias(dataIso: string | undefined, diasUteis: number) {
  if (!dataIso) return diasUteis;
  return diasDesde(dataIso) === 0 ? 0 : Math.max(diasUteis, 1);
}

function diasSemAtividade(ultimaAtividadeEm?: string) {
  if (!ultimaAtividadeEm) return 0;
  return diasUteisDesde(ultimaAtividadeEm);
}

// "Dias na fase" (cópia do card do CRM 100Bug) — diferente de "dias sem
// atividade": conta desde que o lead ENTROU nessa coluna, mesmo que
// alguém tenha mexido nele ontem. Só mostrado no imobiliário.
function diasNaFase(entrouNivelEm?: string) {
  if (!entrouNivelEm) return 0;
  return diasUteisDesde(entrouNivelEm);
}

function formatarMoeda(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// Botão de rodapé do card em "Repescagem futura de ICP" — igual ao
// "Reativar" da Base (mesmo componente, mesma trava), só que aqui dentro
// do rodapé do card do Kanban em vez do card da Base (Samuel pediu que
// ficasse igual: sem "Agendar reunião", só Reativar).
const NIVEL_REUNIAO_MARCADA_REATIVAR = "4";

function BotaoReativarOportunidade({
  leadId,
  niveisReativacao,
  numerosVisiveis,
  usuarios,
  souAdmin,
  publicoOrg,
}: {
  leadId: string;
  niveisReativacao: { ordem: number; nome: string }[];
  numerosVisiveis: Map<number, number>;
  usuarios: { id: string; nome: string; funcao?: string | null; papel?: string | null }[];
  souAdmin: boolean;
  publicoOrg: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [nivel, setNivel] = useState("");
  const [pendente, iniciarTransicao] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const abrirLead = useAbrirLeadModal();

  // "Reunião marcada" precisa de data (e closer) — esse botão rápido do
  // card não tem espaço pra perguntar isso, então já abre o card inteiro
  // do lead direto na tela de marcar reunião assim que a pessoa escolhe
  // essa opção (mesmo caminho do botão "Agendar reunião"). Não espera
  // "Confirmar" — o sub-seletor de Responsável nem faz sentido aqui.
  function aoMudarNivel(valor: string) {
    if (valor === NIVEL_REUNIAO_MARCADA_REATIVAR) {
      setAberto(false);
      setNivel("");
      abrirLead({ leadId, marcarReuniao: true });
      return;
    }
    setNivel(valor);
  }

  function aoConfirmar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formData = new FormData(evento.currentTarget);
    const novoResponsavelId = String(formData.get("responsavel_id") ?? "");

    if (!nivel) {
      setErro("Escolha pra qual nível reativar.");
      return;
    }

    setErro(null);
    iniciarTransicao(() => {
      reativarLead(leadId, Number(nivel), souAdmin ? novoResponsavelId : undefined).then((erro) => {
        setErro(erro);
        if (!erro) {
          setAberto(false);
          setNivel("");
        }
      });
    });
  }

  if (niveisReativacao.length === 0) return null;

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setAberto(true);
        }}
        className="botao-reativar-oportunidade -mx-3.5 -mb-3.5 mt-2.5 flex w-[calc(100%+1.75rem)] items-center justify-center gap-1.5 rounded-b-xl border-t border-neutral-200 bg-neutral-50 py-3 text-center text-xs font-semibold text-neutral-600 transition hover:bg-blue-600 hover:text-white"
      >
        <IconeReativar className="h-3.5 w-3.5" />
        Reativar
      </button>
    );
  }

  return (
    <form
      onClick={(e) => e.stopPropagation()}
      onSubmit={aoConfirmar}
      className="mt-2.5 space-y-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3"
    >
      <MenuSelect
        titulo="Reativar pra qual nível"
        placeholder="Nível de Pré-vendas..."
        disabled={pendente}
        value={nivel}
        onChange={aoMudarNivel}
        abrirAoMontar
        options={[
          ...niveisReativacao.map((n) => ({
            value: String(n.ordem),
            label: rotuloNivel(n, numerosVisiveis.get(n.ordem)),
          })),
          ...(semReuniaoNoFunil(publicoOrg)
            ? []
            : [
                {
                  value: NIVEL_REUNIAO_MARCADA_REATIVAR,
                  label: `${Reuniao(publicoOrg)} marcada`,
                  indentado: true,
                },
              ]),
        ]}
      />
      {nivel && souAdmin && (
        <ResponsavelSelect
          usuarios={usuarios}
          funcaoFiltro="sdr"
          permiteVazio
          incluirAdmins
          placeholder="Quem vai ser o responsável..."
          abrirAoMontar
        />
      )}
      {erro && <p className="text-[11px] text-red-600">{erro}</p>}
      <div className="flex gap-1.5">
        <button
          type="submit"
          disabled={pendente}
          className="flex-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
        >
          Confirmar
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
    </form>
  );
}

function agoraParaInputLocal() {
  const agora = new Date();
  const local = new Date(agora.getTime() - agora.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

// Botão de rodapé pra marcar "Próximo contato" sem abrir o card inteiro —
// Samuel pediu isso especificamente pra Pré-vendas no mobile, onde abrir
// o card só pra isso é lento demais. Só aparece pra quem ainda não tem
// nada marcado (o card já mostra a data em cima, quando já tem).
function BotaoProximoContatoRapido({ leadId }: { leadId: string }) {
  const [aberto, setAberto] = useState(false);
  const [pendente, iniciarTransicao] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  function aoConfirmar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro(null);
    const formData = new FormData(evento.currentTarget);
    iniciarTransicao(async () => {
      try {
        await marcarProximoContato(leadId, formData);
        setAberto(false);
      } catch (e) {
        setErro(e instanceof Error ? e.message : "Não deu pra marcar");
      }
    });
  }

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setAberto(true);
        }}
        className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 py-2 text-center text-xs font-semibold text-teal-700 transition hover:bg-teal-100"
      >
        <IconeCalendario className="h-3.5 w-3.5" />
        Marcar próximo contato
      </button>
    );
  }

  return (
    <form
      onClick={(e) => e.stopPropagation()}
      onSubmit={aoConfirmar}
      className="mt-2.5 space-y-2 rounded-lg border border-teal-200 bg-teal-50 p-3"
    >
      <CampoDataHora
        name="proximo_follow_em"
        required
        autoFocus
        min={agoraParaInputLocal()}
        className="w-full rounded-md border border-teal-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
      />
      {erro && <p className="text-[11px] text-red-600">{erro}</p>}
      <div className="flex gap-1.5">
        <button
          type="submit"
          disabled={pendente}
          className="flex-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
        >
          Confirmar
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
    </form>
  );
}

// Select de "Mover para..." só do mobile (alternativa ao arrastar). Base
// exige escolher o motivo (mesma trava do menu Nível no card) — em vez de
// abrir o card inteiro, mostra um miniformulário próprio no lugar do
// select, só com as opções da Base (Samuel pediu especificamente isso:
// nada de abrir o card, só o motivo).
function SeletorMoverParaMobile({
  lead,
  todosNiveis,
  numerosVisiveis,
  moverPara,
  publicoOrg = "mentoria",
}: {
  lead: LeadResumo;
  todosNiveis: NivelResumo[];
  numerosVisiveis: Map<number, number>;
  moverPara: (
    leadId: string,
    nivelOrigem: number,
    ordem: number,
    temReuniaoPendente: boolean
  ) => void;
  publicoOrg?: string;
}) {
  const [escolhendoMotivoBase, setEscolhendoMotivoBase] = useState(false);
  const [motivoBase, setMotivoBase] = useState("");
  const [motivoBaseDetalhe, setMotivoBaseDetalhe] = useState("");
  const [proximoContatoBase, setProximoContatoBase] = useState("");
  const [pendente, iniciarTransicao] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  function aoConfirmarBase() {
    if (!motivoBase) {
      setErro("Escolha o motivo.");
      return;
    }
    if (motivoBase === "desqualificado" && !motivoBaseDetalhe.trim()) {
      setErro("Descreva por que está desqualificado.");
      return;
    }
    if (!proximoContatoBase) {
      setErro("Escolha o dia do próximo contato.");
      return;
    }
    setErro(null);
    iniciarTransicao(() => {
      moverLeadNivel(
        lead.id,
        NIVEL_BASE,
        undefined,
        undefined,
        undefined,
        motivoBase,
        motivoBaseDetalhe || undefined,
        undefined,
        proximoContatoBase
      ).then((erro) => {
        if (erro) {
          setErro(erro);
          return;
        }
        setEscolhendoMotivoBase(false);
        setMotivoBase("");
        setMotivoBaseDetalhe("");
        setProximoContatoBase("");
      });
    });
  }

  if (escolhendoMotivoBase) {
    return (
      <div className="space-y-2 rounded-md border border-neutral-200 bg-neutral-50 p-2">
        <MenuSelect
          titulo="Por que esse lead está indo pra Base"
          placeholder="Selecione o motivo..."
          disabled={pendente}
          value={motivoBase}
          onChange={setMotivoBase}
          abrirAoMontar
          options={motivosBaseDaOrg(publicoOrg).map((m) => ({ value: m.valor, label: m.nome }))}
        />
        {motivoBase === "desqualificado" && (
          <textarea
            value={motivoBaseDetalhe}
            onChange={(e) => setMotivoBaseDetalhe(e.target.value)}
            placeholder="Descreva por que está desqualificado..."
            rows={2}
            className="w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-xs text-neutral-900 outline-none focus:border-blue-400"
          />
        )}
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-neutral-700">
            Quando será o próximo contato?
          </label>
          <input
            type="date"
            value={proximoContatoBase}
            disabled={pendente}
            onClick={(e) => e.currentTarget.showPicker?.()}
            min={(() => {
              const d = new Date();
              d.setDate(d.getDate() + 1);
              return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            })()}
            onChange={(e) => setProximoContatoBase(e.target.value)}
            className="w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-xs text-neutral-900 outline-none focus:border-blue-400"
          />
        </div>
        {erro && <p className="text-[11px] text-red-600">{erro}</p>}
        <div className="flex gap-1.5">
          <button
            type="button"
            disabled={pendente}
            onClick={aoConfirmarBase}
            className="flex-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
          >
            Confirmar
          </button>
          <button
            type="button"
            onClick={() => {
              setEscolhendoMotivoBase(false);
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

  return (
    <select
      value=""
      onChange={(e) => {
        const novaOrdem = Number(e.target.value);
        if (!Number.isNaN(novaOrdem)) {
          if (novaOrdem === NIVEL_BASE) {
            setEscolhendoMotivoBase(true);
          } else {
            moverPara(lead.id, lead.nivel_ordem, novaOrdem, lead.temReuniaoAnteriorPendente ?? false);
          }
        }
        e.target.value = "";
      }}
      className="w-full rounded-md border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-xs text-neutral-600 outline-none focus:border-blue-400"
    >
      <option value="">Mover para...</option>
      {todosNiveis
        .filter((n) => {
          if (n.ordem === lead.nivel_ordem) return false;
          // "Reunião marcada" precisa de data (e opcionalmente closer) —
          // não dá pra escolher direto nesse select simples, por isso nem
          // aparece aqui (mesma razão do menu Nível no card ter um botão
          // "Agendar reunião" à parte pra isso).
          // No funil de consórcio não tem data nem closer: "Proposta
          // iniciada" é um nível comum, escolhido direto aqui.
          if (n.ordem === NIVEL_REUNIAO_MARCADA && !semReuniaoNoFunil(publicoOrg)) return false;
          // Nível 8 sempre passa aqui, mesmo sem reunião — o flatMap logo
          // abaixo decide entre mostrar só a "Repescagem futura" ou as
          // duas, porque nascem da mesma linha (mesmo tratamento do menu
          // Nível no card). Inove Gôndolas não tem esse nível.
          if (n.ordem === NIVEL_REUNIAO_FEITA) return !funilGondolas(publicoOrg);
          return nivelDeveApareceNoMenu(lead.nivel_ordem, lead.jaTeveReuniao ?? false, n.ordem, publicoOrg);
        })
        .flatMap((n) => {
          const numero = numerosVisiveis.get(n.ordem);
          const rotulo = `${numero ? `N${numero} - ` : ""}${separarExplicacao(n.nome).titulo}`;

          if (n.ordem !== NIVEL_REUNIAO_FEITA) {
            return [
              <option key={n.ordem} value={n.ordem}>
                {rotulo}
              </option>,
            ];
          }

          // "Oportunidades" normal exige reunião registrada — sem isso só
          // sobra a "Repescagem futura", que não exige.
          const opcoes = (lead.jaTeveReuniao || ehImobiliario(publicoOrg)) && !semReuniaoNoFunil(publicoOrg)
            ? [
                <option key={n.ordem} value={n.ordem}>
                  {rotulo}
                </option>,
              ]
            : [];
          opcoes.push(
            <option key="futura" value={ORDEM_OPORTUNIDADE_FUTURA}>
              ↳ {RepescagemFutura(publicoOrg)}
            </option>
          );
          return opcoes;
        })}
    </select>
  );
}

export function KanbanBoard({
  niveis,
  leadsPorNivel,
  souAdmin = true,
  usuarioAtualId = null,
  idsEquipeGerente = [],
  usuarios = [],
  mostrarValor = false,
  mostrarParado = true,
  paradoSoNosNiveis,
  numerosVisiveis: numerosVisiveisExternos,
  publicoOrg = "mentoria",
  permitirMarcarReuniaoRapido = false,
  permitirReagendarRapido = false,
  remarcarJunto = false,
  niveisReativacao = [],
  permitirProximoContatoRapido = false,
  todosNiveis,
  mostrarDiasNaFase = false,
}: {
  niveis: NivelResumo[];
  leadsPorNivel: Record<number, LeadResumo[]>;
  souAdmin?: boolean;
  usuarioAtualId?: string | null;
  // Gerente: também arrasta os leads dos corretores da equipe dele.
  idsEquipeGerente?: string[];
  publicoOrg?: string;
  // Botão "Marcar {call}" no rodapé de cada card — só faz sentido em
  // Pré-vendas, onde a coluna "Reunião marcada" nem aparece mais (Samuel
  // achou sem sentido ficar uma coluna sempre vazia só como alvo de
  // arrastar). Em Vendas a coluna continua normal, com lead de verdade.
  permitirMarcarReuniaoRapido?: boolean;
  // Imobiliário (Samuel, 14/12/26): "No-show" e "Precisa reagendar" moraram em
  // Pré-vendas e foram pra Vendas. Lá o botão "Marcar visita" não aparece em
  // todo card (só faz sentido nesses dois), então esse aqui liga o botão
  // "Reagendar visita" só pra quem está nessas duas colunas.
  permitirReagendarRapido?: boolean;
  // CRM do Samuel (28/12/26): No-show (5) e Precisa reagendar (6) numa coluna só, "Remarcar
  // reunião". Só a TELA junta: o lead continua no nível 5 ou 6 e a reunião continua gravada como
  // não compareceu ou cancelada, então as métricas não mudam. O card mostra qual dos dois é.
  remarcarJunto?: boolean;
  // Nome (e foto) de cada responsável, pra mostrar "Responsável: Fulano"
  // no card sem precisar buscar de novo — a lista já vem carregada pro
  // filtro.
  usuarios?: { id: string; nome: string; foto_url?: string | null; funcao?: string | null }[];
  // Níveis de Pré-vendas pra onde dá pra reativar (Sem conversa, Em
  // qualificação, Topou reunião) — usado só pelo botão "Reativar" nos
  // leads em "Repescagem futura de ICP" (ver BotaoReativarOportunidade).
  niveisReativacao?: { ordem: number; nome: string }[];
  // Botão "Marcar próximo contato" no rodapé de cada card — Samuel pediu
  // só pra Pré-vendas, pra não precisar abrir o card inteiro no celular
  // só pra isso (ver BotaoProximoContatoRapido).
  permitirProximoContatoRapido?: boolean;
  // Lista COMPLETA de níveis da org (não só as colunas desse quadro) —
  // usada pelo "Mover para..." do celular, que precisa oferecer TODOS os
  // destinos válidos (ex.: Base e Repescagem futura a partir de qualquer
  // nível de Pré-vendas), exatamente igual o menu Nível dentro do card.
  todosNiveis?: NivelResumo[];
  // Valor só faz sentido em Vendas — em Pré-vendas o lead ainda nem
  // negociou nada, então o quadro de Leads nunca passa isso como true.
  mostrarValor?: boolean;
  // "Parado" é alarme de lead esfriando no funil — não faz sentido em
  // Clientes, onde é normal ficar dias/meses sem mexer depois de vendido.
  mostrarParado?: boolean;
  // Se vier, só esses níveis mostram os selos de parado/atrasado (Farming:
  // só "Sem conversa iniciada" e "Conversando").
  paradoSoNosNiveis?: number[];
  // Quando o quadro mostra só um pedaço dos níveis (ex.: Vendas, que é a
  // continuação do Pré-vendas), a numeração "Nível X" precisa vir calculada
  // com base em TODOS os níveis, senão recomeça do 1 dentro do recorte.
  numerosVisiveis?: Map<number, number>;
  // "Xd nesta fase" no card — Samuel pediu isso pro Pré-vendas de TODOS os
  // públicos (não só imobiliário, onde nasceu copiando o card do 100Bug).
  // Cada quadro decide se mostra (ver app/(app)/leads/page.tsx e
  // app/(app)/reunioes/page.tsx).
  mostrarDiasNaFase?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const abrirLead = useAbrirLeadModal();
  const numerosVisiveis = numerosVisiveisExternos ?? numerarNiveis(niveis);
  const [colunaAlvo, setColunaAlvo] = useState<number | null>(null);
  // Colunas enormes (ex.: 315 leads no Farming) deixavam o celular lento —
  // desenha só os primeiros e libera o resto com "Mostrar mais".
  const [limitesPorColuna, setLimitesPorColuna] = useState<Record<number, number>>({});
  const [, iniciarTransicao] = useTransition();
  const nomePorUsuario = new Map(usuarios.map((u) => [u.id, u.nome]));
  // Inove Gôndolas: quem recebe o lead no botão "Enviar para o Elton".
  const nomeDoCloser = usuarios.find((u) => u.funcao === "closer")?.nome ?? null;
  const fotoPorUsuario = new Map(usuarios.map((u) => [u.id, u.foto_url ?? null]));
  const { perguntar, escolher, perguntarTexto, avisar, modal: modalConfirmacao } = useConfirmacaoTravaTela();
  const idRoladoRef = useRef<string | null>(null);

  // Busca achou um lead só: rola a tela sozinha até a coluna dele, senão a
  // pessoa acha que sumiu (a coluna pode estar fora da área visível e
  // precisa arrastar pro lado pra ver). Com mais de um resultado, não
  // mexe — não tem como saber qual mostrar primeiro.
  useEffect(() => {
    const todosLeads = Object.values(leadsPorNivel).flat();
    if (todosLeads.length !== 1) {
      idRoladoRef.current = null;
      return;
    }
    const [unico] = todosLeads;
    if (idRoladoRef.current === unico.id) return;
    idRoladoRef.current = unico.id;

    const ordemDaColuna =
      remarcarJunto && unico.nivel_ordem === NIVEL_REAGENDAMENTO ? NIVEL_NO_SHOW : unico.nivel_ordem;
    const coluna = scrollRef.current?.querySelector(`[data-nivel-ordem="${ordemDaColuna}"]`);
    // "instant" em vez de "smooth" — a animação suave era interrompida no
    // meio do caminho (provavelmente por outro re-render logo em seguida),
    // deixando a coluna só parcialmente visível.
    coluna?.scrollIntoView({ behavior: "instant", inline: "center", block: "nearest" });
  }, [leadsPorNivel, remarcarJunto]);

  function podeArrastar(lead: LeadResumo) {
    return (
      souAdmin ||
      lead.responsavel_id === usuarioAtualId ||
      (!!lead.responsavel_id && idsEquipeGerente.includes(lead.responsavel_id))
    );
  }

  function aoClicarWhatsapp(e: React.MouseEvent, telefone: string) {
    e.preventDefault();
    e.stopPropagation();
    abrirWhatsApp(telefone);
  }

  function rolar(direcao: "esquerda" | "direita") {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({
      left: direcao === "direita" ? 320 : -320,
      behavior: "smooth",
    });
  }

  function aoComecarArrastar(e: React.DragEvent, lead: LeadResumo) {
    e.dataTransfer.setData("text/plain", lead.id);
    e.dataTransfer.setData("application/x-nivel-origem", String(lead.nivel_ordem));
    e.dataTransfer.setData(
      "application/x-reuniao-pendente",
      lead.temReuniaoAnteriorPendente ? "1" : "0"
    );
    e.dataTransfer.effectAllowed = "move";
  }

  function aoPassarSobreColuna(e: React.DragEvent, ordem: number) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (colunaAlvo !== ordem) setColunaAlvo(ordem);
  }

  // Mesma lógica de mover um lead de nível, usada tanto ao soltar o card
  // arrastado (mouse) quanto ao escolher no menu "Mover para" (touch/celular,
  // onde não dá pra arrastar) — as travas e confirmações valem pros dois.
  // "Reunião marcada" precisa da data da reunião — manda pra tela de
  // editar em vez de mover na hora, pra usar o seletor de data de verdade.
  // Se esse lead tem uma reunião anterior esquecida (ainda "marcada",
  // data já passada), pergunta na hora — um aviso que trava a tela, igual
  // "Excluir lead" — em vez de deixar a pergunta escondida dentro do
  // formulário. A resposta vai junto na URL, pra tela nem perguntar de novo.
  // Usada tanto ao arrastar o card pra "Reunião marcada" quanto pelo botão
  // "Marcar {call}" — mesmo caminho, dois jeitos de chegar nele.
  async function abrirParaMarcarReuniao(leadId: string, temReuniaoPendente: boolean) {
    if (temReuniaoPendente) {
      const sumiu = await perguntar(
        `Esse lead tem uma ${reuniao(publicoOrg)} anterior marcada que já passou da data. O que aconteceu?`,
        "Sumiu, não avisou nada",
        "Avisou antes"
      );
      abrirLead({ leadId, marcarReuniao: true, reuniaoAnteriorSumiu: sumiu ? "sim" : "nao" });
      return;
    }
    abrirLead({ leadId, marcarReuniao: true });
  }

  async function moverPara(
    leadId: string,
    nivelOrigem: number,
    ordem: number,
    temReuniaoPendente: boolean
  ) {
    const semReunioes = semReuniaoNoFunil(publicoOrg);
    if (ordem === NIVEL_REUNIAO_MARCADA && !semReunioes) {
      await abrirParaMarcarReuniao(leadId, temReuniaoPendente);
      return;
    }
    // Consórcio: "Proposta iniciada" não move na hora — abre o card do lead
    // com o nível já escolhido e a proposta pra preencher; o lead só vai pra
    // Vendas quando a pessoa salva (Samuel, 27/10/26). Na Inove Gôndolas o
    // nível 4 ("Em negociação") é um movimento comum, sem formulário.
    if (ordem === NIVEL_REUNIAO_MARCADA && funilConsorcio(publicoOrg)) {
      abrirLead({ leadId, marcarReuniao: true });
      return;
    }

    // "Repescagem futura de ICP" sempre pede o motivo, venha o lead de
    // onde vier — mesma trava obrigatória de atualizarLead. Sem isso dava
    // pra arrastar o card sem querer e ficar sem registro nenhum do
    // porquê (foi o que aconteceu com o Jackson Trindade). Perguntado por
    // último, depois de "aconteceu?"/"teve proposta?" quando essas duas
    // também entram no caminho (Samuel pediu essa ordem).
    async function perguntarMotivoRepescagem(): Promise<string | undefined> {
      if (ordem !== ORDEM_OPORTUNIDADE_FUTURA) return undefined;
      const motivo = await perguntarTexto(
        `Por que esse lead está indo pra ${RepescagemFutura(publicoOrg)}?`,
        "Ex.: fechou o orçamento do mês, só decide em janeiro...",
        "Confirmar"
      );
      return motivo ?? undefined;
    }

    // Saindo de "Reunião marcada" pra "Follow após reunião" ou
    // "Oportunidades": só faz sentido se a reunião realmente aconteceu.
    // Pergunta na hora com um aviso que trava a tela (igual "Excluir
    // lead") — "Não" cancela o movimento inteiro (o lead continua em
    // "Reunião marcada", nada é salvo); só "Sim" deixa o card avançar.
    // EXCETO Repescagem futura de ICP — essa pode ir mesmo com "Não" (mesma
    // exceção de sempre: não exige reunião). Samuel pegou isso ao vivo:
    // reunião marcada, não aconteceu, e o card recusava ir pra lá.
    if (
      !semReunioes &&
      nivelOrigem === NIVEL_REUNIAO_MARCADA &&
      (ordem === NIVEL_FOLLOW_POS_REUNIAO ||
        ordem === NIVEL_REUNIAO_FEITA ||
        ordem === ORDEM_OPORTUNIDADE_FUTURA)
    ) {
      const aconteceu = await perguntar(`Essa ${reuniao(publicoOrg)} realmente aconteceu?`);
      if (!aconteceu && ordem !== ORDEM_OPORTUNIDADE_FUTURA) return;
      // Pergunta separada, só depois de confirmar que aconteceu — pra não
      // deixar passar batido um lead que teve proposta e ninguém registrou
      // (Samuel pediu essa trava). "Sim" abre o card já rolado até a
      // Proposta, pra pessoa preencher na hora. Sem reunião, nem faz
      // sentido perguntar se teve proposta.
      const tevepProposta = aconteceu
        ? await perguntar(`Essa ${reuniao(publicoOrg)} teve proposta?`)
        : false;
      // Sem proposta, o Closer diz se o lead era qualificado (só serviço/
      // mentoria — o bônus por call do SDR só vale pra call qualificada).
      // Com proposta (ou venda) já se sabe que era, então nem pergunta.
      const leadQualificado =
        aconteceu && !tevepProposta && !ehImobiliario(publicoOrg)
          ? await perguntar("O lead era qualificado?")
          : undefined;
      const motivoRepescagemFutura = await perguntarMotivoRepescagem();
      if (ordem === ORDEM_OPORTUNIDADE_FUTURA && !motivoRepescagemFutura) return;
      iniciarTransicao(() => {
        moverLeadNivel(
          leadId,
          ordem,
          undefined,
          aconteceu,
          tevepProposta,
          undefined,
          undefined,
          motivoRepescagemFutura,
          undefined,
          leadQualificado
        ).then((erro) => {
          if (erro) avisar(erro);
          // Abre com "sim" mesmo se o servidor recusou o movimento por
          // falta de proposta registrada — é exatamente onde a pessoa
          // precisa ir preencher pra poder tentar mover de novo depois.
          // Manda junto o nível que ela já tinha escolhido, pra abrir com
          // ele pré-selecionado — sem isso "Salvar alterações" reenviava
          // "Reunião marcada" de novo, dando a impressão de precisar
          // salvar duas vezes (Samuel pegou isso ao vivo).
          if (tevepProposta) {
            abrirLead({
              leadId,
              abrirProposta: true,
              nivelPretendido: ordem === ORDEM_OPORTUNIDADE_FUTURA ? NIVEL_REUNIAO_FEITA : ordem,
            });
          }
        });
      });
      return;
    }

    // Chegando na Repescagem futura de um lugar que não é "Reunião
    // marcada" (não passa pelas perguntas acima) — só o motivo mesmo.
    const motivoRepescagemFutura = await perguntarMotivoRepescagem();
    if (ordem === ORDEM_OPORTUNIDADE_FUTURA && !motivoRepescagemFutura) return;

    iniciarTransicao(() => {
      moverLeadNivel(
        leadId,
        ordem,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        motivoRepescagemFutura
      ).then((erro) => {
        if (erro) avisar(erro);
      });
    });
  }

  async function aoSoltarNaColuna(e: React.DragEvent, ordem: number) {
    e.preventDefault();
    const leadId = e.dataTransfer.getData("text/plain");
    const nivelOrigem = Number(e.dataTransfer.getData("application/x-nivel-origem"));
    const temReuniaoPendente = e.dataTransfer.getData("application/x-reuniao-pendente") === "1";
    setColunaAlvo(null);
    if (!leadId) return;
    // Coluna "Remarcar reunião": o sistema nunca adivinha qual dos dois é — pergunta antes.
    if (remarcarJunto && ordem === NIVEL_NO_SHOW) {
      if (nivelOrigem === NIVEL_NO_SHOW || nivelOrigem === NIVEL_REAGENDAMENTO) return;
      if (nivelOrigem !== NIVEL_REUNIAO_MARCADA) {
        avisar(`Só dá pra remarcar um lead que está em "${Reuniao(publicoOrg)} marcada".`);
        return;
      }
      const sumiu = await escolher(
        `O que aconteceu com essa ${reuniao(publicoOrg)}?`,
        "Sumiu (No-show)",
        "Pediu para reagendar"
      );
      if (sumiu === null) return;
      await moverPara(leadId, nivelOrigem, sumiu ? NIVEL_NO_SHOW : NIVEL_REAGENDAMENTO, temReuniaoPendente);
      return;
    }
    await moverPara(leadId, nivelOrigem, ordem, temReuniaoPendente);
  }

  return (
    // O dragover/drop de cada coluna já trava o comportamento padrão, mas só
    // DENTRO dela — soltar o card num vão entre colunas (ou fora delas) não
    // tinha handler nenhum, e cada navegador reage diferente ao drop "sem
    // dono": Firefox tenta abrir/buscar o texto solto (o id do lead vai como
    // text/plain), deixando a página num estado estranho até recarregar.
    // Chrome geralmente ignora, por isso passava despercebido só nele. Esse
    // par aqui pega qualquer drop que escape das colunas antes de virar
    // comportamento nativo do navegador.
    <div
      className="relative h-full min-h-0 flex-1"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      <div className="relative h-full">
        <button
          type="button"
          onClick={() => rolar("esquerda")}
          aria-label="Ver níveis anteriores"
          className="absolute -left-3 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 shadow-lg transition hover:scale-105 hover:bg-neutral-50 md:flex"
        >
          ‹
        </button>

        <div
          ref={scrollRef}
          className="scrollbar-kanban flex h-full gap-5 overflow-x-auto pb-2 pl-1 pr-1"
        >
          {niveis.filter((n) => !(remarcarJunto && n.ordem === NIVEL_REAGENDAMENTO)).map((nivel) => {
            const colunaRemarcar = remarcarJunto && nivel.ordem === NIVEL_NO_SHOW;
            const leadsDoNivel = colunaRemarcar
              ? [...(leadsPorNivel[NIVEL_NO_SHOW] ?? []), ...(leadsPorNivel[NIVEL_REAGENDAMENTO] ?? [])].sort(
                  (a, b) => (b.entrou_nivel_em ?? "").localeCompare(a.entrou_nivel_em ?? "")
                )
              : (leadsPorNivel[nivel.ordem] ?? []);
            const cor = corDoNivel(nivel.ordem);
            const numeroVisivel = numerosVisiveis.get(nivel.ordem);
            const recebendoArrasto = colunaAlvo === nivel.ordem;
            const doNivel = separarExplicacao(nivel.nome);
            const titulo = colunaRemarcar ? `Remarcar ${reuniao(publicoOrg)}` : doNivel.titulo;
            const qtdSumiu = leadsPorNivel[NIVEL_NO_SHOW]?.length ?? 0;
            const qtdPediu = leadsPorNivel[NIVEL_REAGENDAMENTO]?.length ?? 0;
            const explicacao = colunaRemarcar
              ? `${qtdSumiu} no-show · ${qtdPediu} ${qtdPediu === 1 ? "pediu" : "pediram"} para reagendar`
              : doNivel.explicacao;
            const numeroDoTitulo =
              colunaRemarcar && numeroVisivel
                ? `${numeroVisivel}/${numerosVisiveis.get(NIVEL_REAGENDAMENTO) ?? ""}`
                : numeroVisivel;

            return (
              <section
                key={nivel.ordem}
                data-nivel-ordem={nivel.ordem}
                onDragOver={(e) => aoPassarSobreColuna(e, nivel.ordem)}
                onDragLeave={() => setColunaAlvo((atual) => (atual === nivel.ordem ? null : atual))}
                onDrop={(e) => aoSoltarNaColuna(e, nivel.ordem)}
                className={`kanban-column flex h-full ${funilGondolas(publicoOrg) ? "w-64" : "w-80"} shrink-0 flex-col rounded-xl border bg-neutral-50 shadow-sm transition ${
                  recebendoArrasto
                    ? "border-2 border-blue-400 ring-2 ring-blue-200"
                    : "border-neutral-300"
                }`}
              >
                <div className="shrink-0 rounded-t-xl border-b border-neutral-100 bg-white px-4 py-3">
                  <div className="flex items-center justify-between gap-1.5">
                    {/* Coluna alargada (w-80) pra caber numa linha só, sem
                        cortar com "..." (Samuel pegou isso ao vivo no CRM
                        do Danilo — queria igual ao dele, sem cortar nem
                        quebrar linha). */}
                    {/* Samuel (15/12/26): só o "N1", "N2"... fica em negrito; o nome da etapa vai normal. */}
                    <h2
                      className={`whitespace-nowrap text-sm tracking-tight text-neutral-900 ${
                        numeroVisivel ? "font-normal" : "font-semibold"
                      }`}
                    >
                      {numeroDoTitulo ? <strong className="font-bold">{`N${numeroDoTitulo}`}</strong> : null}
                      {numeroDoTitulo ? " - " : ""}
                      {titulo}
                    </h2>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-xs font-semibold ${cor.badge}`}
                    >
                      {leadsDoNivel.length}
                    </span>
                  </div>
                  {explicacao && (
                    <p className="mt-0.5 truncate text-[10px] text-neutral-400">{explicacao}</p>
                  )}
                  {/* Valor só faz sentido onde já existe proposta em jogo —
                      Follow após reunião e Oportunidades pra fim do mês.
                      Nas outras colunas era sempre "R$ 0,00" (Samuel pegou
                      isso ao vivo em "Reuniões marcadas"), poluindo à toa.
                      Soma proposta_valor (o valor da proposta na mesa),
                      não valor_venda — esse só existe depois que o lead já
                      virou venda de verdade, então aqui dava sempre
                      "R$ 0,00" mesmo com proposta registrada (Samuel pegou
                      isso ao vivo também). */}
                  {mostrarValor &&
                    (nivel.ordem === NIVEL_FOLLOW_POS_REUNIAO || nivel.ordem === NIVEL_REUNIAO_FEITA) &&
                    leadsDoNivel.length > 0 && (
                      <p className="mt-0.5 truncate text-xs text-neutral-400">
                        {formatarMoeda(
                          leadsDoNivel.reduce((soma, l) => soma + (l.proposta_valor ?? 0), 0)
                        )}
                      </p>
                    )}
                </div>

                <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
                  {leadsDoNivel.length === 0 ? (
                    <p
                      className={`rounded-lg border border-dashed px-3 py-6 text-center text-xs ${
                        recebendoArrasto
                          ? "border-blue-300 bg-blue-50 text-blue-500"
                          : "border-neutral-300 bg-white/50 text-neutral-400"
                      }`}
                    >
                      {recebendoArrasto ? "Solta aqui" : "Nenhum lead aqui"}
                    </p>
                  ) : (
                    <>
                    {leadsDoNivel.slice(0, limitesPorColuna[nivel.ordem] ?? 40).map((lead) => {
                      const arrastavel = podeArrastar(lead);
                      const diasParado = diasSemAtividade(lead.ultima_atividade_em);
                      const temProximoContato = !!lead.proximo_follow_em;
                      const contatoAtrasado =
                        temProximoContato && new Date(lead.proximo_follow_em!).getTime() < Date.now();
                      const temReuniaoMarcada = !!lead.reuniao_agendada_para;
                      // Reunião com hora marcada que já passou e ninguém
                      // disse se aconteceu ou não — diferente do "parado"
                      // de baixo, essa acende na hora, sem esperar 1 dia
                      // sem atividade nenhuma.
                      const reuniaoAtrasada =
                        temReuniaoMarcada && new Date(lead.reuniao_agendada_para!).getTime() < Date.now();
                      const contaAlarme = !paradoSoNosNiveis || paradoSoNosNiveis.includes(lead.nivel_ordem);
                      const temAlgoAtrasado = contaAlarme && (reuniaoAtrasada || contatoAtrasado);
                      // Lead com QUALQUER próximo contato marcado ou
                      // reunião marcada nunca mostra "Xd parado" — mesmo já
                      // vencido, já tem um plano; quem avisa disso é o selo
                      // "Atrasado" ali do lado, não faz sentido os dois
                      // juntos (Samuel pegou isso ao vivo: lead com contato
                      // atrasado de ontem mostrando "16d parado" ao mesmo
                      // tempo, confuso).
                      const atrasado =
                        mostrarParado &&
                        contaAlarme &&
                        diasParado >= 1 &&
                        !temProximoContato &&
                        !temReuniaoMarcada &&
                        !lead.oportunidade_futura;
                      return (
                      <div
                        key={lead.id}
                        role="link"
                        tabIndex={0}
                        onClick={() => abrirLead(lead.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") abrirLead(lead.id);
                        }}
                        onMouseEnter={() => prefetchLead(lead.id)}
                        draggable={arrastavel}
                        onDragStart={(e) => arrastavel && aoComecarArrastar(e, lead)}
                        // select-none (na className abaixo): sem isso, um
                        // clique que desliza um pouquinho pode virar seleção
                        // de texto em vez de arrastar o card — mais comum no
                        // Firefox, onde disputa direto com o gesto nativo de
                        // drag (foi o que a colaboradora do Samuel pegou).
                        title={
                          arrastavel
                            ? atrasado
                              ? `${diasParado} dia${diasParado === 1 ? "" : "s"} sem atividade`
                              : undefined
                            : "Você só visualiza — não é seu lead"
                        }
                        className={`kanban-card group select-none rounded-xl border-x border-b border-t-[3px] p-3.5 shadow-sm transition duration-150 hover:-translate-y-1 hover:shadow-lg has-[.botao-agendar-reuniao:hover]:translate-y-0 has-[.botao-agendar-reuniao:hover]:shadow-sm has-[.botao-reativar-oportunidade:hover]:translate-y-0 has-[.botao-reativar-oportunidade:hover]:shadow-sm ${
                          lead.naoQualificado
                            ? "border-t-red-600 border-red-300 bg-red-50"
                            : `bg-white border-neutral-200 ${atrasado ? "border-t-red-400" : "border-t-neutral-200"}`
                        } ${
                          arrastavel ? "cursor-grab active:cursor-grabbing" : "cursor-pointer opacity-70"
                        }`}
                      >
                        {lead.naoQualificado && (
                          <div className="-mx-3.5 -mt-3.5 mb-2.5 flex items-center justify-center gap-1.5 rounded-t-[10px] bg-red-600 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-white">
                            <span className="h-2 w-2 shrink-0 rounded-full bg-white" />
                            Lead não qualificado
                          </div>
                        )}
                        {ehImobiliario(publicoOrg) && lead.imovel?.foto_url && (
                          <div className="-mx-3.5 -mt-3.5 mb-2.5 h-24 w-[calc(100%+1.75rem)] overflow-hidden rounded-t-xl bg-neutral-100">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={lead.imovel.foto_url}
                              alt={lead.imovel.titulo}
                              className="h-full w-full object-cover"
                            />
                          </div>
                        )}
                        <div className="mb-2 space-y-1.5">
                          <div className="flex items-center gap-2.5">
                            <AvatarLead
                              nome={lead.nome}
                              fotoUrl={lead.foto_url}
                              tamanho="h-9 w-9 shrink-0 text-xs"
                              ampliavel
                              classeBadge="bg-neutral-200 text-neutral-700"
                            />
                            {/* Nunca abrevia o nome do lead — quebra linha em vez de
                                cortar com "...", mesmo com os selos de atrasado
                                embaixo disputando espaço (Samuel pediu isso
                                explicitamente depois de um nome ficar escondido). */}
                            <p className="min-w-0 flex-1 break-words text-[15px] font-bold leading-snug text-neutral-900 group-hover:underline">
                              {lead.nome}
                            </p>
                          </div>
                          {(temAlgoAtrasado || atrasado) && (
                            <div className="flex flex-wrap items-center justify-end gap-1">
                              {temAlgoAtrasado && (
                                <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700">
                                  Atrasado
                                </span>
                              )}
                              {atrasado && (
                                <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700">
                                  {diasParado}d parado
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {remarcarJunto &&
                          (lead.nivel_ordem === NIVEL_NO_SHOW || lead.nivel_ordem === NIVEL_REAGENDAMENTO) && (
                            <button
                              type="button"
                              disabled={!arrastavel}
                              title={arrastavel ? "Clique para corrigir" : undefined}
                              onClick={async (e) => {
                                e.stopPropagation();
                                const sumiu = lead.nivel_ordem === NIVEL_NO_SHOW;
                                const trocar = await perguntar(
                                  `${lead.nome} está como "${sumiu ? "No-show" : "Pediu para reagendar"}". Trocar para "${sumiu ? "Pediu para reagendar" : "No-show"}"?`,
                                  "Trocar",
                                  "Deixar como está"
                                );
                                if (!trocar) return;
                                await moverPara(
                                  lead.id,
                                  lead.nivel_ordem,
                                  sumiu ? NIVEL_REAGENDAMENTO : NIVEL_NO_SHOW,
                                  false
                                );
                              }}
                              onKeyDown={(e) => e.stopPropagation()}
                              className={`mb-2 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                                lead.nivel_ordem === NIVEL_NO_SHOW
                                  ? "bg-red-100 text-red-700"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                              {lead.nivel_ordem === NIVEL_NO_SHOW ? "No-show" : "Pediu para reagendar"}
                            </button>
                          )}

                        {rotuloDoAnuncio(lead.anuncio_info) && (
                          <p
                            className="mt-1.5 break-words text-xs font-semibold text-neutral-700"
                            title={`Anúncio: ${rotuloDoAnuncio(lead.anuncio_info)}`}
                          >
                            📢 Anúncio: {rotuloDoAnuncio(lead.anuncio_info)}
                          </p>
                        )}

                        {lead.atendimento_rapido &&
                          !lead.primeiro_contato_em &&
                          lead.nivel_ordem === 0 &&
                          (souAdmin || lead.responsavel_id === usuarioAtualId) && (
                            <BotaoAtenderLeadAgora leadId={lead.id} />
                          )}

                        {lead.nivelQualificacao && SELO_QUALIFICACAO[lead.nivelQualificacao] && (
                          <span
                            className={`mb-2 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${SELO_QUALIFICACAO[lead.nivelQualificacao].classe}`}
                          >
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                            {SELO_QUALIFICACAO[lead.nivelQualificacao].texto}
                          </span>
                        )}

                        {lead.funil === "farming" && lead.farming_motivo_base && (
                          <span
                            title={lead.farming_motivo_detalhe ?? undefined}
                            className="mb-2 mr-1 inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-stone-700"
                          >
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                            Na Base: {MOTIVOS_BASE.find((m) => m.valor === lead.farming_motivo_base)?.nome ?? lead.farming_motivo_base}
                          </span>
                        )}

                        {lead.farming_origem && !lead.funil && (
                          <span className="mb-2 mr-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                            Veio do Farming
                          </span>
                        )}

                        {lead.reativado_da_base_em && (
                          <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700">
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                            {lead.reativado_origem === "repescagem_icp"
                              ? "Repescagem de ICP"
                              : lead.reativado_origem === "excluidos"
                                ? "Lead excluído reativado"
                                : "Reativado da Base"}
                          </span>
                        )}

                        <div className="space-y-1">
                          {lead.declarado_em && (
                            <p className="flex items-center gap-1.5 truncate text-[13px] text-neutral-500">
                              <IconeCalendario className="h-3 w-3 shrink-0" />
                              Entrou: {formatarDataHora(lead.declarado_em)}
                            </p>
                          )}
                          {lead.telefone_e164 && (
                            <p className="flex items-center gap-1.5 truncate text-[13px] text-neutral-500">
                              <IconeTelefone className="h-3 w-3 shrink-0" />
                              {formatarTelefone(lead.telefone_e164)}
                            </p>
                          )}
                          {lead.telefone2_e164 && (
                            <p className="flex items-center gap-1.5 truncate text-[13px] text-neutral-500">
                              <IconeTelefone className="h-3 w-3 shrink-0" />
                              {formatarTelefone(lead.telefone2_e164)}
                              {lead.telefone2_nome && (
                                <span className="truncate text-neutral-400">({lead.telefone2_nome})</span>
                              )}
                            </p>
                          )}
                          {lead.origem && (
                            <p className="flex items-start gap-1.5 text-[13px] text-neutral-500">
                              <IconeTag className="mt-0.5 h-3 w-3 shrink-0" />
                              Origem: {origemParaCard(lead.origem, lead.quem_indicou)}
                            </p>
                          )}
                          {ehImobiliario(publicoOrg) && lead.imovel && (
                            <p className="flex items-start gap-1.5 truncate text-[13px] text-neutral-500">
                              <IconeCasa className="mt-0.5 h-3 w-3 shrink-0" />
                              {lead.imovel.titulo}
                            </p>
                          )}
                          {mostrarDiasNaFase && (
                            <p className="flex items-center gap-1.5 text-[13px] text-neutral-500">
                              <IconeAtividade className="h-3 w-3 shrink-0" />
                              {rotuloDias(lead.entrou_nivel_em, diasNaFase(lead.entrou_nivel_em))}d nesta fase
                            </p>
                          )}
                          {lead.responsavel_id && nomePorUsuario.get(lead.responsavel_id) && (
                            <p className="flex items-center gap-1 truncate text-xs text-neutral-500">
                              Responsável:{" "}
                              <AvatarLead
                                nome={nomePorUsuario.get(lead.responsavel_id)!}
                                fotoUrl={fotoPorUsuario.get(lead.responsavel_id)}
                                tamanho="h-4 w-4 text-[8px]"
                              />
                              <span className="truncate font-medium text-neutral-600">
                                {nomePorUsuario.get(lead.responsavel_id)}
                              </span>
                            </p>
                          )}
                          {lead.sdr_abordagem_id &&
                            lead.sdr_abordagem_id !== lead.responsavel_id &&
                            nomePorUsuario.get(lead.sdr_abordagem_id) && (
                              <p className="flex items-center gap-1 truncate text-xs text-neutral-500">
                                {Sdr(publicoOrg)} da abordagem:{" "}
                                <AvatarLead
                                  nome={nomePorUsuario.get(lead.sdr_abordagem_id)!}
                                  fotoUrl={fotoPorUsuario.get(lead.sdr_abordagem_id)}
                                  tamanho="h-4 w-4 text-[8px]"
                                />
                                <span className="truncate font-medium text-neutral-600">
                                  {nomePorUsuario.get(lead.sdr_abordagem_id)}
                                </span>
                              </p>
                            )}
                          {funilGondolas(publicoOrg) &&
                            lead.usuario_id &&
                            lead.usuario_id !== lead.responsavel_id &&
                            nomePorUsuario.get(lead.usuario_id) && (
                              <p className="flex items-center gap-1 truncate text-xs text-neutral-500">
                                {Sdr(publicoOrg)}:{" "}
                                <AvatarLead
                                  nome={nomePorUsuario.get(lead.usuario_id)!}
                                  fotoUrl={fotoPorUsuario.get(lead.usuario_id)}
                                  tamanho="h-4 w-4 text-[8px]"
                                />
                                <span className="truncate font-medium text-neutral-600">
                                  {nomePorUsuario.get(lead.usuario_id)}
                                </span>
                              </p>
                            )}
                          {lead.reuniao_agendada_para && (
                            <p
                              className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                                reuniaoAtrasada ? "text-red-600" : "text-blue-700"
                              }`}
                            >
                              <IconeCalendario className="h-3 w-3 shrink-0" />
                              {reuniaoAtrasada ? `${Reuniao(publicoOrg)} atrasada` : Reuniao(publicoOrg)}:{" "}
                              {formatarDataHoraComDia(lead.reuniao_agendada_para)}
                            </p>
                          )}
                          {temProximoContato && (
                            <p
                              className={`text-[11px] font-medium ${
                                contatoAtrasado ? "text-red-600" : "text-teal-600"
                              }`}
                            >
                              {contatoAtrasado ? "Contato atrasado: " : "Próximo contato: "}
                              {formatarDataHora(lead.proximo_follow_em!)}
                            </p>
                          )}
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-neutral-100 pt-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`flex items-center gap-1 text-[11px] font-medium ${
                                atrasado ? "text-red-600" : "text-neutral-400"
                              }`}
                            >
                              <IconeAtividade className="h-3 w-3 shrink-0" />
                              {rotuloDias(lead.ultima_atividade_em, diasParado) === 0 ? "Hoje" : `${rotuloDias(lead.ultima_atividade_em, diasParado)}d`}
                            </span>
                            {mostrarValor && lead.valor_venda != null && (
                              <span className="inline-block rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-700">
                                Venda: {formatarMoeda(lead.valor_venda)}
                              </span>
                            )}
                            {mostrarValor && lead.receita_venda != null && (
                              <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                {Receita(publicoOrg)}: {formatarMoeda(lead.receita_venda)}
                              </span>
                            )}
                            {mostrarValor && lead.produto && (
                              <span className="inline-block rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                                {lead.produto}
                              </span>
                            )}
                            {lead.proposta_valor != null && (
                              <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                                Proposta: {formatarMoeda(lead.proposta_valor)}
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {lead.telefone_e164 && (
                              <a
                                href={linkWhatsApp(lead.telefone_e164)}
                                onClick={(e) => aoClicarWhatsapp(e, lead.telefone_e164!)}
                                title="Chamar no WhatsApp"
                                className="flex items-center gap-1 rounded-full bg-green-700 px-3 py-1.5 text-white transition hover:bg-green-800"
                              >
                                <IconeWhatsapp className="h-3.5 w-3.5" />
                                <span className="text-xs font-medium">WhatsApp</span>
                              </a>
                            )}
                            {lead.telefone2_e164 && (
                              <a
                                href={linkWhatsApp(lead.telefone2_e164)}
                                onClick={(e) => aoClicarWhatsapp(e, lead.telefone2_e164!)}
                                title={`WhatsApp 2${lead.telefone2_nome ? ` — ${lead.telefone2_nome}` : ""}`}
                                className="flex items-center gap-1 rounded-full bg-green-600 px-2.5 py-1.5 text-white transition hover:bg-green-700"
                              >
                                <IconeWhatsapp className="h-3.5 w-3.5" />
                                <span className="max-w-[72px] truncate text-xs font-medium">
                                  {lead.telefone2_nome || "2"}
                                </span>
                              </a>
                            )}
                            {lead.instagram && (
                              <a
                                href={linkInstagram(lead.instagram)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                title={`@${handleInstagram(lead.instagram)} no Instagram`}
                                style={{
                                  background:
                                    "linear-gradient(45deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%)",
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-white transition hover:opacity-90"
                              >
                                <IconeInstagram className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </div>

                        {arrastavel && (
                          <div className="mt-2 border-t border-neutral-100 pt-2 md:hidden" onClick={(e) => e.stopPropagation()}>
                            <SeletorMoverParaMobile
                              lead={lead}
                              todosNiveis={todosNiveis ?? niveis}
                              numerosVisiveis={numerosVisiveis}
                              moverPara={moverPara}
                              publicoOrg={publicoOrg}
                            />
                          </div>
                        )}

                        {lead.oportunidade_futura ? (
                          <BotaoReativarOportunidade
                            leadId={lead.id}
                            niveisReativacao={niveisReativacao}
                            numerosVisiveis={numerosVisiveis}
                            usuarios={usuarios}
                            souAdmin={souAdmin}
                            publicoOrg={publicoOrg}
                          />
                        ) : funilConsorcio(publicoOrg) ? (
                          // Consórcio (Banker): dois caminhos. "Enviar simulação" abre o
                          // card com a proposta preenchível e o nível em "Simulação
                          // enviada" (o lead continua em Pré-vendas); "Iniciar proposta"
                          // leva pra "Proposta iniciada" (Vendas). Nenhum dos dois move o
                          // lead antes de salvar.
                          permitirMarcarReuniaoRapido && (
                            <div className="-mx-3.5 -mb-3.5 mt-2.5 flex w-[calc(100%+1.75rem)] overflow-hidden rounded-b-xl border-t border-neutral-200 bg-neutral-50">
                              {lead.nivel_ordem < 3 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    abrirLead({ leadId: lead.id, nivelPretendido: 3 });
                                  }}
                                  className="botao-agendar-reuniao flex flex-1 items-center justify-center gap-1.5 border-r border-neutral-200 py-3 text-center text-xs font-semibold text-neutral-600 transition hover:bg-blue-600 hover:text-white"
                                >
                                  <IconeCarta className="h-3.5 w-3.5" />
                                  Enviar simulação
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moverPara(lead.id, lead.nivel_ordem, NIVEL_REUNIAO_MARCADA, false);
                                }}
                                className="botao-agendar-reuniao flex flex-1 items-center justify-center gap-1.5 py-3 text-center text-xs font-semibold text-neutral-600 transition hover:bg-blue-600 hover:text-white"
                              >
                                <IconeMoeda className="h-3.5 w-3.5" />
                                Iniciar proposta
                              </button>
                            </div>
                          )
                        ) : funilGondolas(publicoOrg) ? (
                          // Inove Gôndolas: não tem reunião pra agendar. O SDR, depois de
                          // qualificar, envia o lead pro Elton (closer): o lead sai de
                          // Pré-vendas e cai em Vendas, na coluna "Leads para o Elton".
                          permitirMarcarReuniaoRapido &&
                          posicaoNoFunil(lead.nivel_ordem) < 3 && (
                            <button
                              type="button"
                              onClick={async (e) => {
                                e.stopPropagation();
                                const certeza = await perguntar(
                                  `Enviar lead para ${nomeDoCloser ?? "o closer"}? O lead sai dos Leads e vai para Vendas.`
                                );
                                if (certeza) moverPara(lead.id, lead.nivel_ordem, 3, false);
                              }}
                              className="botao-agendar-reuniao -mx-3.5 -mb-3.5 mt-2.5 flex w-[calc(100%+1.75rem)] items-center justify-center gap-1.5 rounded-b-xl border-t border-neutral-200 bg-neutral-50 py-3 text-center text-xs font-semibold text-neutral-600 transition hover:bg-blue-600 hover:text-white"
                            >
                              <IconeCarta className="h-3.5 w-3.5" />
                              Enviar para {nomeDoCloser ? `o ${nomeDoCloser}` : "o closer"}
                            </button>
                          )
                        ) : (
                          (permitirMarcarReuniaoRapido ||
                            (permitirReagendarRapido &&
                              (lead.nivel_ordem === NIVEL_NO_SHOW || lead.nivel_ordem === NIVEL_REAGENDAMENTO))) &&
                          !lead.reuniao_agendada_para && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                // Consórcio: não tem reunião pra agendar — o botão abre o
                                // card do lead pra preencher a proposta; salvar leva o lead
                                // pra "Proposta iniciada".
                                if (funilConsorcio(publicoOrg)) {
                                  moverPara(lead.id, lead.nivel_ordem, NIVEL_REUNIAO_MARCADA, false);
                                  return;
                                }
                                abrirParaMarcarReuniao(lead.id, lead.temReuniaoAnteriorPendente ?? false);
                              }}
                              className="botao-agendar-reuniao -mx-3.5 -mb-3.5 mt-2.5 flex w-[calc(100%+1.75rem)] items-center justify-center gap-1.5 rounded-b-xl border-t border-neutral-200 bg-neutral-50 py-3 text-center text-xs font-semibold text-neutral-600 transition hover:bg-blue-600 hover:text-white"
                            >
                              {funilConsorcio(publicoOrg) ? (
                                <IconeMoeda className="h-3.5 w-3.5" />
                              ) : (
                                <IconeCalendario className="h-3.5 w-3.5" />
                              )}
                              {funilConsorcio(publicoOrg)
                                ? "Iniciar proposta"
                                : lead.nivel_ordem === NIVEL_NO_SHOW || lead.nivel_ordem === NIVEL_REAGENDAMENTO
                                  ? `Reagendar ${reuniao(publicoOrg)}`
                                  : `Agendar ${reuniao(publicoOrg)}`}
                            </button>
                          )
                        )}

                        {permitirProximoContatoRapido && !lead.proximo_follow_em && (
                          <div className="md:hidden">
                            <BotaoProximoContatoRapido leadId={lead.id} />
                          </div>
                        )}
                      </div>
                      );
                    })}
                    {leadsDoNivel.length > (limitesPorColuna[nivel.ordem] ?? 40) && (
                      <button
                        type="button"
                        onClick={() =>
                          setLimitesPorColuna((atual) => ({
                            ...atual,
                            [nivel.ordem]: (atual[nivel.ordem] ?? 40) + 40,
                          }))
                        }
                        className="rounded-lg border border-neutral-200 bg-white py-3 text-sm font-semibold text-neutral-700 shadow-sm transition hover:bg-neutral-50"
                      >
                        Mostrar mais ({leadsDoNivel.length - (limitesPorColuna[nivel.ordem] ?? 40)} restantes)
                      </button>
                    )}
                    </>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        <div className="pointer-events-none absolute right-0 top-0 hidden h-full w-16 bg-gradient-to-l from-[#f4f5f7] to-transparent md:block" />

        <button
          type="button"
          onClick={() => rolar("direita")}
          aria-label="Ver próximos níveis"
          className="absolute -right-3 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 shadow-lg transition hover:scale-105 hover:bg-neutral-50 md:flex"
        >
          ›
        </button>
      </div>
      {modalConfirmacao}
    </div>
  );
}
