"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { criarEquipe, salvarEquipe, arquivarEquipe } from "@/lib/equipes/actions";
import { MenuSelect } from "@/components/menu-select";
import { nomeProprio } from "@/lib/texto";

type UsuarioEquipe = { id: string; nome: string; equipe_id: string | null };
type Equipe = { id: string; nome: string; gerente_id: string | null };

const campoClasse =
  "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 dark:!border-neutral-500 dark:!bg-[#0b1220] dark:!text-white dark:placeholder:!text-neutral-300";

function CartaoEquipe({ equipe, usuarios, equipes }: { equipe: Equipe; usuarios: UsuarioEquipe[]; equipes: Equipe[] }) {
  const router = useRouter();
  const [nome, setNome] = useState(equipe.nome);
  const [gerenteId, setGerenteId] = useState<string>(equipe.gerente_id ?? "");
  const [membros, setMembros] = useState<string[]>(usuarios.filter((u) => u.equipe_id === equipe.id).map((u) => u.id));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [busca, setBusca] = useState("");

  const nomeDaEquipe = (id: string | null) => equipes.find((e) => e.id === id)?.nome ?? null;
  const gerenteDeOutra = (usuarioId: string) => equipes.find((e) => e.id !== equipe.id && e.gerente_id === usuarioId);

  const bloqueado = (u: UsuarioEquipe) => gerenteId === u.id || !!gerenteDeOutra(u.id);
  const selecionados = usuarios.filter((u) => membros.includes(u.id));
  const disponiveis = usuarios.filter((u) => !membros.includes(u.id) && !bloqueado(u));
  const termo = busca.trim().toLowerCase();
  const filtrados = termo ? disponiveis.filter((u) => u.nome.toLowerCase().includes(termo)) : disponiveis;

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
    <div className="space-y-4 rounded-xl border border-blue-100 bg-white p-4 shadow-sm dark:!border-blue-400/40">
      <div className="space-y-1">
        <label className="text-xs font-medium text-neutral-600 dark:!text-white">Nome da equipe</label>
        <input
          className={campoClasse}
          value={nome}
          onChange={(e) => {
            setNome(e.target.value);
            setSalvo(false);
          }}
          maxLength={80}
        />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-neutral-600 dark:!text-white">Gerente da equipe</label>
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
        <p className="text-xs text-neutral-500 dark:!text-white">O gerente só vê os leads e os números dos corretores desta equipe.</p>
      </div>

      {/* Corretores em dois lados, todos visíveis (sem rolagem): à esquerda quem está na equipe
          (botão × pra tirar), à direita quem ainda não está (botão + pra adicionar). */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-blue-700 dark:!text-blue-300">Na equipe ({selecionados.length})</label>
          <div className="overflow-hidden rounded-md border border-blue-200 bg-blue-50/60 dark:!border-blue-300/40 dark:!bg-blue-500/10">
            {selecionados.length === 0 ? (
              <p className="p-3 text-center text-xs text-neutral-500 dark:!text-white/80">Nenhum corretor na equipe ainda. Adicione pelo lado direito.</p>
            ) : (
              selecionados.map((u) => {
                const outraEquipe = u.equipe_id && u.equipe_id !== equipe.id ? nomeDaEquipe(u.equipe_id) : null;
                return (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-3 border-b border-blue-100 px-3 py-2 text-sm text-neutral-900 last:border-b-0 dark:!border-white/10 dark:!text-white"
                  >
                    <span className="min-w-0 break-words">
                      {nomeProprio(u.nome)}
                      {outraEquipe && <span className="ml-1.5 text-xs text-amber-600 dark:!text-amber-300">(sai da {outraEquipe})</span>}
                    </span>
                    <button
                      type="button"
                      onClick={() => alternar(u.id)}
                      aria-label={`Tirar ${nomeProprio(u.nome)} da equipe`}
                      className="shrink-0 rounded px-2 py-0.5 text-xs font-medium text-red-600 transition hover:bg-red-50 dark:!text-red-300 dark:hover:!bg-white/10"
                    >
                      × Tirar
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-neutral-600 dark:!text-white">
            Disponíveis ({disponiveis.length})
          </label>
          {disponiveis.length > 8 && (
            <input
              className={campoClasse}
              placeholder="Buscar pelo nome..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          )}
          <div className="overflow-hidden rounded-md border border-neutral-200 bg-white dark:!border-neutral-500 dark:!bg-[#0b1220]">
            {disponiveis.length === 0 ? (
              <p className="p-3 text-center text-xs text-neutral-400 dark:!text-white/80">
                {usuarios.length === 0 ? "Nenhum usuário comum cadastrado ainda." : "Todos os corretores já estão nesta equipe."}
              </p>
            ) : filtrados.length === 0 ? (
              <p className="p-3 text-center text-xs text-neutral-400 dark:!text-white/80">Ninguém com esse nome.</p>
            ) : (
              filtrados.map((u) => {
                const outraEquipe = u.equipe_id && u.equipe_id !== equipe.id ? nomeDaEquipe(u.equipe_id) : null;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => alternar(u.id)}
                    className="flex w-full items-center justify-between gap-3 border-b border-neutral-100 px-3 py-2 text-left text-sm text-neutral-800 transition last:border-b-0 hover:bg-blue-50 dark:!border-white/10 dark:!text-white dark:hover:!bg-white/10"
                  >
                    <span className="min-w-0 break-words">
                      {nomeProprio(u.nome)}
                      {outraEquipe && <span className="ml-1.5 text-xs text-neutral-400 dark:!text-white/70">(está na {outraEquipe})</span>}
                    </span>
                    <span className="shrink-0 text-xs font-medium text-blue-600 dark:!text-blue-300">+ Adicionar</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {erro && <p className="text-sm text-red-600">{erro}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={salvar}
          disabled={salvando}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
        >
          {salvando ? "Salvando..." : "Salvar equipe"}
        </button>
        <button type="button" onClick={excluir} disabled={salvando} className="text-sm text-red-600 hover:underline disabled:opacity-60">
          Excluir equipe
        </button>
        {salvo && <span className="text-sm text-green-600">✓ Salvo</span>}
      </div>
    </div>
  );
}

export function EquipesConfig({ equipes, usuarios }: { equipes: Equipe[]; usuarios: UsuarioEquipe[] }) {
  const router = useRouter();
  const [nomeNova, setNomeNova] = useState("");
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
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
    <div className="space-y-4">
      <form onSubmit={criar} className="flex flex-wrap items-start gap-2">
        <input
          className={`${campoClasse} max-w-xs`}
          placeholder="Nome da nova equipe (ex.: Equipe Centro)"
          value={nomeNova}
          onChange={(e) => setNomeNova(e.target.value)}
          maxLength={80}
        />
        <button
          type="submit"
          disabled={criando || !nomeNova.trim()}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
        >
          {criando ? "Criando..." : "+ Criar equipe"}
        </button>
      </form>
      {erro && <p className="text-sm text-red-600">{erro}</p>}

      {equipes.length === 0 ? (
        <p className="rounded-lg border border-dashed border-neutral-300 px-4 py-6 text-center text-sm text-neutral-400 dark:!border-blue-300/50 dark:!text-white">
          Nenhuma equipe criada ainda.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {equipes.map((equipe) => (
            <CartaoEquipe key={equipe.id} equipe={equipe} usuarios={usuarios} equipes={equipes} />
          ))}
        </div>
      )}

      {equipes.length > 0 && semEquipe.length > 0 && (
        <p className="text-xs text-neutral-500 dark:!text-white">
          Sem equipe ainda: {semEquipe.map((u) => nomeProprio(u.nome)).join(", ")}. Quem não está em nenhuma equipe continua vendo só os próprios leads.
        </p>
      )}
    </div>
  );
}
