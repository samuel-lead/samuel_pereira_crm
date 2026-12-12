"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { criarLead, type EstadoFormulario } from "@/lib/leads/actions";
import { OrigemSelect } from "@/components/origem-select";
import { ResponsavelSelect } from "@/components/responsavel-select";
import { ImovelSelect } from "@/components/imovel-select";
import { IconePessoaMais } from "@/components/icons";
import { SegundoWhatsappCampos } from "@/components/segundo-whatsapp-campos";

const estadoInicial: EstadoFormulario = { erro: null };

export function NovoLeadForm({
  usuarios,
  origens,
  souAdmin = true,
  imoveis,
}: {
  usuarios: { id: string; nome: string; funcao?: string | null; papel?: string | null }[];
  origens: { id: string; nome: string }[];
  souAdmin?: boolean;
  // Só imobiliário: lista pro campo opcional "Imóvel de interesse".
  imoveis?: { id: string; titulo: string; bairro: string | null; cidade: string | null }[];
}) {
  const [estado, acaoFormulario, pendente] = useActionState(criarLead, estadoInicial);
  const [origemAtual, setOrigemAtual] = useState("");
  const ehIndicacao = origemAtual.toLowerCase().includes("indica");
  // Toda origem de indicação: o campo "Quem indicou" fica em destaque (o nome
  // aparece no card do lead).
  const destacarQuemIndicou = ehIndicacao;

  return (
    <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-md">
      <div className="relative overflow-hidden bg-[#2563eb] px-6 py-6 text-white">
        <IconePessoaMais className="pointer-events-none absolute -right-4 -top-4 h-28 w-28 text-white/10" />
        <div className="relative flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/30">
              <IconePessoaMais className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold">Novo lead</h2>
              <p className="text-xs text-blue-100">
                Cadastre um contato pra começar a trabalhar ele no funil.
              </p>
            </div>
          </div>
          <Link
            href="/leads"
            className="text-xs font-medium text-blue-100 transition hover:text-white"
          >
            Cancelar
          </Link>
        </div>
      </div>

      <form action={acaoFormulario} className="space-y-4 p-6">
        <div className="space-y-1">
          <label
            className="text-sm font-medium text-neutral-700"
            htmlFor="nome"
          >
            Nome *
          </label>
          <input
            id="nome"
            name="nome"
            required
            placeholder="Nome do lead"
            className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div className="space-y-1">
          <label
            className="text-sm font-medium text-neutral-700"
            htmlFor="telefone"
          >
            {imoveis ? "WhatsApp 1" : "Telefone"}
          </label>
          <input
            id="telefone"
            name="telefone"
            placeholder="+55 62 99999-9999"
            className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* Só imobiliário: o lead pode ter um 2º WhatsApp (casal), com o nome de quem é. */}
        {imoveis && (
          <SegundoWhatsappCampos
            classeRotulo="text-sm font-medium text-neutral-700"
            classeCampo="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none transition focus:border-green-500 focus:ring-1 focus:ring-green-500"
          />
        )}

        <div className="space-y-1">
          <label
            className="text-sm font-medium text-neutral-700"
            htmlFor="documento"
          >
            CPF ou CNPJ <span className="font-normal text-neutral-400">(opcional)</span>
          </label>
          <input
            id="documento"
            name="documento"
            placeholder="Só se tiver — serve pra buscar o lead"
            className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div className="space-y-1">
          <label
            className="text-sm font-medium text-neutral-700"
            htmlFor="instagram"
          >
            Instagram
          </label>
          <input
            id="instagram"
            name="instagram"
            placeholder="@usuario ou link do perfil"
            className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div className="space-y-1">
          <label className="text-sm font-medium text-neutral-700">
            Origem
          </label>
          <OrigemSelect origens={origens} onChange={setOrigemAtual} />
        </div>

        {imoveis && (
          <div className="space-y-1">
            <label className="text-sm font-medium text-neutral-700">
              Imóvel de interesse <span className="font-normal text-neutral-400">(opcional)</span>
            </label>
            <ImovelSelect imoveis={imoveis} />
          </div>
        )}

        {ehIndicacao && (
          <div
            className={`space-y-1 ${
              destacarQuemIndicou
                ? "rounded-lg border-2 border-amber-400 bg-amber-50 p-3 dark:border-amber-500 dark:bg-amber-950/30"
                : ""
            }`}
          >
            <label
              className={`text-sm font-medium ${
                destacarQuemIndicou ? "font-bold text-amber-800 dark:text-amber-300" : "text-neutral-700"
              }`}
              htmlFor="quem_indicou"
            >
              {destacarQuemIndicou ? "⚠️ Escreva quem indicou" : "Quem indicou?"}
            </label>
            {destacarQuemIndicou && (
              <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                O nome de quem indicou aparece no card do lead, na frente da origem.
              </p>
            )}
            <textarea
              id="quem_indicou"
              name="quem_indicou"
              rows={3}
              placeholder="Nome de quem indicou, características, se já é cliente..."
              className={`w-full rounded-md border px-3 py-2 text-sm text-neutral-900 outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-500 ${
                destacarQuemIndicou ? "border-amber-400 bg-white" : "border-neutral-300"
              }`}
            />
            <p className="text-xs text-neutral-400">
              Isso vai ficar registrado nas notas do lead.
            </p>
          </div>
        )}

        <div className="space-y-1">
          <label className="text-sm font-medium text-neutral-700" htmlFor="responsavel_id">
            Responsável
          </label>
          {souAdmin ? (
            <ResponsavelSelect usuarios={usuarios} funcaoFiltro="sdr" incluirAdmins />
          ) : (
            <p className="w-full rounded-md border border-neutral-300 bg-neutral-50 px-3 py-2 text-sm text-neutral-600">
              Você
            </p>
          )}
        </div>

        <p className="flex items-start gap-2 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
          <span aria-hidden className="mt-0.5">💡</span>
          O lead entra em &quot;Novos leads&quot; (ainda não abordado). Assim que
          fizer a primeira abordagem, mova ele pro Nível 1.
        </p>

        {estado.erro && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-600">
            {estado.erro}
          </p>
        )}

        <button
          type="submit"
          disabled={pendente}
          className="w-full rounded-md bg-[#2563eb] px-3 py-2.5 text-sm font-medium text-white shadow-sm transition hover:shadow-md hover:brightness-105 disabled:opacity-60"
        >
          {pendente ? "Salvando..." : "Salvar lead"}
        </button>
      </form>
    </div>
  );
}
