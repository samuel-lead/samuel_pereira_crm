// Samuel (04/12/26): lead que veio do formulário de tráfego (Veend) mostra, no
// topo do perfil, o que ele respondeu e como ficou classificado — "super
// qualificado", "qualificado" ou "desqualificado" (regra: resposta de
// investimento; ver migration 20261204230000). Antes isso só existia como
// uma nota escondida na linha do tempo.
import { rotuloDoAnuncio, type AnuncioLead } from "@/lib/iscas/anuncio";

export type RespostasFormulario = {
  formulario: string;
  respondido_em: string | null;
  itens: { pergunta: string; resposta: string }[];
};

const TEMAS: Record<
  string,
  { texto: string; frase: string; faixa: string; fundo: string; selo: string; resposta: string }
> = {
  super_qualificado: {
    texto: "Super qualificado",
    frase: "Consegue investir o valor cheio",
    faixa: "bg-violet-500 dark:!bg-violet-400",
    fundo: "border-violet-200 bg-violet-50 dark:!border-violet-400/40 dark:!bg-violet-500/15",
    selo: "bg-violet-600 text-white dark:!bg-violet-500",
    resposta: "text-violet-900 dark:!text-violet-100",
  },
  qualificado: {
    texto: "Qualificado",
    frase: "Consegue investir só uma parte",
    faixa: "bg-emerald-500 dark:!bg-emerald-400",
    fundo: "border-emerald-200 bg-emerald-50 dark:!border-emerald-400/40 dark:!bg-emerald-500/15",
    selo: "bg-emerald-600 text-white dark:!bg-emerald-500",
    resposta: "text-emerald-900 dark:!text-emerald-100",
  },
  desqualificado: {
    texto: "Desqualificado",
    frase: "Não consegue investir agora",
    faixa: "bg-neutral-400 dark:!bg-neutral-400",
    fundo: "border-neutral-200 bg-neutral-50 dark:!border-neutral-500/50 dark:!bg-neutral-500/15",
    selo: "bg-neutral-600 text-white dark:!bg-neutral-500",
    resposta: "text-neutral-800 dark:!text-neutral-100",
  },
};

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

// Quebra a nota antiga ("Respostas do formulário "X":\n• pergunta: resposta")
// em perguntas e respostas — usada na linha do tempo pra ficar legível.
export function lerNotaDeRespostas(
  conteudo: string
): { formulario: string; itens: { pergunta: string; resposta: string }[] } | null {
  const m = /^Respostas do formulário "(.*?)":\n?/.exec(conteudo);
  if (!m) return null;
  const itens: { pergunta: string; resposta: string }[] = [];
  for (const linha of conteudo.slice(m[0].length).split("\n")) {
    if (!linha.startsWith("• ")) continue;
    const corpo = linha.slice(2);
    const corte = corpo.lastIndexOf(": ");
    if (corte === -1) continue;
    itens.push({ pergunta: corpo.slice(0, corte).trim(), resposta: corpo.slice(corte + 2).trim() });
  }
  return itens.length > 0 ? { formulario: m[1], itens } : null;
}

export function SeloQualificacaoFormulario({ qualificacao }: { qualificacao: string | null }) {
  const tema = qualificacao ? TEMAS[qualificacao] : null;
  if (!tema) return null;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${tema.selo}`}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
      {tema.texto}
    </span>
  );
}

export function RespostasFormularioCard({
  qualificacao,
  respostas,
  anuncio,
}: {
  qualificacao: string | null;
  respostas: RespostasFormulario | null;
  // De qual anúncio o lead veio (só quando o link do anúncio levou os parâmetros).
  anuncio?: AnuncioLead | null;
}) {
  if (!respostas || !Array.isArray(respostas.itens) || respostas.itens.length === 0) return null;
  const tema = qualificacao ? TEMAS[qualificacao] : null;

  return (
    <div
      className={`overflow-hidden rounded-xl border shadow-sm ${
        tema ? tema.fundo : "border-neutral-200 bg-white"
      }`}
    >
      <div className={`h-1.5 w-full ${tema ? tema.faixa : "bg-neutral-300"}`} />
      <div className="space-y-3 px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
              Veio do formulário
            </p>
            <p className="truncate text-sm font-semibold text-neutral-900">{respostas.formulario}</p>
          </div>
          <SeloQualificacaoFormulario qualificacao={qualificacao} />
        </div>

        {tema && <p className="text-sm text-neutral-600">{tema.frase}</p>}

        {rotuloDoAnuncio(anuncio) && (
          <div className="rounded-lg bg-white/70 px-3 py-2.5 dark:!bg-black/25">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">📢 Veio do anúncio</p>
            <p className="mt-1 break-words text-base font-bold text-neutral-900">{rotuloDoAnuncio(anuncio)}</p>
            {(anuncio?.utm_campaign && anuncio.utm_campaign !== rotuloDoAnuncio(anuncio)) || anuncio?.utm_term ? (
              <p className="mt-0.5 break-words text-xs text-neutral-500">
                {[
                  anuncio?.utm_campaign && anuncio.utm_campaign !== rotuloDoAnuncio(anuncio)
                    ? `Campanha: ${anuncio.utm_campaign}`
                    : null,
                  anuncio?.utm_term && anuncio.utm_term !== rotuloDoAnuncio(anuncio)
                    ? `Conjunto: ${anuncio.utm_term}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
          </div>
        )}

        <div className="space-y-2.5">
          {respostas.itens.map((item, i) => (
            <div key={i} className="rounded-lg bg-white/70 px-3 py-2.5 dark:!bg-black/25">
              <p className="text-xs leading-relaxed text-neutral-500">{item.pergunta}</p>
              <p className={`mt-1 text-base font-bold ${tema ? tema.resposta : "text-neutral-900"}`}>
                {item.resposta}
              </p>
            </div>
          ))}
        </div>

        {respostas.respondido_em && (
          <p className="text-[11px] text-neutral-400">Respondido em {formatarData(respostas.respondido_em)}</p>
        )}
      </div>
    </div>
  );
}

// Nota "Respostas do formulário" na linha do tempo — em vez de um parágrafo
// corrido, mostra cada pergunta pequena e a resposta em destaque.
export function NotaRespostasFormulario({
  formulario,
  itens,
}: {
  formulario: string;
  itens: { pergunta: string; resposta: string }[];
}) {
  return (
    <div className="mt-1 space-y-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5 dark:!border-neutral-600 dark:!bg-white/5">
      <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
        Respostas do formulário · {formulario}
      </p>
      {itens.map((item, i) => (
        <div key={i}>
          <p className="text-xs leading-relaxed text-neutral-500">{item.pergunta}</p>
          <p className="mt-0.5 text-sm font-bold text-neutral-900">{item.resposta}</p>
        </div>
      ))}
    </div>
  );
}
