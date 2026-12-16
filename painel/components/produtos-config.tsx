"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { criarProduto, renomearProduto, excluirProduto, type EstadoProduto } from "@/lib/configuracoes/actions";
import { ehImobiliario } from "@/lib/terminologia";
import { definirDuracaoProduto } from "@/lib/sucesso-cliente/actions";

const campoClasse =
  "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500";
const estadoInicial: EstadoProduto = { erro: null };

type ProdutoLinha = { id: string; nome: string; duracao_meses?: number | null };

// Duração do produto em meses (Samuel, 15/12/26) — com ela, a venda já entra em Sucesso do
// Cliente com o prazo final calculado. Salva ao sair do campo.
function CampoDuracao({ produto }: { produto: ProdutoLinha }) {
  const router = useRouter();
  const [valor, setValor] = useState(produto.duracao_meses != null ? String(produto.duracao_meses) : "");
  const [estado, setEstado] = useState<"parado" | "salvando" | "salvo" | "erro">("parado");
  const [msg, setMsg] = useState<string | null>(null);

  async function salvar() {
    const atual = produto.duracao_meses != null ? String(produto.duracao_meses) : "";
    if (valor.trim() === atual) return;
    const meses = valor.trim() === "" ? null : Number(valor);
    setEstado("salvando");
    setMsg(null);
    const erro = await definirDuracaoProduto(produto.id, meses);
    if (erro) {
      setEstado("erro");
      setMsg(erro);
      return;
    }
    setEstado("salvo");
    router.refresh();
    setTimeout(() => setEstado("parado"), 1500);
  }

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <input
        type="number"
        min={1}
        max={120}
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        onBlur={salvar}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        placeholder="—"
        title={msg ?? "Duração do produto, em meses"}
        className={`w-14 rounded-md border px-2 py-1 text-xs text-neutral-800 ${
          estado === "erro" ? "border-red-400" : "border-neutral-200"
        }`}
      />
      <span className="text-xs text-neutral-500">
        {estado === "salvando" ? "salvando..." : estado === "salvo" ? "salvo ✓" : estado === "erro" ? "erro" : "meses"}
      </span>
    </div>
  );
}

function LinhaProduto({ produto, mostrarDuracao }: { produto: ProdutoLinha; mostrarDuracao: boolean }) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState(produto.nome);
  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function excluir() {
    if (
      !confirm(
        `Tem certeza que quer excluir o produto "${produto.nome}"? Só dá pra excluir se nenhum lead estiver usando ele.`
      )
    ) {
      return;
    }
    setExcluindo(true);
    setErro(null);
    const resultado = await excluirProduto(produto.id);
    if (resultado.erro) {
      setErro(resultado.erro);
      setExcluindo(false);
      return;
    }
    router.refresh();
  }

  async function salvar() {
    const novoNome = nome.trim();
    if (!novoNome || novoNome === produto.nome) {
      setEditando(false);
      setNome(produto.nome);
      return;
    }
    setSalvando(true);
    setErro(null);
    const resultado = await renomearProduto(produto.id, novoNome);
    setSalvando(false);
    if (resultado.erro) {
      setErro(resultado.erro);
      return;
    }
    setEditando(false);
    router.refresh();
  }

  if (editando) {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <input
            autoFocus
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") salvar();
              if (e.key === "Escape") {
                setEditando(false);
                setNome(produto.nome);
              }
            }}
            className={campoClasse}
          />
          <button
            type="button"
            onClick={salvar}
            disabled={salvando}
            className="shrink-0 rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
          >
            {salvando ? "Salvando..." : "Salvar"}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditando(false);
              setNome(produto.nome);
            }}
            className="shrink-0 rounded-md border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50"
          >
            Cancelar
          </button>
        </div>
        {erro && <p className="text-xs text-red-600">{erro}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 rounded-md border border-neutral-100 px-3 py-2">
        <span className="truncate text-sm text-neutral-800">{produto.nome}</span>
        {mostrarDuracao && <CampoDuracao produto={produto} />}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setEditando(true)}
            className="-my-2 px-2 py-2.5 text-xs font-medium text-blue-600 hover:text-blue-700"
          >
            Editar
          </button>
          <button
            type="button"
            onClick={excluir}
            disabled={excluindo}
            className="-my-2 px-2 py-2.5 text-xs font-medium text-red-600 hover:text-red-700 disabled:opacity-60"
          >
            {excluindo ? "Excluindo..." : "Excluir"}
          </button>
        </div>
      </div>
      {erro && <p className="px-3 text-xs text-red-600">{erro}</p>}
    </div>
  );
}

export function ProdutosConfig({
  produtos,
  publicoOrg = "mentoria",
  mostrarDuracao = false,
}: {
  produtos: ProdutoLinha[];
  publicoOrg?: string;
  mostrarDuracao?: boolean;
}) {
  const [estado, acaoFormulario, pendente] = useActionState(criarProduto, estadoInicial);
  const [adicionado, setAdicionado] = useState(false);
  const enviandoRef = useRef(false);

  useEffect(() => {
    if (pendente) {
      enviandoRef.current = true;
      return;
    }
    if (enviandoRef.current) {
      enviandoRef.current = false;
      if (estado.erro === null) {
        setAdicionado(true);
        const timeout = setTimeout(() => setAdicionado(false), 2000);
        return () => clearTimeout(timeout);
      }
    }
  }, [pendente, estado]);

  return (
    <div className="space-y-3">
      <div className="max-h-72 space-y-1.5 overflow-y-auto">
        {produtos.map((produto) => (
          <LinhaProduto key={produto.id} produto={produto} mostrarDuracao={mostrarDuracao} />
        ))}
      </div>

      <form action={acaoFormulario} className="flex items-center gap-2 border-t border-neutral-100 pt-3">
        <input
          name="nome"
          placeholder={`Novo produto (ex.: ${ehImobiliario(publicoOrg) ? "Imóvel X" : "Mentoria VIP"})`}
          className={campoClasse}
        />
        <button
          type="submit"
          disabled={pendente}
          className={`shrink-0 rounded-md px-3 py-2 text-sm font-medium text-white transition disabled:opacity-60 ${
            adicionado ? "bg-green-600 hover:bg-green-600" : "bg-blue-600 hover:bg-blue-700"
          }`}
        >
          {pendente ? "Adicionando..." : adicionado ? "Adicionado ✓" : "Adicionar"}
        </button>
      </form>
      {estado.erro && <p className="text-xs text-red-600">{estado.erro}</p>}
    </div>
  );
}
