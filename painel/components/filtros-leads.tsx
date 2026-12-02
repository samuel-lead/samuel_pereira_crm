"use client";

import { useEffect, useRef, useState } from "react";
import { usePosicaoPainel } from "@/lib/usar-posicao-painel";
import { useRouter, useSearchParams } from "next/navigation";
import { IconeChevronBaixo } from "@/components/icons";

function DropdownFiltro({
  rotulo,
  valorSelecionado,
  opcoes,
  aoSelecionar,
  // "Funil" é o segundo botão da fileira — grudado no lado esquerdo (como
  // "Usuários", o primeiro) o menu dele estourava pra fora da tela no
  // celular, cortando os nomes mais compridos (Samuel pegou ao vivo).
  // Ancorado pela direita ele abre pro lado que tem espaço de sobra.
  alinhar = "esquerda",
  textoVazio,
}: {
  // Mostrado quando não há nenhuma opção (ex.: nenhum imóvel cadastrado ainda).
  textoVazio?: string;
  rotulo: string;
  valorSelecionado: string;
  opcoes: { valor: string; texto: string }[];
  aoSelecionar: (valor: string) => void;
  alinhar?: "esquerda" | "direita";
}) {
  const [aberto, setAberto] = useState(false);
  const { painelRef, paraCima } = usePosicaoPainel(aberto);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function aoClicarFora(evento: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(evento.target as Node)) {
        setAberto(false);
      }
    }
    document.addEventListener("mousedown", aoClicarFora);
    return () => document.removeEventListener("mousedown", aoClicarFora);
  }, []);

  const opcaoAtual = opcoes.find((o) => o.valor === valorSelecionado);
  const ativo = !!valorSelecionado;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setAberto((atual) => !atual)}
        className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium shadow-sm outline-none transition ${
          ativo
            ? "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
            : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50"
        }`}
      >
        {opcaoAtual ? opcaoAtual.texto : rotulo}
        <IconeChevronBaixo
          className={`h-3.5 w-3.5 transition-transform ${
            ativo ? "text-blue-500" : "text-neutral-400"
          } ${aberto ? "rotate-180" : ""}`}
        />
      </button>

      {aberto && (
        <div
          ref={painelRef}
          className={`absolute z-20 ${paraCima ? "bottom-full mb-1.5" : "top-full mt-1.5"} max-h-72 w-64 max-w-[calc(100vw-2rem)] overflow-y-auto whitespace-normal break-words rounded-lg border border-neutral-200 bg-white p-1.5 shadow-lg ${
            alinhar === "direita" ? "right-0" : "left-0"
          }`}
        >
          <button
            type="button"
            onClick={() => {
              aoSelecionar("");
              setAberto(false);
            }}
            className={`block w-full rounded-md px-3 py-2 text-left text-sm transition hover:bg-neutral-50 ${
              !valorSelecionado ? "font-medium text-blue-700" : "text-neutral-500"
            }`}
          >
            Todos
          </button>
          {opcoes.length === 0 && textoVazio && (
            <p className="px-3 py-2 text-xs text-neutral-400">{textoVazio}</p>
          )}
          {opcoes.map((opcao) => (
            <button
              key={opcao.valor}
              type="button"
              onClick={() => {
                aoSelecionar(opcao.valor);
                setAberto(false);
              }}
              className={`block w-full whitespace-normal break-words rounded-md px-3 py-2 text-left text-sm transition hover:bg-neutral-50 ${
                opcao.valor === valorSelecionado ? "font-medium text-blue-700" : "text-neutral-700"
              }`}
            >
              {opcao.texto}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function FiltrosLeads({
  usuarios,
  origens,
  usuarioInicial,
  origemInicial,
  imoveis,
  imovelInicial,
  baseHref = "/leads",
  esconderUsuarios = false,
}: {
  usuarios: { id: string; nome: string }[];
  origens: string[];
  usuarioInicial?: string;
  origemInicial?: string;
  // Só imobiliário: filtra os leads pelo imóvel/empreendimento de interesse.
  imoveis?: { id: string; nome: string }[];
  imovelInicial?: string;
  baseHref?: string;
  // Base de leads só tem o filtro de Funil (Samuel pediu só esse).
  esconderUsuarios?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function construirUrl(usuario: string, origem: string, imovel?: string) {
    // Preserva outros parâmetros já na URL (ex.: "busca") — sem isso,
    // trocar um filtro apagava o que a pessoa tinha digitado na busca.
    const params = new URLSearchParams(searchParams.toString());
    if (usuario) params.set("usuario", usuario);
    else params.delete("usuario");
    if (origem) params.set("origem", origem);
    else params.delete("origem");
    if (imovel !== undefined) {
      if (imovel) params.set("imovel", imovel);
      else params.delete("imovel");
    }
    const query = params.toString();
    return query ? `${baseHref}?${query}` : baseHref;
  }

  return (
    <div className="flex items-center gap-2 whitespace-nowrap">
      {!esconderUsuarios && (
        <DropdownFiltro
          rotulo="Usuários"
          valorSelecionado={usuarioInicial ?? ""}
          opcoes={usuarios.map((usuario) => ({ valor: usuario.id, texto: usuario.nome }))}
          aoSelecionar={(valor) => router.push(construirUrl(valor, origemInicial ?? ""))}
        />
      )}
      <DropdownFiltro
        rotulo="Funil"
        alinhar="direita"
        valorSelecionado={origemInicial ?? ""}
        opcoes={origens.map((origem) => ({ valor: origem, texto: origem }))}
        aoSelecionar={(valor) => router.push(construirUrl(usuarioInicial ?? "", valor))}
      />
      {imoveis && (
        <DropdownFiltro
          rotulo="Imóvel"
          alinhar="direita"
          textoVazio="Nenhum imóvel cadastrado ainda. Cadastre em Imóveis."
          valorSelecionado={imovelInicial ?? ""}
          opcoes={imoveis.map((i) => ({ valor: i.id, texto: i.nome }))}
          aoSelecionar={(valor) =>
            router.push(construirUrl(usuarioInicial ?? "", origemInicial ?? "", valor))
          }
        />
      )}
    </div>
  );
}
