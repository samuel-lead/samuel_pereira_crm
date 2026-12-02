import Link from "next/link";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { ExcluirUsuarioButton } from "@/components/excluir-usuario-button";
import { AvatarUsuario } from "@/components/avatar-usuario";
import { MinhaFuncaoSelect } from "@/components/minha-funcao-select";
import { FuncaoUsuarioSelect } from "@/components/funcao-usuario-select";
import { TornarAdminButton } from "@/components/tornar-admin-button";
import { Sdr, ehImobiliario } from "@/lib/terminologia";

type UsuarioLinha = {
  id: string;
  nome: string;
  email: string;
  criado_em: string;
  papel: string;
  funcao: string | null;
  paginas_permitidas: string[];
  foto_url: string | null;
  dono: boolean;
  wpp_comercial_e164: string | null;
};

function funcaoLabel(funcao: string, publicoOrg: string) {
  // Empresa sem Closer (ex.: Banker): quem sobrou com função "closer" é
  // tratado como o único papel que existe lá, o Vendedor.
  if (funcao === "closer" && publicoOrg.split(":").includes("solo")) return Sdr(publicoOrg);
  return funcao === "sdr" ? Sdr(publicoOrg) : funcao === "closer" ? "Closer" : funcao;
}

function formatarData(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export default async function UsuariosPage() {
  const supabase = await createClient();
  // usuarioAutenticado vem do cabeçalho (rápido); a lista e as equipes saem juntas, numa ida só ao banco.
  const { user, usuario: usuarioAtual } = await usuarioAutenticado();
  const imobiliarioCedo = ehImobiliario(usuarioAtual?.publico_org ?? "mentoria");
  const [{ data }, equipesOrgResp, equipesDosUsuariosResp] = await Promise.all([
    supabase.rpc("listar_usuarios_da_org"),
    imobiliarioCedo && usuarioAtual
      ? supabase.from("equipes").select("id, nome, gerente_id").eq("org_id", usuarioAtual.org_id).is("arquivado_em", null)
      : Promise.resolve({ data: null }),
    imobiliarioCedo && usuarioAtual
      ? supabase.from("usuarios").select("id, equipe_id").eq("org_id", usuarioAtual.org_id)
      : Promise.resolve({ data: null }),
  ]);
  const usuarios = (data ?? []) as UsuarioLinha[];
  const souSuperAdmin = usuarioAtual?.super_admin === true;
  const souAdmin = usuarioAtual?.papel === "admin";
  const publicoOrg = usuarioAtual?.publico_org ?? "mentoria";

  // Imobiliário: mostra a função certa (Administrador / Gerente de equipe / Corretor) e a equipe de cada um.
  const rotuloImobiliario = new Map<string, string>();
  if (ehImobiliario(publicoOrg) && usuarioAtual) {
    const equipesOrg = equipesOrgResp.data;
    const equipesDosUsuarios = equipesDosUsuariosResp.data;
    const nomeEquipe = new Map((equipesOrg ?? []).map((e) => [e.id, e.nome]));
    const equipePorUsuario = new Map((equipesDosUsuarios ?? []).map((u) => [u.id, u.equipe_id as string | null]));
    const equipeGerenciada = new Map((equipesOrg ?? []).filter((e) => e.gerente_id).map((e) => [e.gerente_id as string, e.nome]));
    for (const u of usuarios) {
      if (u.papel === "admin") rotuloImobiliario.set(u.id, "Administrador");
      else if (equipeGerenciada.has(u.id)) rotuloImobiliario.set(u.id, `Gerente · ${equipeGerenciada.get(u.id)}`);
      else {
        const eq = equipePorUsuario.get(u.id);
        rotuloImobiliario.set(u.id, eq && nomeEquipe.get(eq) ? `Corretor · ${nomeEquipe.get(eq)}` : "Corretor");
      }
    }
  }

  return (
    <>
      <PageHeader
        titulo="Usuários"
        acao={
          <Link
            href="/usuarios/novo"
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
          >
            + Novo usuário
          </Link>
        }
      />

      <main className="max-w-2xl px-6 py-6">
        <p className="mb-4 text-sm text-neutral-500">
          Todo mundo com acesso ao CRM. Quando alguém sair da empresa,
          exclua o acesso aqui — ele não consegue mais entrar.
        </p>

        <div className="space-y-3">
          {usuarios.map((usuario) => (
            <div
              key={usuario.id}
              className="flex items-center justify-between gap-4 rounded-lg border border-neutral-200 bg-white p-4 shadow-sm"
            >
              <div className="flex min-w-0 items-center gap-3">
                <AvatarUsuario nome={usuario.nome} fotoUrl={usuario.foto_url} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-medium text-neutral-900">
                      {usuario.nome}
                    </span>
                    {usuario.id === user?.id && (
                      <span className="shrink-0 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                        você
                      </span>
                    )}
                    {usuario.dono && (
                      <span
                        title="Dono da empresa — só o dono da plataforma pode mexer nele"
                        className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-700"
                      >
                        Dono
                      </span>
                    )}
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        usuario.papel === "admin"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-sky-100 text-sky-700"
                      }`}
                    >
                      {ehImobiliario(publicoOrg)
                        ? (rotuloImobiliario.get(usuario.id) ?? (usuario.papel === "admin" ? "Administrador" : "Corretor"))
                        : usuario.papel === "admin"
                          ? "Administrador"
                          : "Membro"}
                    </span>
                    {ehImobiliario(publicoOrg) ? null : usuario.id === user?.id &&
                      usuario.papel === "admin" ? (
                      <MinhaFuncaoSelect funcaoAtual={usuario.funcao} publicoOrg={publicoOrg} />
                    ) : usuario.papel === "membro" ? (
                      <FuncaoUsuarioSelect
                        usuarioId={usuario.id}
                        papelAtual={usuario.papel}
                        paginasAtuais={usuario.paginas_permitidas}
                        funcaoAtual={usuario.funcao}
                        publicoOrg={publicoOrg}
                      />
                    ) : usuario.funcao ? (
                      <span className="shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-700">
                        {funcaoLabel(usuario.funcao, publicoOrg)}
                      </span>
                    ) : (
                      <span
                        title="Admin acumula todas as funções — não precisa escolher uma"
                        className="shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-700"
                      >
                        Todas as funções
                      </span>
                    )}
                  </div>
                  <p className="truncate text-sm text-neutral-500">{usuario.email}</p>
                  <p className="text-xs text-neutral-400">
                    Desde {formatarData(usuario.criado_em)}
                  </p>
                  {!usuario.wpp_comercial_e164 && (
                    <p className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-600">
                      ⚠️ Sem WhatsApp cadastrado — não recebe lembretes
                    </p>
                  )}
                </div>
              </div>

              {(souAdmin || usuario.id !== user?.id) && (!usuario.dono || souSuperAdmin) && (
                <div className="flex shrink-0 flex-col items-end gap-2">
                  {souAdmin && (
                    <Link
                      href={`/usuarios/${usuario.id}/editar`}
                      className="rounded-md border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50"
                    >
                      Editar
                    </Link>
                  )}
                  {usuario.id !== user?.id && (
                    <>
                      <Link
                        href={`/usuarios/${usuario.id}/permissoes`}
                        className="rounded-md border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50"
                      >
                        Permissões
                      </Link>
                      {usuario.papel === "membro" && (
                        <TornarAdminButton usuarioId={usuario.id} nome={usuario.nome} />
                      )}
                      <ExcluirUsuarioButton
                        usuarioId={usuario.id}
                        nome={usuario.nome}
                        outrosUsuarios={usuarios
                          .filter((u) => u.id !== usuario.id)
                          .map((u) => ({ id: u.id, nome: u.nome }))}
                      />
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
