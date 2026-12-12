"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { semFarming, funilConsorcio } from "@/lib/terminologia";
import { NOME_SEM_INTERESSE_CONSORCIO } from "@/lib/niveis";
import { IconeWhatsapp, IconeInstagram, IconeReativar, IconeCalendario } from "@/components/icons";
import { AvatarLead } from "@/components/avatar-lead";
import { ResponsavelSelect } from "@/components/responsavel-select";
import { linkWhatsApp, abrirWhatsApp } from "@/lib/whatsapp";
import { diasDesde } from "@/lib/datas";
import { formatarTelefone, handleInstagram, linkInstagram, origemParaCard } from "@/lib/texto";
import { useAbrirLeadModal } from "@/components/contexto-lead-modal";
import { prefetchLead } from "@/lib/leads/cache-lead";
import { reativarLead, mandarParaFarming } from "@/lib/leads/actions";

const NIVEL_NOVOS_LEADS = 0;

// Mandar um lead da Base pro funil Farming (só no CRM do Samuel). O motivo que ele
// tinha na Base fica guardado e aparece no card do Farming.
function BotaoMandarParaFarming({
  leadId,
  aoEnviar,
  aoFalhar,
}: {
  leadId: string;
  aoEnviar?: (leadId: string) => void;
  aoFalhar?: (leadId: string, mensagem: string) => void;
}) {
  const [pendente, iniciar] = useTransition();
  return (
    <button
      type="button"
      disabled={pendente}
      onClick={(e) => {
        e.stopPropagation();
        aoEnviar?.(leadId);
        iniciar(() => {
          mandarParaFarming(leadId)
            .then((erro) => {
              if (erro) aoFalhar?.(leadId, erro);
            })
            .catch(() => aoFalhar?.(leadId, "Não consegui mandar pro Farming agora. Tente de novo."));
        });
      }}
      className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-600 hover:text-white disabled:opacity-60"
    >
      🌱 {pendente ? "Mandando..." : "Mandar pro Farming"}
    </button>
  );
}

// Botão de rodapé pra tirar o lead da Base sem abrir o card inteiro.
// Samuel pediu: sem escolha de nível — reativar sempre manda o lead pra
// Pré-vendas → Novos Leads. Só aparece o aviso disso e, pra admin, quem vai
// ser o responsável; depois é confirmar.
function BotaoReativar({
  leadId,
  responsavelAtualId,
  usuarios,
  souAdmin,
  aoReativar,
  aoFalhar,
}: {
  leadId: string;
  // O quadro esconde o cartão NA HORA que a pessoa confirma (sem esperar o
  // servidor recarregar a Base inteira); se der erro, o cartão volta.
  aoReativar?: (leadId: string) => void;
  aoFalhar?: (leadId: string, mensagem: string) => void;
  responsavelAtualId?: string | null;
  niveisReativacao?: { ordem: number; nome: string }[];
  numerosVisiveis?: Map<number, number>;
  usuarios: { id: string; nome: string; funcao?: string | null; papel?: string | null }[];
  souAdmin: boolean;
  publicoOrg?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [pendente, iniciarTransicao] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  function aoConfirmar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formData = new FormData(evento.currentTarget);
    const novoResponsavelId = String(formData.get("responsavel_id") ?? "");

    setErro(null);
    aoReativar?.(leadId);
    iniciarTransicao(() => {
      reativarLead(leadId, NIVEL_NOVOS_LEADS, souAdmin ? novoResponsavelId : undefined)
        .then((erro) => {
          setErro(erro);
          if (erro) {
            aoFalhar?.(leadId, erro);
          } else {
            setAberto(false);
          }
        })
        .catch(() => aoFalhar?.(leadId, "Não consegui reativar agora. Tente de novo."));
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
        className="botao-reativar -mx-3.5 -mb-3.5 mt-2.5 flex w-[calc(100%+1.75rem)] items-center justify-center gap-2 rounded-b-xl border-t border-neutral-200 bg-neutral-50 py-3 text-sm font-bold text-neutral-700 transition hover:bg-blue-600 hover:text-white"
      >
        <IconeReativar className="h-4 w-4" />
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
      <p className="text-xs font-medium text-neutral-700">
        Esse lead será redirecionado para a área de Pré-vendas, na aba &quot;Novos Leads&quot;.
      </p>
      {souAdmin && (
        <ResponsavelSelect
          usuarios={usuarios}
          funcaoFiltro="sdr"
          permiteVazio
          incluirAdmins
          valorInicial={responsavelAtualId}
          placeholder="Quem vai ser o responsável..."
        />
      )}
      {erro && <p className="text-[11px] text-red-600">{erro}</p>}
      <div className="flex gap-1.5">
        <button
          type="submit"
          disabled={pendente}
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
    </form>
  );
}

export type LeadBase = {
  id: string;
  nome: string;
  telefone_e164: string | null;
  telefone2_e164?: string | null;
  telefone2_nome?: string | null;
  instagram?: string | null;
  foto_url: string | null;
  origem: string | null;
  quem_indicou?: string | null;
  responsavel_id: string | null;
  entrou_nivel_em: string;
  proposta_valor: number | null;
  motivo_base_detalhe?: string | null;
  // Dia (7h de Brasília) em que o lead volta sozinho pra Novos Leads.
  voltar_da_base_em?: string | null;
};

export type MotivoBase =
  | "desqualificado"
  | "nao_reagendados"
  | "proposta_nao_comprou"
  | "nao_iniciou_conversa"
  | "qualificou_sumiu"
  | "iniciou_sem_interesse"
  | "farming"
  | "sem_condicao_pagar"
  | "comprou_concorrente";

const COLUNAS: { chave: MotivoBase; nome: string; cor: { header: string; borda: string; badge: string } }[] = [
  {
    chave: "desqualificado",
    nome: "Desqualificado",
    cor: { header: "bg-rose-50", borda: "border-rose-200", badge: "bg-rose-200 text-rose-700" },
  },
  {
    chave: "nao_iniciou_conversa",
    nome: "Não consegui iniciar conversa",
    cor: { header: "bg-stone-50", borda: "border-stone-200", badge: "bg-stone-200 text-stone-700" },
  },
  {
    chave: "qualificou_sumiu",
    nome: "Iniciei conversa, qualifiquei e sumiu",
    cor: { header: "bg-slate-50", borda: "border-slate-200", badge: "bg-slate-200 text-slate-700" },
  },
  {
    chave: "iniciou_sem_interesse",
    nome: "Iniciei conversa e não teve interesse",
    cor: { header: "bg-sky-50", borda: "border-sky-200", badge: "bg-sky-200 text-sky-700" },
  },
  {
    chave: "nao_reagendados",
    nome: "Não reagendados",
    cor: { header: "bg-amber-50", borda: "border-amber-200", badge: "bg-amber-200 text-amber-700" },
  },
  {
    chave: "proposta_nao_comprou",
    nome: "Fiz proposta e não comprou",
    cor: { header: "bg-red-50", borda: "border-red-200", badge: "bg-red-200 text-red-700" },
  },
  {
    chave: "farming",
    nome: "Farming",
    cor: { header: "bg-emerald-50", borda: "border-emerald-200", badge: "bg-emerald-200 text-emerald-700" },
  },
  // Só na Banker (consórcio).
  {
    chave: "sem_condicao_pagar",
    nome: "Sem condição de pagar agora",
    cor: { header: "bg-orange-50", borda: "border-orange-200", badge: "bg-orange-200 text-orange-700" },
  },
  {
    chave: "comprou_concorrente",
    nome: "Comprou em outro lugar ou com outra administradora",
    cor: { header: "bg-violet-50", borda: "border-violet-200", badge: "bg-violet-200 text-violet-700" },
  },
];

const COLUNAS_SO_CONSORCIO: MotivoBase[] = ["sem_condicao_pagar", "comprou_concorrente"];

function diasNaBase(entrouNivelEm: string) {
  return diasDesde(entrouNivelEm);
}

function formatarMoeda(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function BaseLeadsBoard({
  leadsPorMotivo,
  nomePorUsuario,
  fotoPorUsuario,
  niveisReativacao,
  numerosVisiveis,
  usuarios,
  souAdmin,
  publicoOrg = "mentoria",
  apenasColunas,
  permitirFarming = false,
}: {
  // Mostra o botão "Mandar pro Farming" nos cards (só no CRM do Samuel).
  permitirFarming?: boolean;
  // Mostra só essas colunas (ex.: a página Farm mostra só "farming").
  apenasColunas?: MotivoBase[];
  leadsPorMotivo: Record<MotivoBase, LeadBase[]>;
  nomePorUsuario: Map<string, string>;
  fotoPorUsuario?: Map<string, string | null>;
  niveisReativacao: { ordem: number; nome: string }[];
  numerosVisiveis: Map<number, number>;
  usuarios: { id: string; nome: string; funcao?: string | null; papel?: string | null }[];
  publicoOrg?: string;
  souAdmin: boolean;
}) {
  const abrirLead = useAbrirLeadModal();
  const scrollRef = useRef<HTMLDivElement>(null);
  const idRoladoRef = useRef<string | null>(null);

  // Leads que a pessoa acabou de reativar: somem do quadro na hora, antes do
  // servidor terminar de recarregar a Base (que é pesada).
  const [escondidos, setEscondidos] = useState<Set<string>>(new Set());
  const [erroReativar, setErroReativar] = useState<string | null>(null);

  // Desenhar milhares de cartões de uma vez trava a tela (a Base da Ketlyn tem
  // 3.400+). Cada coluna mostra os primeiros 50 e um botão "Ver mais".
  const POR_VEZ = 50;
  const [limites, setLimites] = useState<Record<string, number>>({});

  // Quando o servidor já tirou o lead da lista, não precisa mais esconder.
  useEffect(() => {
    const presentes = new Set(Object.values(leadsPorMotivo).flat().map((l) => l.id));
    setEscondidos((atual) => {
      const novo = new Set([...atual].filter((id) => presentes.has(id)));
      return novo.size === atual.size ? atual : novo;
    });
  }, [leadsPorMotivo]);

  function esconder(id: string) {
    setErroReativar(null);
    setEscondidos((atual) => new Set(atual).add(id));
  }
  function desfazerEsconder(id: string, mensagem: string) {
    setEscondidos((atual) => {
      const novo = new Set(atual);
      novo.delete(id);
      return novo;
    });
    setErroReativar(mensagem);
  }

  // Busca achou um lead só: rola a tela sozinha até a coluna dele, mesmo
  // jeito do Kanban de Pré-vendas — senão a pessoa acha que sumiu quando a
  // coluna está fora da área visível.
  useEffect(() => {
    const todosLeads = Object.values(leadsPorMotivo).flat();
    if (todosLeads.length !== 1) {
      idRoladoRef.current = null;
      return;
    }
    const [unico] = todosLeads;
    if (idRoladoRef.current === unico.id) return;
    idRoladoRef.current = unico.id;

    const motivoDoUnico = (Object.keys(leadsPorMotivo) as MotivoBase[]).find((motivo) =>
      leadsPorMotivo[motivo]?.some((l) => l.id === unico.id)
    );
    const coluna = scrollRef.current?.querySelector(`[data-motivo="${motivoDoUnico}"]`);
    coluna?.scrollIntoView({ behavior: "instant", inline: "center", block: "nearest" });
  }, [leadsPorMotivo]);

  return (
    <div className="relative h-full min-h-0 flex-1">
      {erroReativar && (
        <div
          role="alert"
          className="absolute left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700 shadow-md"
        >
          <span>{erroReativar}</span>
          <button type="button" onClick={() => setErroReativar(null)} className="font-semibold underline">
            Fechar
          </button>
        </div>
      )}
      <div ref={scrollRef} className="scrollbar-kanban flex h-full gap-5 overflow-x-auto pb-2 pl-1 pr-1">
      {COLUNAS.filter(
        (c) =>
          (!apenasColunas || apenasColunas.includes(c.chave)) &&
          !(semFarming(publicoOrg) && c.chave === "farming") &&
          !(funilConsorcio(publicoOrg) && c.chave === "nao_reagendados") &&
          !(funilConsorcio(publicoOrg) && c.chave === "qualificou_sumiu") &&
          (funilConsorcio(publicoOrg) || !COLUNAS_SO_CONSORCIO.includes(c.chave))
      ).map((coluna) => {
        const leadsDaColuna = (leadsPorMotivo[coluna.chave] ?? []).filter((l) => !escondidos.has(l.id));
        const limite = limites[coluna.chave] ?? POR_VEZ;
        const leads = leadsDaColuna.slice(0, limite);
        const restantes = leadsDaColuna.length - leads.length;
        return (
          <section
            key={coluna.chave}
            data-motivo={coluna.chave}
            className={`kanban-column flex h-full w-72 shrink-0 flex-col rounded-xl border bg-neutral-50 shadow-sm ${coluna.cor.borda}`}
          >
            <div className={`shrink-0 rounded-t-[10px] border-b-2 ${coluna.cor.borda} ${coluna.cor.header} px-4 py-3.5`}>
              <div className="mb-2 flex items-center justify-between">
                <span
                  className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold ${coluna.cor.badge}`}
                >
                  {leadsDaColuna.length}
                </span>
              </div>
              <h2 className="text-sm font-semibold text-neutral-800">
                {funilConsorcio(publicoOrg) && coluna.chave === "iniciou_sem_interesse"
                  ? NOME_SEM_INTERESSE_CONSORCIO
                  : coluna.nome}
              </h2>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
              {leadsDaColuna.length === 0 ? (
                <p className="rounded-lg border border-dashed border-neutral-300 bg-white/50 px-3 py-6 text-center text-xs text-neutral-400">
                  Nenhum lead aqui
                </p>
              ) : (
                leads.map((lead) => (
                  <div
                    key={lead.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => abrirLead(lead.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") abrirLead(lead.id);
                    }}
                    onMouseEnter={() => prefetchLead(lead.id)}
                    className="kanban-card group block cursor-pointer rounded-xl border border-neutral-200 bg-white p-3.5 shadow-sm transition duration-150 hover:-translate-y-1 hover:shadow-lg has-[.botao-reativar:hover]:translate-y-0 has-[.botao-reativar:hover]:shadow-sm"
                  >
                    <div className="flex items-start gap-2.5">
                      <AvatarLead
                        nome={lead.nome}
                        fotoUrl={lead.foto_url}
                        tamanho="h-9 w-9 text-xs"
                        ampliavel
                        classeBadge={coluna.cor.badge}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-neutral-900 group-hover:underline">
                          {lead.nome}
                        </p>
                        {lead.telefone_e164 && (
                          <p className="truncate text-[13px] text-neutral-500">
                            {formatarTelefone(lead.telefone_e164)}
                          </p>
                        )}
                        {lead.telefone2_e164 && (
                          <p className="truncate text-[13px] text-neutral-500">
                            {formatarTelefone(lead.telefone2_e164)}
                            {lead.telefone2_nome && <span className="text-neutral-400"> ({lead.telefone2_nome})</span>}
                          </p>
                        )}
                        {lead.responsavel_id && nomePorUsuario.get(lead.responsavel_id) && (
                          <p className="flex items-center gap-1 truncate text-xs text-neutral-500">
                            Responsável:{" "}
                            <AvatarLead
                              nome={nomePorUsuario.get(lead.responsavel_id)!}
                              fotoUrl={fotoPorUsuario?.get(lead.responsavel_id)}
                              tamanho="h-4 w-4 text-[8px]"
                            />
                            <span className="truncate font-medium text-neutral-600">
                              {nomePorUsuario.get(lead.responsavel_id)}
                            </span>
                          </p>
                        )}
                        <p className="mt-0.5 text-[11px] font-medium text-neutral-400">
                          Na base há {diasNaBase(lead.entrou_nivel_em)} dia
                          {diasNaBase(lead.entrou_nivel_em) === 1 ? "" : "s"}
                        </p>
                        {lead.voltar_da_base_em && (
                          <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300">
                            <IconeCalendario className="h-3 w-3 shrink-0" />
                            Volta pra Novos Leads em{" "}
                            {new Date(lead.voltar_da_base_em).toLocaleDateString("pt-BR", {
                              timeZone: "America/Sao_Paulo",
                              day: "2-digit",
                              month: "2-digit",
                              year: "2-digit",
                            })}
                          </p>
                        )}
                        {lead.motivo_base_detalhe && (
                          <p className="mt-1 rounded-md bg-rose-50 px-2 py-1 text-xs text-rose-700">
                            {lead.motivo_base_detalhe}
                          </p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {lead.origem && (
                            <span className="inline-block rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">
                              {origemParaCard(lead.origem, lead.quem_indicou)}
                            </span>
                          )}
                          {lead.proposta_valor != null && (
                            <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                              Proposta: {formatarMoeda(lead.proposta_valor)}
                            </span>
                          )}
                          {lead.telefone_e164 && (
                            <a
                              href={linkWhatsApp(lead.telefone_e164)}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                abrirWhatsApp(lead.telefone_e164!);
                              }}
                              title="Chamar no WhatsApp"
                              className="flex shrink-0 items-center gap-1 rounded-full bg-green-700 px-3 py-1.5 text-white transition hover:bg-green-800"
                            >
                              <IconeWhatsapp className="h-3.5 w-3.5" />
                              <span className="text-xs font-medium">WhatsApp</span>
                            </a>
                          )}
                          {lead.telefone2_e164 && (
                            <a
                              href={linkWhatsApp(lead.telefone2_e164)}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                abrirWhatsApp(lead.telefone2_e164!);
                              }}
                              title={`WhatsApp 2${lead.telefone2_nome ? ` — ${lead.telefone2_nome}` : ""}`}
                              className="flex shrink-0 items-center gap-1 rounded-full bg-green-600 px-2.5 py-1.5 text-white transition hover:bg-green-700"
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
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white transition hover:opacity-90"
                            >
                              <IconeInstagram className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                    {permitirFarming && (
                      <BotaoMandarParaFarming leadId={lead.id} aoEnviar={esconder} aoFalhar={desfazerEsconder} />
                    )}
                    <BotaoReativar
                      leadId={lead.id}
                      responsavelAtualId={lead.responsavel_id}
                      niveisReativacao={niveisReativacao}
                      numerosVisiveis={numerosVisiveis}
                      usuarios={usuarios}
                      souAdmin={souAdmin}
                      publicoOrg={publicoOrg}
                      aoReativar={esconder}
                      aoFalhar={desfazerEsconder}
                    />
                  </div>
                ))
              )}
              {restantes > 0 && (
                <button
                  type="button"
                  onClick={() => setLimites((atual) => ({ ...atual, [coluna.chave]: limite + POR_VEZ }))}
                  className="rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-xs font-semibold text-neutral-600 transition hover:bg-neutral-100"
                >
                  Ver mais {Math.min(POR_VEZ, restantes)} (restam {restantes})
                </button>
              )}
            </div>
          </section>
        );
      })}
      </div>
    </div>
  );
}
