"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { salvarPlantao } from "@/lib/plantao/actions";
import { IconeBusca, IconeX } from "@/components/icons";
import { nomeProprio, removerAcento } from "@/lib/texto";

export type CorretorPlantao = { id: string; nome: string; recebe: boolean };

function iniciais(nome: string): string {
  const partes = nomeProprio(nome).split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  return ((partes[0][0] ?? "") + (partes.length > 1 ? (partes[partes.length - 1][0] ?? "") : "")).toUpperCase();
}

// Plantão de leads: o administrador marca quem recebe os leads novos (tráfego/formulários).
export function PlantaoConfig({ corretores }: { corretores: CorretorPlantao[] }) {
  const router = useRouter();
  const idsSalvos = useMemo(() => corretores.filter((c) => c.recebe).map((c) => c.id), [corretores]);
  const [marcados, setMarcados] = useState<Set<string>>(new Set(idsSalvos));
  const [busca, setBusca] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);

  const mudou =
    marcados.size !== idsSalvos.length || idsSalvos.some((id) => !marcados.has(id));

  const visiveis = useMemo(() => {
    const termo = removerAcento(busca.trim().toLowerCase());
    if (!termo) return corretores;
    return corretores.filter((c) => removerAcento(c.nome.toLowerCase()).includes(termo));
  }, [corretores, busca]);

  function alternar(id: string) {
    setSalvo(false);
    setErro(null);
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  function definirTodos(valor: boolean) {
    setSalvo(false);
    setErro(null);
    setMarcados(valor ? new Set(corretores.map((c) => c.id)) : new Set());
  }

  async function salvar() {
    setSalvando(true);
    setErro(null);
    setSalvo(false);
    const resultado = await salvarPlantao([...marcados]);
    setSalvando(false);
    if (resultado.erro) {
      setErro(resultado.erro);
      return;
    }
    setSalvo(true);
    router.refresh();
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <p className="rounded-lg bg-white px-3.5 py-2 text-sm text-neutral-700 shadow-sm dark:!bg-[#0b1220] dark:!text-white">
          <span className="text-lg font-black tabular-nums text-neutral-900 dark:!text-white">{marcados.size}</span>{" "}
          de {corretores.length} corretores vão receber leads
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => definirTodos(true)}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50 dark:!border-neutral-500 dark:!bg-transparent dark:!text-white"
          >
            Marcar todos
          </button>
          <button
            type="button"
            onClick={() => definirTodos(false)}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50 dark:!border-neutral-500 dark:!bg-transparent dark:!text-white"
          >
            Desmarcar todos
          </button>
        </div>
        {corretores.length > 8 && (
          <label className="ml-auto flex min-w-[220px] items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 dark:!border-neutral-500 dark:!bg-[#0b1220]">
            <IconeBusca className="h-4 w-4 shrink-0 text-neutral-400" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar corretor"
              className="w-full border-0 bg-transparent p-0 text-sm text-neutral-900 outline-none placeholder:text-neutral-400 focus:ring-0 dark:!text-white"
            />
            {busca && (
              <button type="button" onClick={() => setBusca("")} title="Limpar busca" className="text-neutral-400 hover:text-neutral-700">
                <IconeX className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
        )}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {visiveis.map((c) => {
          const ligado = marcados.has(c.id);
          return (
            <button
              key={c.id}
              type="button"
              role="switch"
              aria-checked={ligado}
              onClick={() => alternar(c.id)}
              className={`flex items-center gap-3 rounded-xl border-2 px-3.5 py-3 text-left transition ${
                ligado
                  ? "border-green-400 bg-white shadow-sm dark:!bg-[#0b1220]"
                  : "border-transparent bg-white/60 opacity-70 hover:opacity-100 dark:!bg-[#0b1220]/60"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                  ligado ? "bg-green-100 text-green-700" : "bg-neutral-200 text-neutral-500"
                }`}
              >
                {iniciais(c.nome)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-neutral-900 dark:!text-white">
                  {nomeProprio(c.nome)}
                </span>
                <span className={`flex items-center gap-1.5 text-xs font-medium ${ligado ? "text-green-700" : "text-neutral-500 dark:!text-white/70"}`}>
                  <span className={`h-2 w-2 rounded-full ${ligado ? "bg-green-500" : "bg-neutral-400"}`} />
                  {ligado ? "Recebe leads" : "Não recebe"}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${ligado ? "bg-green-500" : "bg-neutral-300"}`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${ligado ? "left-[22px]" : "left-0.5"}`}
                />
              </span>
            </button>
          );
        })}
        {visiveis.length === 0 && (
          <p className="col-span-full py-6 text-center text-sm text-neutral-500">Nenhum corretor encontrado</p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={salvar}
          disabled={salvando || !mudou || marcados.size === 0}
          className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {salvando ? "Salvando..." : "Salvar plantão"}
        </button>
        {marcados.size === 0 && (
          <span className="text-sm font-medium text-amber-700 dark:!text-amber-300">
            Marque pelo menos um corretor para receber os leads.
          </span>
        )}
        {salvo && <span className="text-sm font-medium text-green-700 dark:!text-green-300">Plantão salvo ✓ Vale para os próximos leads.</span>}
        {erro && <span className="text-sm font-medium text-red-600">{erro}</span>}
      </div>
    </div>
  );
}
