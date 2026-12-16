"use client";

import type { ReactNode } from "react";
import {
  calcularFases,
  dataBR,
  dataExtensa,
  estadoDoItem,
  hojeISO,
  primeiroNome,
  progressoJornada,
  proximoEncontro,
  textoMes,
  diasEntre,
  type DadosJornada,
  type ItemJornada,
} from "@/lib/sucesso-cliente/jornada";

// A jornada do cliente, do jeito que ele vê (Samuel, 16/12/26). A MESMA tela serve pra página
// pública do cliente (modo "cliente") e pra prévia dentro do CRM com botões de editar
// (modo "editor"). Nada de texto cortado: tudo quebra de linha.
export type AcoesEditor = {
  aoEditarItem: (item: ItemJornada) => void;
  aoAlternarItem: (item: ItemJornada) => void;
  aoNovoItem: (tipo: "encontro" | "marco") => void;
};

function diaDaSemana(dataISO: string) {
  return new Date(`${dataISO}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long" });
}

function Check({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M4 10.5l4 4 8-9" />
    </svg>
  );
}

function Titulo({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-4">
      <h2 className="text-lg font-bold tracking-tight text-neutral-900">{children}</h2>
      {sub && <p className="mt-0.5 text-sm text-neutral-500">{sub}</p>}
    </div>
  );
}

export function JornadaCliente({
  dados,
  modo,
  editor,
  rodape,
}: {
  dados: DadosJornada;
  modo: "cliente" | "editor";
  editor?: AcoesEditor;
  rodape?: ReactNode;
}) {
  const hoje = hojeISO();
  const editando = modo === "editor" && !!editor;
  const fases = calcularFases(dados.fases, dados.inicio, dados.fim, hoje);
  const progresso = progressoJornada(dados.inicio, dados.fim, hoje);
  const encontros = dados.itens.filter((i) => i.tipo === "encontro");
  const marcos = dados.itens.filter((i) => i.tipo === "marco");
  const encontrosFeitos = encontros.filter((i) => i.feito).length;
  const proximo = proximoEncontro(dados.itens, hoje);
  const diasRestantes = diasEntre(hoje, dados.fim);
  const comecou = diasEntre(dados.inicio, hoje) >= 0;

  return (
    <div className="space-y-8 text-neutral-900">
      {/* Capa */}
      <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-neutral-900 via-neutral-900 to-blue-900 p-6 text-white shadow-lg print:shadow-none sm:p-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-200">
          {dados.empresa} · Jornada do cliente
        </p>
        <h1 className="mt-3 break-words text-2xl font-bold leading-tight sm:text-3xl">
          {modo === "cliente" ? `Olá, ${primeiroNome(dados.nome)}! Esta é a sua jornada.` : `Jornada de ${dados.nome}`}
        </h1>
        {dados.produto && <p className="mt-1 break-words text-sm font-medium text-blue-100">{dados.produto}</p>}
        {dados.promessa && <p className="mt-3 max-w-2xl break-words text-sm leading-relaxed text-neutral-300">{dados.promessa}</p>}

        <div className="mt-6 grid grid-cols-3 divide-x divide-white/15 rounded-xl bg-white/10">
          <div className="px-3 py-3 sm:px-4">
            <p className="text-[11px] text-blue-200">Início</p>
            <p className="mt-0.5 text-sm font-bold sm:text-base">{dataBR(dados.inicio)}</p>
          </div>
          <div className="px-3 py-3 sm:px-4">
            <p className="text-[11px] text-blue-200">Término previsto</p>
            <p className="mt-0.5 text-sm font-bold sm:text-base">{dataBR(dados.fim)}</p>
          </div>
          <div className="px-3 py-3 sm:px-4">
            <p className="text-[11px] text-blue-200">Agora</p>
            <p className="mt-0.5 text-sm font-bold sm:text-base">{textoMes(dados.inicio, dados.fim, hoje)}</p>
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between text-xs text-blue-100">
            <span>{comecou ? `${progresso}% da jornada percorrida` : "A jornada começa em breve"}</span>
            <span>
              {diasRestantes > 0
                ? `${diasRestantes} ${diasRestantes === 1 ? "dia" : "dias"} para o término`
                : diasRestantes === 0
                  ? "Termina hoje"
                  : "Jornada concluída"}
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-gradient-to-r from-blue-400 to-emerald-400 transition-all" style={{ width: `${progresso}%` }} />
          </div>
          {encontros.length > 0 && (
            <p className="mt-2 text-xs text-blue-100">
              {encontrosFeitos} de {encontros.length} {encontros.length === 1 ? "encontro realizado" : "encontros realizados"}
            </p>
          )}
        </div>
      </section>

      {/* Próximo encontro */}
      {proximo && (
        <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-blue-700">Seu próximo encontro</p>
          <p className="mt-1 break-words text-lg font-bold text-neutral-900">{proximo.titulo}</p>
          <p className="mt-0.5 text-sm font-medium text-blue-800 first-letter:uppercase">
            {diaDaSemana(proximo.data!)}, {dataExtensa(proximo.data!)}
            {proximo.hora ? ` às ${proximo.hora}` : ""}
          </p>
          {proximo.objetivo && <p className="mt-2 break-words text-sm text-neutral-600">{proximo.objetivo}</p>}
        </section>
      )}

      {/* Meta e resultado */}
      {(dados.meta || dados.resultado || editando) && (
        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm print:shadow-none">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-neutral-500">Sua meta</p>
            <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-neutral-800">
              {dados.meta || (editando ? "Ainda não definida. Escreva a meta do cliente na aba Jornada, em “Meta e resultados”." : "—")}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-700">Resultados até agora</p>
            <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-neutral-800">
              {dados.resultado || (editando ? "Ainda sem resultados registrados." : "Os resultados vão aparecer aqui conforme a jornada avança.")}
            </p>
          </div>
        </section>
      )}

      {/* Fases */}
      {fases.length > 0 && (
        <section>
          <Titulo sub="O caminho completo, do primeiro dia ao resultado final.">A estrutura da sua jornada</Titulo>
          <ol className="space-y-4">
            {fases.map((f, i) => (
              <li
                key={`${f.nome}-${i}`}
                className={`rounded-2xl border p-5 shadow-sm print:break-inside-avoid print:shadow-none ${
                  f.estado === "andamento" ? "border-blue-300 bg-blue-50/60 ring-1 ring-blue-200" : "border-neutral-200 bg-white"
                }`}
              >
                <div className="flex items-start gap-4">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                      f.estado === "concluida"
                        ? "bg-emerald-500 text-white"
                        : f.estado === "andamento"
                          ? "bg-blue-600 text-white"
                          : "bg-neutral-200 text-neutral-600"
                    }`}
                  >
                    {f.estado === "concluida" ? <Check className="h-4 w-4" /> : i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h3 className="break-words text-base font-bold text-neutral-900">{f.nome}</h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          f.estado === "concluida"
                            ? "bg-emerald-100 text-emerald-700"
                            : f.estado === "andamento"
                              ? "bg-blue-600 text-white"
                              : "bg-neutral-100 text-neutral-500"
                        }`}
                      >
                        {f.estado === "concluida" ? "Concluída" : f.estado === "andamento" ? "Você está aqui" : "Próxima"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-neutral-500">
                      {dataBR(f.inicio)} até {dataBR(f.fim)}
                    </p>
                    <p className="mt-2 break-words text-sm leading-relaxed text-neutral-700">{f.descricao}</p>
                    {f.entregas.length > 0 && (
                      <div className="mt-3">
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">O que você recebe</p>
                        <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                          {f.entregas.map((e, k) => (
                            <li key={`${e}-${k}`} className="flex items-start gap-2 text-sm text-neutral-700">
                              <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${f.estado === "concluida" ? "bg-emerald-100 text-emerald-600" : "bg-neutral-100 text-neutral-400"}`}>
                                <Check className="h-2.5 w-2.5" />
                              </span>
                              <span className="break-words">{e}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Encontros */}
      {(encontros.length > 0 || editando) && (
        <section>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <Titulo sub="Cada encontro tem um objetivo claro e termina com um resumo do que foi feito.">Seus encontros</Titulo>
            {editando && (
              <button
                type="button"
                onClick={() => editor.aoNovoItem("encontro")}
                className="mb-4 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 shadow-sm hover:bg-neutral-50 print:hidden"
              >
                + Encontro
              </button>
            )}
          </div>
          <ol className="space-y-3">
            {encontros.map((it, i) => (
              <LinhaItem key={it.id ?? `${it.titulo}-${i}`} item={it} numero={i + 1} modo={modo} editor={editor} hoje={hoje} />
            ))}
          </ol>
        </section>
      )}

      {/* Marcos */}
      {(marcos.length > 0 || editando) && (
        <section>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <Titulo sub="As conquistas e entregas combinadas ao longo do caminho.">Marcos da jornada</Titulo>
            {editando && (
              <button
                type="button"
                onClick={() => editor.aoNovoItem("marco")}
                className="mb-4 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 shadow-sm hover:bg-neutral-50 print:hidden"
              >
                + Marco
              </button>
            )}
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {marcos.map((it, i) => (
              <LinhaItem key={it.id ?? `${it.titulo}-${i}`} item={it} modo={modo} editor={editor} hoje={hoje} compacto />
            ))}
          </ul>
        </section>
      )}

      {/* Como funciona */}
      {dados.como_funciona.length > 0 && (
        <section>
          <Titulo sub="Como vamos trabalhar juntos do começo ao fim.">Como funciona o acompanhamento</Titulo>
          <div className="grid gap-3 sm:grid-cols-2">
            {dados.como_funciona.map((c, k) => (
              <div key={`${c.titulo}-${k}`} className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm print:break-inside-avoid print:shadow-none">
                <h3 className="break-words text-sm font-bold text-neutral-900">{c.titulo}</h3>
                <p className="mt-1.5 break-words text-sm leading-relaxed text-neutral-600">{c.texto}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {rodape}

      {dados.responsavel && (
        <p className="border-t border-neutral-200 pt-5 text-center text-xs text-neutral-400">
          Seu acompanhamento é conduzido por <span className="font-semibold text-neutral-600">{dados.responsavel}</span>
          {dados.responsavel !== dados.empresa ? ` · ${dados.empresa}` : ""}
        </p>
      )}
    </div>
  );
}

function LinhaItem({
  item,
  numero,
  modo,
  editor,
  hoje,
  compacto = false,
}: {
  item: ItemJornada;
  numero?: number;
  modo: "cliente" | "editor";
  editor?: AcoesEditor;
  hoje: string;
  compacto?: boolean;
}) {
  const estado = estadoDoItem(item, hoje);
  const editando = modo === "editor" && !!editor;
  // Pro cliente, "atrasado" vira só "a confirmar" (sem cor de alerta).
  const rotulo =
    estado === "feito"
      ? "Realizado"
      : estado === "hoje"
        ? "Hoje"
        : estado === "atrasado"
          ? editando
            ? "Atrasado"
            : "A confirmar"
          : estado === "agendar"
            ? item.tipo === "marco"
              ? "Pendente"
              : "A agendar"
            : item.confirmado
              ? "Agendado"
              : "Previsto";
  const corRotulo =
    estado === "feito"
      ? "bg-emerald-100 text-emerald-700"
      : estado === "hoje"
        ? "bg-blue-600 text-white"
        : estado === "atrasado" && editando
          ? "bg-amber-100 text-amber-700"
          : item.confirmado && estado === "previsto"
            ? "bg-blue-100 text-blue-700"
            : "bg-neutral-100 text-neutral-500";

  const conteudo = (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <h3 className="break-words text-sm font-bold text-neutral-900">
          {numero ? `${numero}. ` : ""}
          {item.titulo}
        </h3>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${corRotulo}`}>{rotulo}</span>
      </div>
      {item.data && (item.confirmado || item.feito) && (
        <p className="mt-0.5 text-xs font-medium text-neutral-500 first-letter:uppercase">
          {diaDaSemana(item.data)}, {dataBR(item.data)}
          {item.hora ? ` às ${item.hora}` : ""}
        </p>
      )}
      {item.data && !item.confirmado && !item.feito && estado !== "agendar" && (
        <p className="mt-0.5 text-xs font-medium text-neutral-500">Previsto para {dataBR(item.data, true)}</p>
      )}
      {item.objetivo && <p className="mt-1.5 break-words text-sm leading-relaxed text-neutral-600">{item.objetivo}</p>}
      {item.feito && item.resumo && (
        <div className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-700">O que foi trabalhado</p>
          <p className="mt-0.5 whitespace-pre-line break-words text-sm leading-relaxed text-neutral-700">{item.resumo}</p>
        </div>
      )}
      {item.link && (
        <a
          href={item.link}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-block break-all text-xs font-semibold text-blue-600 hover:underline"
        >
          Abrir material do encontro
        </a>
      )}
      {editando && (
        <div className="mt-2.5 flex flex-wrap gap-2 print:hidden">
          <button
            type="button"
            onClick={() => editor.aoAlternarItem(item)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
              item.feito ? "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50" : "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
            }`}
          >
            {item.feito ? "Desmarcar como feito" : "Marcar como feito"}
          </button>
          <button
            type="button"
            onClick={() => editor.aoEditarItem(item)}
            className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-600 hover:bg-neutral-50"
          >
            Editar
          </button>
        </div>
      )}
    </div>
  );

  return (
    <li
      className={`flex items-start gap-3.5 rounded-2xl border bg-white p-4 shadow-sm print:break-inside-avoid print:shadow-none ${
        estado === "hoje" ? "border-blue-300 ring-1 ring-blue-200" : "border-neutral-200"
      } ${compacto ? "" : "sm:p-5"}`}
    >
      <span
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
          estado === "feito" ? "bg-emerald-500 text-white" : "border-2 border-neutral-300 bg-white text-transparent"
        }`}
      >
        <Check className="h-3.5 w-3.5" />
      </span>
      {conteudo}
    </li>
  );
}
