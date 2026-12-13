"use client";

import { useMemo, useState } from "react";
import { RemoverPessoaOrgButton } from "@/components/remover-pessoa-org-button";
import { IconeBusca, IconeX } from "@/components/icons";
import { diasDesde } from "@/lib/datas";
import { removerAcento } from "@/lib/texto";

export type PessoaEmpresa = {
  id: string;
  nome: string;
  email: string;
  papel: string;
  rotulo: string; // "Administrador", "Corretor", "SDR"...
  criado_em: string;
  ultimo_acesso_em: string | null;
  total_leads: number;
};

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[1][0]).toUpperCase();
}

function textoAcesso(iso: string | null) {
  if (!iso) return { texto: "Nunca acessou", cor: "bg-neutral-300", alerta: false };
  const dias = diasDesde(iso);
  if (dias === 0) return { texto: "Acessou hoje", cor: "bg-green-500", alerta: false };
  if (dias === 1) return { texto: "Acessou ontem", cor: "bg-green-500", alerta: false };
  return {
    texto: `Acessou há ${dias} dias`,
    cor: dias < 7 ? "bg-amber-400" : "bg-red-500",
    alerta: dias >= 7,
  };
}

// "Pessoas dessa empresa": lista com busca (aparece quando há muita gente), último acesso e leads de cada uma.
export function ListaPessoasEmpresa({ orgId, pessoas }: { orgId: string; pessoas: PessoaEmpresa[] }) {
  const [busca, setBusca] = useState("");

  const visiveis = useMemo(() => {
    const termo = removerAcento(busca.trim().toLowerCase());
    if (!termo) return pessoas;
    return pessoas.filter((p) => removerAcento(`${p.nome} ${p.email}`.toLowerCase()).includes(termo));
  }, [pessoas, busca]);

  return (
    <div>
      {pessoas.length > 6 && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2">
          <IconeBusca className="h-4 w-4 shrink-0 text-neutral-400" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar pessoa por nome ou e-mail"
            className="w-full border-0 bg-transparent p-0 text-sm text-neutral-900 outline-none placeholder:text-neutral-400 focus:ring-0"
          />
          {busca && (
            <button type="button" onClick={() => setBusca("")} title="Limpar busca" className="text-neutral-400 hover:text-neutral-700">
              <IconeX className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {visiveis.length === 0 ? (
        <p className="rounded-lg border border-dashed border-neutral-300 px-4 py-8 text-center text-sm text-neutral-400">
          {pessoas.length === 0 ? "Nenhum usuário cadastrado ainda nessa empresa" : "Nenhuma pessoa encontrada"}
        </p>
      ) : (
        <div className="divide-y divide-neutral-100">
          {visiveis.map((p) => {
            const acesso = textoAcesso(p.ultimo_acesso_em);
            const admin = p.papel === "admin";
            return (
              <div key={p.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                      admin ? "bg-blue-100 text-blue-700" : "bg-neutral-100 text-neutral-600"
                    }`}
                  >
                    {iniciais(p.nome)}
                  </span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-neutral-900">
                      <span className="truncate">{p.nome}</span>
                      <span className={`text-[11px] font-semibold uppercase tracking-wide ${admin ? "text-blue-600" : "text-neutral-400"}`}>
                        {p.rotulo}
                      </span>
                    </p>
                    <p className="truncate text-xs text-neutral-500">{p.email}</p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-4 sm:justify-end">
                  <div className="w-16 text-center">
                    <p className="text-[10px] text-neutral-500">Leads</p>
                    <p className="text-sm font-bold text-neutral-900">{Number(p.total_leads).toLocaleString("pt-BR")}</p>
                  </div>
                  <p className="flex w-36 items-center gap-1.5 whitespace-nowrap text-xs font-medium text-neutral-600">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${acesso.cor}`} />
                    <span className={acesso.alerta ? "text-red-600" : ""}>{acesso.texto}</span>
                  </p>
                  <RemoverPessoaOrgButton
                    orgId={orgId}
                    pessoa={{ id: p.id, nome: p.nome }}
                    outras={pessoas.filter((o) => o.id !== p.id).map((o) => ({ id: o.id, nome: o.nome }))}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
