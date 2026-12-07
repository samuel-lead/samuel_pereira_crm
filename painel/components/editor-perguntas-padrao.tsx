"use client";

import { useState } from "react";
import {
  CHAVES_PERGUNTAS_PADRAO,
  MAX_OPCOES_ATUACAO,
  OPCOES_FIXAS,
  PERGUNTAS_PADRAO,
  type ChavePerguntaPadrao,
  type PerguntasPadrao,
} from "@/lib/iscas/perguntas-padrao";

const campoClasse =
  "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500";

const TITULOS: Record<ChavePerguntaPadrao, { titulo: string; dica: string }> = {
  tempoMercado: {
    titulo: "Pergunta 1 · Tempo de mercado",
    dica: "A 3ª e a 4ª opção contam como pessoa mais experiente (ajuda a deixar o lead como super qualificado).",
  },
  atuacao: {
    titulo: "Pergunta 2 · Quem é a pessoa",
    dica: "Não muda a qualificação. Pode ter de 2 a 8 opções.",
  },
  maiorDesafio: {
    titulo: "Pergunta 3 · Maior desafio",
    dica: "Resposta escrita pela pessoa.",
  },
  prioridade: {
    titulo: "Pergunta 4 · Prioridade",
    dica: "A resposta é Sim ou Não. Se a pessoa responder Não, o lead fica desqualificado.",
  },
  disponibilidadeFinanceira: {
    titulo: "Pergunta 5 · Pode investir?",
    dica: "A 1ª opção é a que conta como “consegue investir”. Qualquer outra deixa o lead desqualificado.",
  },
};

// Editor das perguntas do formulário "normal" (mentoria) — Samuel (07/12/26).
// Nome, WhatsApp e Instagram continuam fixos. Vai pro servidor num campo escondido.
export function EditorPerguntasPadrao({ inicial }: { inicial: PerguntasPadrao }) {
  const [perguntas, setPerguntas] = useState<PerguntasPadrao>(inicial);

  function trocarPergunta(chave: ChavePerguntaPadrao, texto: string) {
    setPerguntas((atual) => ({ ...atual, [chave]: { ...atual[chave], pergunta: texto } }));
  }

  function trocarOpcao(chave: ChavePerguntaPadrao, indice: number, texto: string) {
    setPerguntas((atual) => {
      const opcoes = [...(atual[chave].opcoes ?? [])];
      opcoes[indice] = texto;
      return { ...atual, [chave]: { ...atual[chave], opcoes } };
    });
  }

  function adicionarOpcao(chave: ChavePerguntaPadrao) {
    setPerguntas((atual) => ({
      ...atual,
      [chave]: { ...atual[chave], opcoes: [...(atual[chave].opcoes ?? []), ""] },
    }));
  }

  function removerOpcao(chave: ChavePerguntaPadrao, indice: number) {
    setPerguntas((atual) => ({
      ...atual,
      [chave]: { ...atual[chave], opcoes: (atual[chave].opcoes ?? []).filter((_, i) => i !== indice) },
    }));
  }

  return (
    <div className="space-y-4 rounded-lg border border-neutral-200 bg-neutral-50 p-4">
      <input type="hidden" name="perguntas_qualificacao" value={JSON.stringify(perguntas)} />

      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-neutral-900">Perguntas do formulário</p>
          <p className="mt-0.5 text-xs text-neutral-500">
            Troque o texto das perguntas e das opções quando quiser. Nome, WhatsApp e Instagram continuam
            sempre no final.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPerguntas(PERGUNTAS_PADRAO)}
          className="shrink-0 text-xs font-medium text-blue-600 hover:text-blue-700"
        >
          Voltar ao padrão
        </button>
      </div>

      {CHAVES_PERGUNTAS_PADRAO.map((chave) => {
        const { titulo, dica } = TITULOS[chave];
        const opcoes = perguntas[chave].opcoes;
        const livre = chave === "atuacao";
        return (
          <div key={chave} className="space-y-2 rounded-md border border-neutral-200 bg-white p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-neutral-500">{titulo}</p>
            <textarea
              rows={2}
              value={perguntas[chave].pergunta}
              onChange={(e) => trocarPergunta(chave, e.target.value)}
              maxLength={300}
              className={campoClasse}
              aria-label={titulo}
            />
            {opcoes && (
              <div className="space-y-1.5">
                {opcoes.map((opcao, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="w-5 shrink-0 text-xs font-semibold text-neutral-400">{i + 1}.</span>
                    <input
                      value={opcao}
                      onChange={(e) => trocarOpcao(chave, i, e.target.value)}
                      maxLength={100}
                      className={campoClasse}
                      aria-label={`${titulo}, opção ${i + 1}`}
                    />
                    {livre && opcoes.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removerOpcao(chave, i)}
                        className="shrink-0 text-xs font-medium text-red-600 hover:text-red-700"
                      >
                        Tirar
                      </button>
                    )}
                  </div>
                ))}
                {livre && opcoes.length < MAX_OPCOES_ATUACAO && (
                  <button
                    type="button"
                    onClick={() => adicionarOpcao(chave)}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700"
                  >
                    + Adicionar opção
                  </button>
                )}
                {!livre && OPCOES_FIXAS[chave] && (
                  <p className="text-[11px] text-neutral-400">São sempre {OPCOES_FIXAS[chave]} opções.</p>
                )}
              </div>
            )}
            <p className="text-[11px] text-neutral-400">{dica}</p>
          </div>
        );
      })}
    </div>
  );
}
