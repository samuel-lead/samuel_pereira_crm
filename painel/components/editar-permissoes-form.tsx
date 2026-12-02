"use client";

import { useActionState, useState } from "react";
import { atualizarPermissoes, type EstadoFormulario } from "@/lib/usuarios/actions";
import { paginasParaPublico } from "@/lib/paginas-permitidas";
import { MenuSelect } from "@/components/menu-select";
import { Sdr, ehImobiliario, semCloser } from "@/lib/terminologia";

const estadoInicial: EstadoFormulario = { erro: null };

export function EditarPermissoesForm({
  usuarioId,
  papelAtual,
  funcaoAtual,
  paginasAtuais,
  publicoOrg = "mentoria",
}: {
  usuarioId: string;
  papelAtual: string;
  funcaoAtual: string | null;
  paginasAtuais: string[];
  publicoOrg?: string;
}) {
  const paginasConfiguraveis = paginasParaPublico(publicoOrg);
  const acaoComId = atualizarPermissoes.bind(null, usuarioId);
  const [estado, acaoFormulario] = useActionState(acaoComId, estadoInicial);
  const [papel, setPapel] = useState<"admin" | "membro">(
    papelAtual === "admin" ? "admin" : "membro"
  );

  return (
    <form action={acaoFormulario} className="space-y-4">
      {ehImobiliario(publicoOrg) ? (
        // Mesma ideia do Novo usuário: no imobiliário não tem uma "função"
        // separada do acesso — Corretor/Gerente é a mesma escolha (mais
        // embaixo). Só mantém funcao="sdr" gravado, pra continuar podendo
        // escolher a pessoa como "quem vai fazer a visita".
        <input type="hidden" name="funcao" value="sdr" />
      ) : (
        <div className="space-y-1">
          <label className="text-sm font-medium text-neutral-700" htmlFor="funcao">
            Função
          </label>
          <MenuSelect
            id="funcao"
            name="funcao"
            defaultValue={funcaoAtual ?? ""}
            options={[
              { value: "", label: "— Não definida —" },
              { value: "sdr", label: Sdr(publicoOrg) },
              ...(semCloser(publicoOrg) ? [] : [{ value: "closer", label: "Closer" }]),
            ]}
          />
        </div>
      )}

      <fieldset className="space-y-2 rounded-md border border-neutral-200 bg-neutral-50 p-3">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
          Tipo de acesso
        </legend>

        <label className="flex items-center gap-2 text-sm text-neutral-700">
          <input
            type="radio"
            name="papel"
            value="admin"
            checked={papel === "admin"}
            onChange={() => setPapel("admin")}
          />
          {ehImobiliario(publicoOrg)
            ? "Administrador (dono) — acessa tudo, inclusive Usuários e Configurações"
            : "Administrador — acessa tudo, inclusive Usuários e Configurações"}
        </label>
        <label className="flex items-center gap-2 text-sm text-neutral-700">
          <input
            type="radio"
            name="papel"
            value="membro"
            checked={papel === "membro"}
            onChange={() => setPapel("membro")}
          />
          {ehImobiliario(publicoOrg)
            ? "Corretor ou gerente de equipe — só acessa as páginas escolhidas abaixo (a equipe se escolhe em Configurações → Equipes)"
            : "Membro — só acessa as páginas escolhidas abaixo"}
        </label>
      </fieldset>

      {papel === "membro" && (
        <fieldset className="space-y-2 rounded-md border border-neutral-200 bg-neutral-50 p-3">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Páginas permitidas
          </legend>

          {paginasConfiguraveis.map((pagina) => (
            <label
              key={pagina.chave}
              className="flex items-center gap-2 text-sm text-neutral-700"
            >
              <input
                type="checkbox"
                name="paginas_permitidas"
                value={pagina.chave}
                defaultChecked={paginasAtuais.includes(pagina.chave)}
              />
              {pagina.label}
            </label>
          ))}
        </fieldset>
      )}

      {estado.erro && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-600">
          {estado.erro}
        </p>
      )}

      <button
        type="submit"
        className="w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
      >
        Salvar permissões
      </button>
    </form>
  );
}
