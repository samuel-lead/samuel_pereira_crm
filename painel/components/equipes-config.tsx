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

  const nomeDaEquipe = (id: string | null) => equipes.find((e) => e.id === id)?.nome ?? null;
  const gerenteDeOutra = (usuarioId: string) => equipes.find((e) => e.id !== equipe.id && e.gerente_id === usuarioId);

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

      <div className="space-y-1">
        <label className="text-xs font-medium text-neutral-600 dark:!text-white">Corretores da equipe ({membros.length})</label>
        <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-neutral-200 bg-white p-2">
          {usuarios.length === 0 && <p className="p-1 text-xs text-neutral-400 dark:!text-white">Nenhum usuário comum cadastrado ainda.</p>}
          {usuarios.map((u) => {
            const ehGerente = gerenteId === u.id;
            const eGerenteDeOutra = !!gerenteDeOutra(u.id);
            const outraEquipe = u.equipe_id && u.equipe_id !== equipe.id ? nomeDaEquipe(u.equipe_id) : null;
            return (
              <label
                key={u.id}
                className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${
                  ehGerente || eGerenteDeOutra ? "text-neutral-300 dark:!text-white/60" : "cursor-pointer text-neutral-800 hover:bg-neutral-50 dark:!text-white dark:hover:!bg-white/10"
                }`}
              >
                <input
                  type="checkbox"
                  checked={membros.includes(u.id)}
                  disabled={ehGerente || eGerenteDeOutra}
                  onChange={() => alternar(u.id)}
                />
                <span className="min-w-0 break-words">{nomeProprio(u.nome)}</span>
                {outraEquipe && membros.includes(u.id) && (
                  <span className="text-xs text-amber-600">(sai da {outraEquipe})</span>
                )}
                {outraEquipe && !membros.includes(u.id) && <span className="text-xs text-neutral-400 dark:!text-white/90">({outraEquipe})</span>}
                {ehGerente && <span className="text-xs">(gerente)</span>}
              </label>
            );
          })}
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
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
