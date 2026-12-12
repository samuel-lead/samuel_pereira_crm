"use client";

import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  adicionarFotosImovel,
  definirCapaImovel,
  removerFotoImovel,
  type FotoImovel,
} from "@/lib/imoveis/actions";

const MAXIMO_FOTOS = 10;
// Lado maior da foto depois de reduzida. Foto de celular tem 4000+ px e vários MB;
// reduzida aqui, antes de enviar, ela fica leve e qualquer formato (até vertical) entra.
const LADO_MAXIMO = 1600;

type FotoNaTela = { chave: string; id?: string; url: string; caminho: string };

async function prepararFoto(arquivo: File): Promise<Blob> {
  const bitmap = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("sem canvas");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("sem imagem");
  return blob;
}

// Galeria de fotos do imóvel (até 10). Dois jeitos de usar:
//  - persistir = false (cadastro novo): as fotos sobem pro storage na hora, mas só
//    viram registro quando a pessoa salva o imóvel (vão num campo escondido do formulário).
//  - persistir = true (imóvel já salvo): adicionar, remover e trocar a capa gravam na hora.
export function GaleriaFotosImovel({
  imovelId,
  fotosIniciais = [],
  persistir,
  onEnviando,
}: {
  imovelId: string;
  fotosIniciais?: { id: string; url: string; caminho: string }[];
  persistir: boolean;
  onEnviando?: (enviando: boolean) => void;
}) {
  const [fotos, setFotos] = useState<FotoNaTela[]>(
    fotosIniciais.map((f) => ({ chave: f.id, id: f.id, url: f.url, caminho: f.caminho }))
  );
  const [enviando, setEnviando] = useState(0);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const vagas = MAXIMO_FOTOS - fotos.length - enviando;

  function mudarEnviando(delta: number) {
    setEnviando((atual) => {
      const novo = atual + delta;
      onEnviando?.(novo > 0);
      return novo;
    });
  }

  async function aoEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const escolhidas = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (escolhidas.length === 0) return;
    setErro(null);
    setAviso(null);

    const imagens = escolhidas.filter((a) => a.type.startsWith("image/"));
    const aceitas = imagens.slice(0, Math.max(0, vagas));
    const sobraram = imagens.length - aceitas.length;
    const naoImagem = escolhidas.length - imagens.length;
    if (sobraram > 0) {
      setAviso(`Cada imóvel pode ter até ${MAXIMO_FOTOS} fotos — ${sobraram} não ${sobraram === 1 ? "entrou" : "entraram"}.`);
    } else if (naoImagem > 0) {
      setAviso(`${naoImagem} arquivo${naoImagem === 1 ? "" : "s"} ignorado${naoImagem === 1 ? "" : "s"} (não ${naoImagem === 1 ? "é imagem" : "são imagens"}).`);
    }
    if (aceitas.length === 0) return;

    mudarEnviando(aceitas.length);
    const supabase = createClient();
    const enviadas: FotoImovel[] = [];
    let falhas = 0;

    // Uma por vez: o celular não engasga com 10 fotos grandes ao mesmo tempo.
    for (const arquivo of aceitas) {
      try {
        const blob = await prepararFoto(arquivo);
        const caminho = `galeria/${imovelId}/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage
          .from("fotos-imoveis")
          .upload(caminho, blob, { contentType: "image/jpeg" });
        if (error) throw error;
        const { data } = supabase.storage.from("fotos-imoveis").getPublicUrl(caminho);
        enviadas.push({ url: data.publicUrl, caminho });
      } catch {
        falhas += 1;
      }
    }
    mudarEnviando(-aceitas.length);

    if (falhas > 0) {
      setErro(
        `Não consegui enviar ${falhas} foto${falhas === 1 ? "" : "s"}. Tente de novo (se for foto HEIC do iPhone, envie em JPG).`
      );
    }
    if (enviadas.length === 0) return;

    if (persistir) {
      const resultado = await adicionarFotosImovel(imovelId, enviadas);
      if (resultado.erro || !resultado.fotos) {
        setErro(resultado.erro ?? "Não consegui salvar as fotos.");
        return;
      }
      setFotos((atual) => [
        ...atual,
        ...resultado.fotos!.map((f) => ({ chave: f.id, id: f.id, url: f.url, caminho: f.caminho })),
      ]);
    } else {
      setFotos((atual) => [...atual, ...enviadas.map((f) => ({ chave: f.caminho, url: f.url, caminho: f.caminho }))]);
    }
  }

  async function remover(foto: FotoNaTela) {
    setErro(null);
    if (persistir && foto.id) {
      const resultado = await removerFotoImovel(imovelId, foto.id);
      if (resultado.erro) {
        setErro(resultado.erro);
        return;
      }
    }
    setFotos((atual) => atual.filter((f) => f.chave !== foto.chave));
  }

  async function tornarCapa(foto: FotoNaTela) {
    setErro(null);
    if (persistir && foto.id) {
      const resultado = await definirCapaImovel(imovelId, foto.id);
      if (resultado.erro) {
        setErro(resultado.erro);
        return;
      }
    }
    setFotos((atual) => [foto, ...atual.filter((f) => f.chave !== foto.chave)]);
  }

  const podeAdicionar = vagas > 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium text-neutral-700">Fotos do imóvel</label>
        <span className="text-xs text-neutral-400">
          {fotos.length} de {MAXIMO_FOTOS}
        </span>
      </div>

      {/* Só no cadastro novo: vai junto com o formulário quando a pessoa salva. */}
      {!persistir && (
        <>
          <input type="hidden" name="imovel_id" value={imovelId} />
          <input
            type="hidden"
            name="fotos_json"
            value={JSON.stringify(fotos.map((f) => ({ url: f.url, caminho: f.caminho })))}
          />
        </>
      )}

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {fotos.map((foto, indice) => (
          <div
            key={foto.chave}
            className="group relative aspect-[4/3] overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={foto.url} alt={`Foto ${indice + 1} do imóvel`} className="h-full w-full object-cover" />
            {indice === 0 && (
              <span className="absolute left-1 top-1 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow">
                Capa
              </span>
            )}
            <button
              type="button"
              onClick={() => remover(foto)}
              title="Remover foto"
              aria-label="Remover foto"
              className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-sm font-bold leading-none text-white transition hover:bg-red-600"
            >
              ×
            </button>
            {indice !== 0 && (
              <button
                type="button"
                onClick={() => tornarCapa(foto)}
                className="absolute inset-x-1 bottom-1 rounded bg-black/60 px-1 py-0.5 text-[10px] font-medium text-white opacity-100 transition hover:bg-blue-600 sm:opacity-0 sm:group-hover:opacity-100"
              >
                Usar como capa
              </button>
            )}
          </div>
        ))}

        {Array.from({ length: enviando }).map((_, i) => (
          <div
            key={`enviando-${i}`}
            className="flex aspect-[4/3] animate-pulse items-center justify-center rounded-lg border border-dashed border-blue-300 bg-blue-50 text-[11px] font-medium text-blue-600"
          >
            Enviando...
          </div>
        ))}

        {podeAdicionar && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-neutral-300 bg-white text-neutral-500 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-600"
          >
            <span className="text-2xl leading-none">+</span>
            <span className="text-[11px] font-medium">Adicionar fotos</span>
          </button>
        )}
      </div>

      <input ref={inputRef} type="file" accept="image/*" multiple onChange={aoEscolher} className="hidden" />

      <p className="text-xs text-neutral-400">
        Escolha várias de uma vez (até {MAXIMO_FOTOS}). A primeira é a capa que aparece na lista — dá pra trocar.
      </p>
      {aviso && <p className="text-xs text-amber-600">{aviso}</p>}
      {erro && <p className="text-xs text-red-600">{erro}</p>}
    </div>
  );
}
