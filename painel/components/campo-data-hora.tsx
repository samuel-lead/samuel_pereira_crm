"use client";

import { useEffect, useRef, useState } from "react";
import { usePosicaoPainel } from "@/lib/usar-posicao-painel";
import { IconeCalendario, IconeChevronBaixo } from "@/components/icons";

const DIAS_SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];
const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

// "2026-09-08T16:21" (o formato que os Server Actions esperam, igual um
// <input type="datetime-local"> nativo) <-> um objeto Date local.
function paraIso(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function deIso(iso: string): Date | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const [, ano, mes, dia, hora, minuto] = m;
  return new Date(Number(ano), Number(mes) - 1, Number(dia), Number(hora), Number(minuto));
}

function paraExibicao(d: Date | null) {
  if (!d) return "";
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Aceita digitar "08/09/2026 16:21" (com ou sem a hora, com ou sem as
// barras/espaço — só os números importam) e também aceita colar algo já
// no formato ISO do próprio campo.
function dePrimeiraTentativa(texto: string): Date | null {
  const iso = deIso(texto);
  if (iso) return iso;
  const digitos = texto.replace(/\D/g, "");
  if (digitos.length < 8) return null;
  const dia = Number(digitos.slice(0, 2));
  const mes = Number(digitos.slice(2, 4));
  const ano = Number(digitos.slice(4, 8));
  const hora = digitos.length >= 10 ? Number(digitos.slice(8, 10)) : 0;
  const minuto = digitos.length >= 12 ? Number(digitos.slice(10, 12)) : 0;
  const d = new Date(ano, mes - 1, dia, hora, minuto);
  if (Number.isNaN(d.getTime()) || d.getMonth() !== mes - 1 || d.getDate() !== dia) return null;
  return d;
}

function inicioDoMes(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

// Hora e minuto do calendário: dá pra digitar direto (como o resto do
// campo) OU clicar nas setinhas — maiores que a setinha minúscula nativa
// do <input type="number">, que era difícil de acertar o clique (Samuel
// pediu especificamente pra aumentar essas setas).
function SeletorNumero({
  valor,
  onIncrementar,
  onDecrementar,
  onDigitar,
}: {
  valor: string;
  onIncrementar: () => void;
  onDecrementar: () => void;
  onDigitar: (texto: string) => void;
}) {
  // Guarda o que a pessoa está digitando à parte do valor "oficial" (que
  // vem sempre com 2 dígitos, tipo "01") — sem isso, digitar só o "1" já
  // virava "01" na hora, atropelando o resto do número antes dela terminar
  // de digitar (Samuel pegou isso ao vivo: "digito um número e aparece o
  // zero e não deixa digitar mais"). Só confirma pro campo pai quando
  // completar 2 dígitos ou quando sair do campo.
  const [textoLocal, setTextoLocal] = useState(valor);
  useEffect(() => {
    setTextoLocal(valor);
  }, [valor]);

  function aoDigitar(e: React.ChangeEvent<HTMLInputElement>) {
    const digitos = e.target.value.replace(/\D/g, "").slice(0, 2);
    setTextoLocal(digitos);
    if (digitos.length === 2) onDigitar(digitos);
  }

  function aoSairDoCampo() {
    if (textoLocal) onDigitar(textoLocal);
    else setTextoLocal(valor);
  }

  return (
    <div className="flex h-11 items-stretch overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm ring-1 ring-black/[0.02] transition focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
      <input
        type="text"
        inputMode="numeric"
        value={textoLocal}
        onChange={aoDigitar}
        onBlur={aoSairDoCampo}
        className="w-11 border-none bg-transparent px-1 text-center text-base font-semibold text-neutral-800 outline-none"
      />
      <div className="flex flex-col border-l border-neutral-200 bg-gradient-to-b from-neutral-50 to-neutral-100/60">
        <button
          type="button"
          onClick={onIncrementar}
          className="flex h-1/2 w-9 items-center justify-center border-b border-neutral-200 text-neutral-400 transition hover:bg-blue-50 hover:text-blue-600 active:bg-blue-100"
        >
          <IconeChevronBaixo className="h-4 w-4 rotate-180" />
        </button>
        <button
          type="button"
          onClick={onDecrementar}
          className="flex h-1/2 w-9 items-center justify-center text-neutral-400 transition hover:bg-blue-50 hover:text-blue-600 active:bg-blue-100"
        >
          <IconeChevronBaixo className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

// Calendário feito do zero (não o nativo do navegador) — o nativo trava o
// teclado assim que abre automaticamente com qualquer clique (só dá pra
// digitar OU usar o calendário, nunca os dois juntos). Aqui as duas coisas
// convivem: digita direto no campo de texto a qualquer momento, ou clica
// em qualquer lugar do campo pra abrir esse calendário maior e escolhe com
// o mouse — sem um atrapalhar o outro (Samuel pediu as duas formas).
export function CampoDataHora({
  name,
  id,
  required,
  value,
  defaultValue,
  onChange,
  min,
  max,
  autoFocus,
  disabled,
  className,
  calendario = "flutuante",
}: {
  name?: string;
  id?: string;
  required?: boolean;
  // Controlado (o pai guarda o valor, ex.: BlocoReativarLead) — mesmo
  // padrão do MenuSelect/ProdutoSelect já usados no projeto.
  value?: string;
  // Não-controlado (o próprio componente guarda e manda num input
  // escondido com `name`, pra formulário comum ler via FormData).
  defaultValue?: string;
  onChange?: (isoDatetimeLocal: string) => void;
  min?: string;
  max?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  className?: string;
  // Onde o calendário abre. "flutuante" (padrão): por cima do que estiver
  // embaixo. "linha": no fluxo, empurrando o que está embaixo (serve em
  // card comum, onde a página rola). "lado": ao lado do painel no desktop
  // (no celular cai em "linha") — pros painéis presos no topo do modal, onde
  // o calendário cobria "Cancelar reunião" e, empurrando, os botões saíam da
  // tela sem jeito de rolar até eles (Samuel, 28/10/26).
  calendario?: "flutuante" | "linha" | "lado";
}) {
  const controlado = value !== undefined;
  const [internoValor, setInternoValor] = useState(defaultValue ?? "");
  const valorAtual = controlado ? value! : internoValor;
  const dataAtual = deIso(valorAtual);

  const [texto, setTexto] = useState(paraExibicao(dataAtual));
  const [aberto, setAberto] = useState(false);
  const { painelRef, paraCima } = usePosicaoPainel(aberto);
  const [mesExibido, setMesExibido] = useState(inicioDoMes(dataAtual ?? new Date()));
  const [hora, setHora] = useState(dataAtual ? pad(dataAtual.getHours()) : "");
  const [minuto, setMinuto] = useState(dataAtual ? pad(dataAtual.getMinutes()) : "");
  const containerRef = useRef<HTMLDivElement>(null);

  // O valor pode mudar por fora (ex.: outro campo resetando o form) — sem
  // isso o texto digitado ficava "preso" mostrando um valor antigo.
  useEffect(() => {
    const d = deIso(valorAtual);
    setTexto(paraExibicao(d));
    if (d) {
      setMesExibido(inicioDoMes(d));
      setHora(pad(d.getHours()));
      setMinuto(pad(d.getMinutes()));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valorAtual]);

  useEffect(() => {
    function aoClicarFora(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setAberto(false);
      }
    }
    document.addEventListener("mousedown", aoClicarFora);
    return () => document.removeEventListener("mousedown", aoClicarFora);
  }, []);

  function definirValor(d: Date) {
    const iso = paraIso(d);
    if (!controlado) setInternoValor(iso);
    onChange?.(iso);
  }

  function aoDigitar(e: React.ChangeEvent<HTMLInputElement>) {
    setTexto(e.target.value);
    const d = dePrimeiraTentativa(e.target.value);
    // Digitar direto no campo passava reto por cima do min/max — só o
    // clique no calendário respeitava (diaBloqueado). Samuel pegou isso
    // ao vivo: digitando dava pra colocar uma data anterior a hoje mesmo
    // com o campo travado pra não deixar.
    if (d && !foraDoIntervalo(d)) {
      definirValor(d);
      setMesExibido(inicioDoMes(d));
      setHora(pad(d.getHours()));
      setMinuto(pad(d.getMinutes()));
    }
  }

  function aoSairDoCampo() {
    // Se não deu pra entender o que foi digitado, volta a mostrar o
    // último valor válido em vez de deixar um texto quebrado na tela.
    setTexto(paraExibicao(deIso(valorAtual)));
  }

  function escolherDia(dia: number) {
    const h = Number(hora || 0);
    const m = Number(minuto || 0);
    const d = new Date(mesExibido.getFullYear(), mesExibido.getMonth(), dia, h, m);
    if (foraDoIntervalo(d)) return;
    definirValor(d);
    setTexto(paraExibicao(d));
  }

  function aoMudarHorario(novaHora: string, novoMinuto: string) {
    setHora(novaHora);
    setMinuto(novoMinuto);
    if (!dataAtual) return;
    const d = new Date(dataAtual);
    d.setHours(Number(novaHora || 0), Number(novoMinuto || 0));
    definirValor(d);
    setTexto(paraExibicao(d));
  }

  const primeiroDiaSemana = new Date(mesExibido.getFullYear(), mesExibido.getMonth(), 1).getDay();
  const diasNoMes = new Date(mesExibido.getFullYear(), mesExibido.getMonth() + 1, 0).getDate();
  const celulas: (number | null)[] = [
    ...Array(primeiroDiaSemana).fill(null),
    ...Array.from({ length: diasNoMes }, (_, i) => i + 1),
  ];

  const dataMin = min ? deIso(min) : null;
  const dataMax = max ? deIso(max) : null;

  // Compara só o DIA (não a hora exata) — bloqueia qualquer dia anterior
  // ao de "min", mas permite escolher esse mesmo dia mesmo que a hora
  // exata já tenha passado. Usada tanto pelo clique no calendário quanto
  // por quem digita a data direto no campo de texto (ver aoDigitar) —
  // antes só o clique respeitava, digitar passava reto por cima.
  function foraDoIntervalo(d: Date) {
    if (dataMin) {
      const fimDoDia = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
      if (fimDoDia < dataMin) return true;
    }
    if (dataMax) {
      const inicioDoDia = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
      if (inicioDoDia > dataMax) return true;
    }
    return false;
  }

  function diaBloqueado(dia: number) {
    return foraDoIntervalo(new Date(mesExibido.getFullYear(), mesExibido.getMonth(), dia, 12, 0));
  }

  const campoClasse =
    className ??
    "w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500";

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          placeholder="dd/mm/aaaa --:--"
          value={texto}
          onChange={aoDigitar}
          onBlur={aoSairDoCampo}
          onFocus={() => setAberto(true)}
          onClick={() => setAberto(true)}
          autoFocus={autoFocus}
          disabled={disabled}
          required={required}
          // Sem isso o navegador mostra aquela lista preta de sugestão com
          // datas já digitadas antes nesse campo (autocomplete nativo do
          // Chrome) — some cima do calendário próprio daqui, ficava feio e
          // confuso (Samuel pegou ao vivo).
          autoComplete="off"
          className={`${campoClasse} pr-9`}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setAberto((v) => !v)}
          disabled={disabled}
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-neutral-400 hover:text-neutral-600 disabled:cursor-not-allowed"
        >
          <IconeCalendario className="h-4 w-4" />
        </button>
      </div>

      {!controlado && name && <input type="hidden" name={name} value={valorAtual} required={required} />}

      {aberto && (
        <div
          ref={painelRef}
          className={`rounded-xl border border-neutral-200 bg-white p-3 ${
            calendario === "linha"
              ? "relative mt-2 w-full"
              : calendario === "lado"
              ? "relative mt-2 w-full sm:absolute sm:left-full sm:top-0 sm:z-30 sm:ml-5 sm:mt-0 sm:w-72 sm:shadow-xl"
              : `absolute z-30 ${paraCima ? "bottom-full mb-1" : "mt-1"} w-72 shadow-xl`
          }`}
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMesExibido(new Date(mesExibido.getFullYear(), mesExibido.getMonth() - 1, 1))}
              className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition hover:bg-blue-50 hover:text-blue-600 active:bg-blue-100"
            >
              <IconeChevronBaixo className="h-4 w-4 rotate-90" />
            </button>
            <p className="text-sm font-semibold text-neutral-800">
              {MESES[mesExibido.getMonth()]} de {mesExibido.getFullYear()}
            </p>
            <button
              type="button"
              onClick={() => setMesExibido(new Date(mesExibido.getFullYear(), mesExibido.getMonth() + 1, 1))}
              className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition hover:bg-blue-50 hover:text-blue-600 active:bg-blue-100"
            >
              <IconeChevronBaixo className="h-4 w-4 -rotate-90" />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-neutral-400">
            {DIAS_SEMANA.map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {celulas.map((dia, i) => {
              if (dia === null) return <span key={i} />;
              const selecionado =
                dataAtual &&
                dataAtual.getDate() === dia &&
                dataAtual.getMonth() === mesExibido.getMonth() &&
                dataAtual.getFullYear() === mesExibido.getFullYear();
              const bloqueado = diaBloqueado(dia);
              return (
                <button
                  key={i}
                  type="button"
                  disabled={bloqueado}
                  onClick={() => escolherDia(dia)}
                  className={`rounded-lg py-2 text-sm transition disabled:cursor-not-allowed disabled:text-neutral-300 ${
                    selecionado
                      ? "bg-gradient-to-b from-blue-500 to-blue-600 font-semibold text-white shadow-sm shadow-blue-200"
                      : "text-neutral-700 hover:bg-blue-50"
                  }`}
                >
                  {dia}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-center gap-2 border-t border-neutral-100 pt-3">
            <span className="text-xs font-medium text-neutral-500">Horário</span>
            <SeletorNumero
              valor={hora}
              onIncrementar={() => aoMudarHorario(pad((Number(hora || 0) + 1) % 24), minuto || "00")}
              onDecrementar={() => aoMudarHorario(pad((Number(hora || 0) + 23) % 24), minuto || "00")}
              onDigitar={(texto) => aoMudarHorario(pad(Number(texto || 0) % 24), minuto || "00")}
            />
            <span className="text-lg font-semibold text-neutral-400">:</span>
            <SeletorNumero
              valor={minuto}
              onIncrementar={() => aoMudarHorario(hora || "00", pad((Number(minuto || 0) + 1) % 60))}
              onDecrementar={() => aoMudarHorario(hora || "00", pad((Number(minuto || 0) + 59) % 60))}
              onDigitar={(texto) => aoMudarHorario(hora || "00", pad(Number(texto || 0) % 60))}
            />
          </div>

          <button
            type="button"
            onClick={() => setAberto(false)}
            className="mt-3 w-full rounded-lg bg-gradient-to-b from-blue-500 to-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-blue-200 transition hover:from-blue-600 hover:to-blue-700"
          >
            Pronto
          </button>
        </div>
      )}
    </div>
  );
}
