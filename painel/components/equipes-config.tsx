"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { criarEquipe, salvarEquipe, arquivarEquipe } from "@/lib/equipes/actions";
import { MenuSelect } from "@/components/menu-select";
import { StatCell } from "@/components/stat-cell";
import { nomeProprio } from "@/lib/texto";

type UsuarioEquipe = { id: string; nome: string; equipe_id: string | null };
type Equipe = { id: string; nome: string; gerente_id: string | null };

const campoClasse =
  "w-full rounded-lg border border-neutral-300 px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 dark:!border-neutral-500 dark:!bg-[#0b1220] dark:!text-white dark:placeholder:!text-neutral-300";

const rotuloClasse = "text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:!text-white/80";

// Iniciais pro círculo ao lado do nome (primeira letra do primeiro e do último nome).
function iniciais(nome: string): string {
  const partes = nomeProprio(nome).split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const primeira = partes[0][0] ?? "";
  const ultima = partes.length > 1 ? (partes[partes.length - 1][0] ?? "") : "";
  return (primeira + ultima).toUpperCase();
}

function Avatar({ nome }: { nome: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700 dark:!bg-blue-500/25 dark:!text-white"
    >
      {iniciais(nome)}
    </span>
  );
}

function IconeEquipe({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function CartaoEquipe({ equipe, usuarios, equipes }: { equipe: Equipe; usuarios: UsuarioEquipe[]; equipes: Equipe[] }) {
  const router = useRouter();
  const [nome, setNome] = useState(equipe.nome);
  const [gerenteId, setGerenteId] = useState<string>(equipe.gerente_id ?? "");
  const idsIniciais = usuarios.filter((u) => u.equipe_id === equipe.id).map((u) => u.id);
  const [membros, setMembros] = useState<string[]>(idsIniciais);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [busca, setBusca] = useState("");
  const [buscaEquipe, setBuscaEquipe] = useState("");

  const nomeDaEquipe = (id: string | null) => equipes.find((e) => e.id === id)?.nome ?? null;
  const gerenteDeOutra = (usuarioId: string) => equipes.find((e) => e.id !== equipe.id && e.gerente_id === usuarioId);
  const bloqueado = (u: UsuarioEquipe) => gerenteId === u.id || !!gerenteDeOutra(u.id);
  const selecionados = usuarios.filter((u) => membros.includes(u.id));
  const disponiveis = usuarios.filter((u) => !membros.includes(u.id) && !bloqueado(u));
  const termo = busca.trim().toLowerCase();
  const filtrados = termo ? disponiveis.filter((u) => u.nome.toLowerCase().includes(termo)) : disponiveis;
  const termoEquipe = buscaEquipe.trim().toLowerCase();
  const selecionadosFiltrados = termoEquipe ? selecionados.filter((u) => u.nome.toLowerCase().includes(termoEquipe)) : selecionados;
  const gerente = usuarios.find((u) => u.id === gerenteId);

  const alterado =
    nome.trim() !== equipe.nome.trim() ||
    gerenteId !== (equipe.gerente_id ?? "") ||
    [...membros].sort().join(",") !== [...idsIniciais].sort().join(",");

  function alternar(id: string) {
    setSalvo(false);
    setMembros((atual) => (atual.includes(id) ? atual.filter((m) => m !== id) : [...atual, id]));
  }

  async function salvar() {
    setSalvando(true);
    setErro(null);
    setSalvo(false);
    const resultado = await salvarEquipe(equipe.id, nome, gerenteId || null, membros);
    setSalvando(false);
    if (resultado.erro) {
      setErro(resultado.erro);
      return;
    }
    setSalvo(true);
    router.refresh();
  }

  async function excluir() {
    if (!confirm(`Excluir a equipe "${equipe.nome}"? Os corretores ficam sem equipe (nenhum lead é apagado).`)) return;
    setSalvando(true);
    const resultado = await arquivarEquipe(equipe.id);
    setSalvando(false);
    if (resultado.erro) {
      setErro(resultado.erro);
      return;
    }
    router.refresh();
  }

  return (
    <article className="overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-md dark:!border-blue-400/40">
      {/* Cabeçalho: o nome da equipe é o destaque. */}
      <header className="flex flex-wrap items-center gap-x-5 gap-y-4 border-b border-neutral-200 px-6 py-5">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md">
          <IconeEquipe className="h-7 w-7" />
        </span>

        <div className="min-w-[220px] flex-1">
          <label htmlFor={`nome-${equipe.id}`} className={rotuloClasse}>
            Nome da equipe
          </label>
          <input
            id={`nome-${equipe.id}`}
            value={nome}
            onChange={(e) => {
              setNome(e.target.value);
              setSalvo(false);
            }}
            maxLength={80}
            placeholder="Nome da equipe"
            className="mt-0.5 w-full rounded-md border-0 border-b-2 border-transparent bg-transparent px-0 py-1 text-2xl font-extrabold tracking-tight text-neutral-900 outline-none transition placeholder:text-neutral-300 hover:border-neutral-300 focus:border-blue-500"
          />
        </div>

        {/* Resumo num cartão só (sem badges soltos). */}
        <div className="flex divide-x divide-neutral-200 rounded-xl border border-neutral-200 bg-neutral-50">
          <StatCell label="Corretores" value={selecionados.length} />
          <StatCell label="Gerente" value={gerente ? nomeProprio(gerente.nome).split(/\s+/)[0] : "—"} />
        </div>
      </header>

      <div className="space-y-6 px-6 py-6">
        {/* Gerente */}
        <div className="max-w-xl space-y-1.5">
          <label className={rotuloClasse}>Gerente da equipe</label>
          <div className="flex items-center gap-3">
            {gerente ? <Avatar nome={gerente.nome} /> : <span className="h-9 w-9 shrink-0 rounded-full border-2 border-dashed border-neutral-300" aria-hidden="true" />}
            <div className="min-w-0 flex-1">
              <MenuSelect
                value={gerenteId}
                placeholder="Sem gerente"
                buscar={usuarios.length > 6}
                buscarPlaceholder="Buscar pelo nome..."
                onChange={(valor) => {
                  setGerenteId(valor);
                  setSalvo(false);
                  // quem vira gerente deixa de ser corretor desta equipe
                  setMembros((atual) => atual.filter((m) => m !== valor));
                }}
                options={[
                  { value: "", label: "Sem gerente" },
                  ...usuarios.map((u) => {
                    const outra = gerenteDeOutra(u.id);
                    return {
                      value: u.id,
                      label: `${nomeProprio(u.nome)}${outra ? ` — gerente da ${outra.nome}` : ""}`,
                      disabled: !!outra,
                    };
                  }),
                ]}
              />
            </div>
          </div>
          <p className="text-xs text-neutral-500 dark:!text-white/80">O gerente só vê os leads e os números dos corretores da sua equipe.</p>
        </div>

        {/* Corretores: à esquerda quem está na equipe, à direita quem ainda não está. */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <section className="overflow-hidden rounded-xl border border-blue-200 bg-white dark:!border-blue-400/40">
            <div className="flex items-center justify-between border-b border-blue-200 bg-blue-50 px-4 py-3 dark:!border-blue-400/40">
              <h3 className="text-sm font-bold text-blue-800 dark:!text-white">Corretores na equipe</h3>
              <span className="text-sm font-extrabold text-blue-800 dark:!text-white">{selecionados.length}</span>
            </div>
            {selecionados.length > 5 && (
              <div className="border-b border-neutral-100 p-3">
                <input className={campoClasse} placeholder="Buscar pelo nome..." value={buscaEquipe} onChange={(e) => setBuscaEquipe(e.target.value)} />
              </div>
            )}
            {/* Mostra 5 por vez; o resto aparece rolando a lista. */}
            <div className="h-[286px] overflow-y-auto rolagem-visivel">
              {selecionados.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                  <IconeEquipe className="h-8 w-8 text-neutral-300" />
                  <p className="text-sm text-neutral-500 dark:!text-white/80">Nenhum corretor na equipe ainda. Adicione pelo lado direito.</p>
                </div>
              ) : selecionadosFiltrados.length === 0 ? (
                <p className="p-6 text-center text-sm text-neutral-500 dark:!text-white/80">Ninguém com esse nome.</p>
              ) : (
                selecionadosFiltrados.map((u) => {
                  const outraEquipe = u.equipe_id && u.equipe_id !== equipe.id ? nomeDaEquipe(u.equipe_id) : null;
                  return (
                    <div key={u.id} className="flex items-center gap-3 border-b border-neutral-100 px-4 py-2.5 last:border-b-0">
                      <Avatar nome={u.nome} />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium text-neutral-900">{nomeProprio(u.nome)}</p>
                        {outraEquipe && <p className="text-xs text-amber-600 dark:!text-amber-300">Sai da {outraEquipe} ao salvar</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => alternar(u.id)}
                        aria-label={`Tirar ${nomeProprio(u.nome)} da equipe`}
                        className="shrink-0 rounded-md border border-red-200 px-3 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:!border-red-400/40 dark:!text-red-300"
                      >
                        Tirar
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
            <div className="flex items-center justify-between border-b border-neutral-200 bg-neutral-50 px-4 py-3">
              <h3 className="text-sm font-bold text-neutral-800">Corretores disponíveis</h3>
              <span className="text-sm font-extrabold text-neutral-800">{disponiveis.length}</span>
            </div>
            {disponiveis.length > 5 && (
              <div className="border-b border-neutral-100 p-3">
                <input className={campoClasse} placeholder="Buscar pelo nome..." value={busca} onChange={(e) => setBusca(e.target.value)} />
              </div>
            )}
            <div className="h-[286px] overflow-y-auto rolagem-visivel">
              {disponiveis.length === 0 ? (
                <div className="flex h-full items-center justify-center px-6 text-center">
                  <p className="text-sm text-neutral-500 dark:!text-white/80">
                    {usuarios.length === 0 ? "Nenhum usuário comum cadastrado ainda." : "Todos os corretores já estão nesta equipe."}
                  </p>
                </div>
              ) : filtrados.length === 0 ? (
                <p className="p-6 text-center text-sm text-neutral-500 dark:!text-white/80">Ninguém com esse nome.</p>
              ) : (
                filtrados.map((u) => {
                  const outraEquipe = u.equipe_id && u.equipe_id !== equipe.id ? nomeDaEquipe(u.equipe_id) : null;
                  return (
                    <div key={u.id} className="flex items-center gap-3 border-b border-neutral-100 px-4 py-2.5 last:border-b-0">
                      <Avatar nome={u.nome} />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium text-neutral-900">{nomeProprio(u.nome)}</p>
                        {outraEquipe && <p className="text-xs text-neutral-400 dark:!text-white/70">Está na {outraEquipe}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => alternar(u.id)}
                        aria-label={`Adicionar ${nomeProprio(u.nome)} à equipe`}
                        className="shrink-0 rounded-md border border-blue-300 px-3 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 dark:!border-blue-400/50 dark:!text-blue-200"
                      >
                        + Adicionar
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {erro && <p className="rounded-lg bg-red-50 px-4 py-2.5 text-sm font-medium text-red-600 dark:!text-red-300">{erro}</p>}
      </div>

      {/* Barra de ações */}
      <footer className="flex flex-wrap items-center gap-3 border-t border-neutral-200 bg-neutral-50 px-6 py-4">
        <button
          type="button"
          onClick={salvar}
          disabled={salvando || !alterado}
          className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
        >
          {salvando ? "Salvando..." : "Salvar equipe"}
        </button>
        {alterado && !salvando && (
          <span className="flex items-center gap-2 text-sm font-medium text-amber-600 dark:!text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
            Alterações não salvas
          </span>
        )}
        {salvo && !alterado && <span className="text-sm font-semibold text-green-600 dark:!text-green-300">✓ Salvo</span>}
        <button
          type="button"
          onClick={excluir}
          disabled={salvando}
          className="ml-auto rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60 dark:!border-red-400/40 dark:!text-red-300"
        >
          Excluir equipe
        </button>
      </footer>
    </article>
  );
}

export function EquipesConfig({ equipes, usuarios }: { equipes: Equipe[]; usuarios: UsuarioEquipe[] }) {
  const router = useRouter();
  const [nomeNova, setNomeNova] = useState("");
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (!nomeNova.trim()) {
      setErro("Dê um nome pra equipe");
      return;
    }
    setCriando(true);
    setErro(null);
    const resultado = await criarEquipe(nomeNova);
    setCriando(false);
    if (resultado.erro) {
      setErro(resultado.erro);
      return;
    }
    setNomeNova("");
    router.refresh();
  }

  const semEquipe = usuarios.filter((u) => !u.equipe_id && !equipes.some((eq) => eq.gerente_id === u.id));

  return (
    <div className="space-y-6">
      {/* Criar nova equipe: faixa de destaque no topo. */}
      <form
        onSubmit={criar}
        className="flex flex-wrap items-center gap-4 rounded-2xl border border-blue-200 bg-white p-4 shadow-md dark:!border-blue-400/40"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-2xl font-bold leading-none text-white" aria-hidden="true">
          +
        </span>
        <div className="min-w-[180px]">
          <p className="text-sm font-extrabold text-neutral-900">Criar nova equipe</p>
          <p className="text-xs text-neutral-500 dark:!text-white/80">Dê um nome; depois escolha o gerente e os corretores.</p>
        </div>
        <input
          className={`${campoClasse} min-w-[220px] flex-1`}
          placeholder="Nome da nova equipe (ex.: Equipe Centro)"
          value={nomeNova}
          onChange={(e) => setNomeNova(e.target.value)}
          maxLength={80}
        />
        <button
          type="submit"
          disabled={criando}
          className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-blue-700 disabled:opacity-60"
        >
          {criando ? "Criando..." : "+ Criar equipe"}
        </button>
      </form>
      {erro && <p className="-mt-3 text-sm font-medium text-red-600 dark:!text-red-300">{erro}</p>}

      {equipes.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-blue-200 px-4 py-10 text-center dark:!border-blue-300/50">
          <IconeEquipe className="h-9 w-9 text-blue-300" />
          <p className="text-sm font-medium text-neutral-500 dark:!text-white">Nenhuma equipe criada ainda. Crie a primeira acima.</p>
        </div>
      ) : (
        <div className="space-y-5">
          <p className={rotuloClasse}>Suas equipes ({equipes.length})</p>
          {equipes.map((equipe) => (
            <CartaoEquipe key={equipe.id} equipe={equipe} usuarios={usuarios} equipes={equipes} />
          ))}
        </div>
      )}

      {equipes.length > 0 && semEquipe.length > 0 && (
        <p className="text-xs text-neutral-500 dark:!text-white">
          Sem equipe ainda: {semEquipe.map((u) => nomeProprio(u.nome)).join(", ")}.
          {" "}Todo corretor vê só os próprios leads, esteja numa equipe ou não. A equipe serve só pro gerente ver os leads do grupo.
        </p>
      )}
    </div>
  );
}
