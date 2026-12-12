"use client";

import { useState } from "react";
import { IconeWhatsapp } from "@/components/icons";

// Quem costuma ser o dono do 2º número — um toque preenche o nome.
const SUGESTOES = ["Esposa", "Esposo", "Marido", "Mulher", "Filho(a)", "Sócio(a)"];

// "WhatsApp 2" do lead imobiliário (Samuel, 12/12/26): o corretor conversa com o casal, então o lead
// pode ter um segundo número, com o nome de quem é. Fechado, mostra só um convite discreto;
// aberto, vira um cartão. Mesmo fechado, manda campos vazios no formulário — assim, quem
// remove o 2º número ao editar apaga mesmo (o servidor só mexe nele se o campo vier).
export function SegundoWhatsappCampos({
  telefoneInicial,
  nomeInicial,
  classeCampo,
  classeRotulo,
}: {
  telefoneInicial?: string | null;
  nomeInicial?: string | null;
  classeCampo: string;
  classeRotulo: string;
}) {
  const [aberto, setAberto] = useState(!!telefoneInicial);
  const [telefone, setTelefone] = useState(telefoneInicial ?? "");
  const [nome, setNome] = useState(nomeInicial ?? "");

  if (!aberto) {
    return (
      <>
        <input type="hidden" name="telefone2" value="" />
        <input type="hidden" name="telefone2_nome" value="" />
        <button
          type="button"
          onClick={() => setAberto(true)}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-neutral-300 px-3 py-2.5 text-sm font-medium text-neutral-500 transition hover:border-green-500 hover:bg-green-50 hover:text-green-700"
        >
          <span aria-hidden className="text-base leading-none">＋</span>
          Adicionar segundo WhatsApp
          <span className="font-normal text-neutral-400">(esposa, marido, sócio...)</span>
        </button>
      </>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-green-200 bg-green-50/60 p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-semibold text-green-800">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-green-500 text-white">
            <IconeWhatsapp className="h-3.5 w-3.5" />
          </span>
          WhatsApp 2
        </p>
        <button
          type="button"
          onClick={() => {
            setAberto(false);
            setTelefone("");
            setNome("");
          }}
          className="text-xs font-medium text-neutral-400 transition hover:text-red-600"
        >
          Remover
        </button>
      </div>

      <div className="space-y-1">
        <label className={classeRotulo} htmlFor="telefone2">
          Número
        </label>
        <input
          id="telefone2"
          name="telefone2"
          value={telefone}
          onChange={(e) => setTelefone(e.target.value)}
          placeholder="+55 62 99999-9999"
          inputMode="tel"
          className={classeCampo}
        />
      </div>

      <div className="space-y-1.5">
        <label className={classeRotulo} htmlFor="telefone2_nome">
          De quem é este WhatsApp? <span className="font-normal text-neutral-400">(opcional)</span>
        </label>
        <input
          id="telefone2_nome"
          name="telefone2_nome"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={60}
          placeholder="Ex.: Maria, esposa"
          className={classeCampo}
        />
        <div className="flex flex-wrap gap-1.5">
          {SUGESTOES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setNome(s)}
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                nome === s
                  ? "border-green-600 bg-green-600 text-white"
                  : "border-green-200 bg-white text-green-700 hover:border-green-400"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
