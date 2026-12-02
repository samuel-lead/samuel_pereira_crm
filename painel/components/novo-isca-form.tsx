"use client";

import { useActionState, useState } from "react";
import { criarIsca, type EstadoFormulario } from "@/lib/iscas/actions";
import { slugificar } from "@/lib/texto";
import { EditorPerguntas } from "@/components/editor-perguntas";
import { CamposGrupo } from "@/components/campos-grupo";

const estadoInicial: EstadoFormulario = { erro: null };
const campoClasse =
  "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500";
const labelClasse = "text-sm font-medium text-neutral-700";

export function NovoIscaForm({
  dominio,
  tipoInicial = "material",
  somenteFormulario = false,
  instagramFixo = false,
}: {
  dominio: string;
  tipoInicial?: "material" | "contato" | "grupo";
  // Imobiliário (Samuel, 13/11/26): não tem isca, só formulário básico.
  somenteFormulario?: boolean;
  // Empresa com Instagram fixo nos formulários (ex.: SAAB): o campo some e ninguém edita.
  instagramFixo?: boolean;
}) {
  const [estado, acaoFormulario] = useActionState(criarIsca, estadoInicial);
  const [nome, setNome] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTocado, setSlugTocado] = useState(false);
  const [aba, setAba] = useState<"link" | "arquivo">("link");
  const [tipo, setTipo] = useState<"material" | "contato" | "grupo">(somenteFormulario ? "contato" : tipoInicial);

  function aoMudarNome(valor: string) {
    setNome(valor);
    if (!slugTocado) setSlug(slugificar(valor));
  }

  return (
    <form action={acaoFormulario} className="space-y-4">
      <div className="space-y-1">
        <label className={labelClasse} htmlFor="nome">
          {tipo === "material" ? "Nome da isca *" : "Nome do formulário *"}
        </label>
        <input
          id="nome"
          name="nome"
          required
          value={nome}
          onChange={(e) => aoMudarNome(e.target.value)}
          placeholder={
            tipo === "grupo"
              ? "Ex.: Embaixadora Ketlyn"
              : somenteFormulario
              ? "Ex.: Interessados no Residencial Aurora"
              : "Ex.: Aula grátis — Como vender mais imóveis"
          }
          className={campoClasse}
        />
        {tipo === "grupo" && (
          <p className="text-xs text-neutral-400">
            Esse nome vira a <strong>origem</strong> de todo lead que entrar por aqui — é assim que você
            sabe de qual embaixador ele veio.
          </p>
        )}
      </div>

      <div className="space-y-1">
        <label className={labelClasse} htmlFor="slug">
          Link público *
        </label>
        <div className="flex flex-col overflow-hidden rounded-md border border-neutral-300 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 sm:flex-row sm:items-center">
          <span className="truncate bg-neutral-50 px-3 py-1.5 text-xs text-neutral-500 sm:shrink-0 sm:py-2 sm:text-sm">
            {dominio}/
          </span>
          <input
            id="slug"
            name="slug"
            required
            value={slug}
            onChange={(e) => {
              setSlugTocado(true);
              setSlug(slugificar(e.target.value));
            }}
            className="w-full min-w-0 border-0 px-3 py-2 text-sm text-neutral-900 outline-none focus:ring-0 sm:px-2"
          />
        </div>
        <p className="text-xs text-neutral-400">
          Esse é o link que você vai divulgar. Depois de criado, não dá pra trocar.
        </p>
      </div>

      {!somenteFormulario && (
      <div className="space-y-1">
        <label className={labelClasse}>O que você está criando? *</label>
        <div className="flex overflow-hidden rounded-md border border-neutral-200">
          <button
            type="button"
            onClick={() => setTipo("material")}
            className={`flex-1 px-3 py-1.5 text-sm font-medium transition ${
              tipo === "material" ? "bg-blue-600 text-white" : "bg-white text-neutral-600 hover:bg-neutral-50"
            }`}
          >
            Isca (entrega material)
          </button>
          <button
            type="button"
            onClick={() => setTipo("contato")}
            className={`flex-1 px-3 py-1.5 text-sm font-medium transition ${
              tipo === "contato" ? "bg-blue-600 text-white" : "bg-white text-neutral-600 hover:bg-neutral-50"
            }`}
          >
            Formulário (só cadastro)
          </button>
          <button
            type="button"
            onClick={() => setTipo("grupo")}
            className={`flex-1 px-3 py-1.5 text-sm font-medium transition ${
              tipo === "grupo" ? "bg-blue-600 text-white" : "bg-white text-neutral-600 hover:bg-neutral-50"
            }`}
          >
            Grupo do WhatsApp
          </button>
        </div>
        <p className="text-xs text-neutral-400">
          {tipo === "material"
            ? "Isca: a pessoa se cadastra e já recebe o material na hora."
            : tipo === "grupo"
            ? "Grupo: a pessoa digita nome e WhatsApp (o número é conferido) e é levada pro grupo."
            : "Formulário: a pessoa só se cadastra, sem nenhum material pra liberar."}
        </p>
        <input type="hidden" name="tipo" value={tipo} />
      </div>
      )}
      {somenteFormulario && <input type="hidden" name="tipo" value="contato" />}

      {tipo === "material" ? (
        <div className="space-y-1">
          <label className={labelClasse}>Material *</label>
          <div className="flex overflow-hidden rounded-md border border-neutral-200">
            <button
              type="button"
              onClick={() => setAba("link")}
              className={`flex-1 px-3 py-1.5 text-sm font-medium transition ${
                aba === "link" ? "bg-blue-600 text-white" : "bg-white text-neutral-600 hover:bg-neutral-50"
              }`}
            >
              Colar link
            </button>
            <button
              type="button"
              onClick={() => setAba("arquivo")}
              className={`flex-1 px-3 py-1.5 text-sm font-medium transition ${
                aba === "arquivo" ? "bg-blue-600 text-white" : "bg-white text-neutral-600 hover:bg-neutral-50"
              }`}
            >
              Enviar arquivo
            </button>
          </div>

          {aba === "link" ? (
            <div className="space-y-1 pt-2">
              <input
                id="material_url"
                name="material_url"
                type="url"
                placeholder="Link do PDF, da aula, do que for"
                className={campoClasse}
              />
              <p className="text-xs text-neutral-400">
                Pode ser um PDF, um vídeo, uma aula gravada — qualquer link.
              </p>
            </div>
          ) : (
            <div className="space-y-1 pt-2">
              <input
                id="material_arquivo"
                name="material_arquivo"
                type="file"
                accept=".pdf,application/pdf"
                className={`${campoClasse} file:mr-3 file:rounded file:border-0 file:bg-neutral-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-neutral-700`}
              />
              <p className="text-xs text-neutral-400">
                Sobe o PDF direto — a pessoa que se cadastrar já abre ele na hora. Até 20MB.
              </p>
            </div>
          )}
        </div>
      ) : tipo === "grupo" ? (
        <CamposGrupo />
      ) : (
        <div className="space-y-3">
          <div className="space-y-1">
            <label className={labelClasse} htmlFor="whatsapp_contato">
              Adicionar WhatsApp (opcional)
            </label>
            <input
              id="whatsapp_contato"
              name="whatsapp_contato"
              type="tel"
              placeholder="(11) 99999-9999"
              className={campoClasse}
            />
          </div>
          <div className="space-y-1">
            <label className={labelClasse} htmlFor="whatsapp_mensagem">
              Mensagem que já vem preenchida no WhatsApp (opcional)
            </label>
            <textarea
              id="whatsapp_mensagem"
              name="whatsapp_mensagem"
              rows={2}
              placeholder='Ex.: "Olá! Vi o anúncio do imóvel e quero saber mais"'
              className={campoClasse}
            />
          </div>
          {!instagramFixo && (
          <div className="space-y-1">
            <label className={labelClasse} htmlFor="instagram">
              Instagram (opcional)
            </label>
            <input
              id="instagram"
              name="instagram"
              type="text"
              placeholder="@seuinstagram"
              className={campoClasse}
            />
            <p className="text-xs text-neutral-400">
              Se preencher, depois do cadastro aparece o botão &quot;Seguir no Instagram&quot; com o link do seu perfil
              (só quando o formulário não leva pro WhatsApp).
            </p>
          </div>
          )}
          <div className="space-y-1">
            <label className={labelClasse} htmlFor="mensagem_agradecimento">
              Mensagem de agradecimento (aparece depois que a pessoa preencher)
            </label>
            <textarea
              id="mensagem_agradecimento"
              name="mensagem_agradecimento"
              rows={4}
              placeholder="Ex.: Obrigado por preencher! Já já a gente entra em contato com você pra passar todos os detalhes do imóvel."
              className={campoClasse}
            />
          </div>
          <p className="text-xs text-neutral-400">
            Se preencher o WhatsApp, no final aparece um botão pra falar direto com esse número. Se
            deixar em branco, só mostra uma mensagem de agradecimento.
          </p>
        </div>
      )}

      {somenteFormulario && <EditorPerguntas inicial={[]} />}

      {estado.erro && <p className="text-sm text-red-600">{estado.erro}</p>}

      <button
        type="submit"
        className="w-full rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
      >
        {tipo === "material" ? "Criar isca" : tipo === "grupo" ? "Criar formulário do grupo" : "Criar formulário"}
      </button>
    </form>
  );
}
