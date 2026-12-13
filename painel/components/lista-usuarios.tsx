"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AvatarUsuario } from "@/components/avatar-usuario";
import { ExcluirUsuarioButton } from "@/components/excluir-usuario-button";
import { FuncaoUsuarioSelect } from "@/components/funcao-usuario-select";
import { MinhaFuncaoSelect } from "@/components/minha-funcao-select";
import { TornarAdminButton } from "@/components/tornar-admin-button";
import { Numero } from "@/components/numero-resumo";
import { Segmentos } from "@/components/segmentos-filtro";
import { IconeBusca, IconeX } from "@/components/icons";
import { removerAcento } from "@/lib/texto";

export type UsuarioLista = {
  id: string;
  nome: string;
  email: string;
  criadoEm: string; // já formatado (dd/mm/aaaa)
  papel: string;
  rotulo: string; // "Administrador", "Corretor · Equipe X", "Membro"…
  funcao: string | null;
  funcaoTexto: string | null; // nome da função quando só é exibida (Admin com função fixa)
  paginasPermitidas: string[];
  fotoUrl: string | null;
  dono: boolean;
  temWhatsapp: boolean;
  ehVoce: boolean;
  // Qual controle de função aparece ao lado do nome (nenhum no imobiliário).
  modoFuncao: "nenhum" | "minha" | "seletor" | "texto" | "todas";
  podeAgir: boolean; // aparece o bloco de ações
  podeEditar: boolean;
};

type FiltroPapel = "todos" | "admin" | "membro";

export function ListaUsuarios({
  usuarios,
  publicoOrg,
  imobiliario,
}: {
  usuarios: UsuarioLista[];
  publicoOrg: string;
  imobiliario: boolean;
}) {
  const [busca, setBusca] = useState("");
  const [papel, setPapel] = useState<FiltroPapel>("todos");

  const totalAdmins = usuarios.filter((u) => u.papel === "admin").length;
  const totalMembros = usuarios.length - totalAdmins;
  const semWhatsapp = usuarios.filter((u) => !u.temWhatsapp).length;
  const rotuloMembros = imobiliario ? "Corretores" : "Membros";
  const mostrarFiltros = usuarios.length > 6;

  const visiveis = useMemo(() => {
    const termo = removerAcento(busca.trim().toLowerCase());
    return usuarios.filter((u) => {
      if (papel !== "todos" && u.papel !== papel) return false;
      if (!termo) return true;
      return removerAcento(`${u.nome} ${u.email}`.toLowerCase()).includes(termo);
    });
  }, [usuarios, busca, papel]);

  return (
    <div className="space-y-4">
      {/* Números do time, em cartão único. */}
      <div className="flex flex-wrap divide-x divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 border-t-[3px] border-t-blue-600 bg-white shadow-md">
        <Numero label="Pessoas" value={usuarios.length} />
        <Numero label="Administradores" value={totalAdmins} />
        <Numero label={rotuloMembros} value={totalMembros} />
        <Numero
          label="Sem WhatsApp"
          value={<span className={semWhatsapp > 0 ? "text-amber-600" : "text-green-600"}>{semWhatsapp}</span>}
          sub={semWhatsapp > 0 ? "não recebem lembretes" : "todos recebem lembretes"}
        />
      </div>

      {mostrarFiltros && (
        <div className="flex flex-wrap items-stretch divide-x divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-md">
          <label className="flex min-w-[240px] flex-1 items-center gap-2 px-4 py-2.5">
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
          </label>
          <Segmentos
            rotulo="Tipo"
            valor={papel}
            onChange={setPapel}
            opcoes={[
              { valor: "todos", rotulo: "Todos" },
              { valor: "admin", rotulo: "Administradores" },
              { valor: "membro", rotulo: rotuloMembros },
            ]}
          />
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
        {visiveis.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-neutral-400">Nenhuma pessoa encontrada</p>
        ) : (
          <div className="divide-y divide-neutral-100">
            {visiveis.map((u) => {
              const admin = u.papel === "admin";
              return (
                <div key={u.id} className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:gap-4">
                  <div className="flex min-w-0 flex-1 items-center gap-4">
                    <AvatarUsuario nome={u.nome} fotoUrl={u.fotoUrl} tamanho="h-12 w-12 text-base" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="truncate text-base font-semibold text-neutral-900">{u.nome}</span>
                        {u.ehVoce && (
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">você</span>
                        )}
                        {u.dono && (
                          <span
                            title="Dono da empresa — só o dono da plataforma pode mexer nele"
                            className="text-[11px] font-semibold uppercase tracking-wide text-violet-600"
                          >
                            Dono
                          </span>
                        )}
                        <span
                          className={`text-[11px] font-semibold uppercase tracking-wide ${admin ? "text-blue-600" : "text-neutral-400"}`}
                        >
                          {u.rotulo}
                        </span>
                        {u.modoFuncao === "minha" ? (
                          <MinhaFuncaoSelect funcaoAtual={u.funcao} publicoOrg={publicoOrg} />
                        ) : u.modoFuncao === "seletor" ? (
                          <FuncaoUsuarioSelect
                            usuarioId={u.id}
                            papelAtual={u.papel}
                            paginasAtuais={u.paginasPermitidas}
                            funcaoAtual={u.funcao}
                            publicoOrg={publicoOrg}
                          />
                        ) : u.modoFuncao === "texto" ? (
                          <span className="text-xs font-medium text-green-700">{u.funcaoTexto}</span>
                        ) : u.modoFuncao === "todas" ? (
                          <span
                            title="Admin acumula todas as funções — não precisa escolher uma"
                            className="text-xs font-medium text-green-700"
                          >
                            Todas as funções
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-sm text-neutral-500">{u.email}</p>
                      <p className="mt-0.5 text-xs text-neutral-400">Desde {u.criadoEm}</p>
                    </div>
                  </div>

                  <p
                    className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-medium lg:w-44 ${
                      u.temWhatsapp ? "text-neutral-600" : "text-amber-600"
                    }`}
                    title={u.temWhatsapp ? undefined : "Sem WhatsApp cadastrado — não recebe lembretes"}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${u.temWhatsapp ? "bg-green-500" : "bg-amber-400"}`} />
                    {u.temWhatsapp ? "WhatsApp cadastrado" : "Sem WhatsApp"}
                  </p>

                  <div className="flex shrink-0 flex-wrap items-start gap-2 lg:w-[410px] lg:justify-end">
                    {u.podeAgir && (
                      <>
                      {u.podeEditar && (
                        <Link
                          href={`/usuarios/${u.id}/editar`}
                          className="rounded-md border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50"
                        >
                          Editar
                        </Link>
                      )}
                      {!u.ehVoce && (
                        <>
                          <Link
                            href={`/usuarios/${u.id}/permissoes`}
                            className="rounded-md border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50"
                          >
                            Permissões
                          </Link>
                          {u.papel === "membro" && <TornarAdminButton usuarioId={u.id} nome={u.nome} />}
                          <ExcluirUsuarioButton
                            usuarioId={u.id}
                            nome={u.nome}
                            outrosUsuarios={usuarios.filter((o) => o.id !== u.id).map((o) => ({ id: o.id, nome: o.nome }))}
                          />
                        </>
                      )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
