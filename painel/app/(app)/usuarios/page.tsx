import Link from "next/link";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { ListaUsuarios, type UsuarioLista } from "@/components/lista-usuarios";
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

  const linhas: UsuarioLista[] = usuarios.map((u) => {
    const ehVoce = u.id === user?.id;
    const imob = ehImobiliario(publicoOrg);
    const rotulo = imob
      ? (rotuloImobiliario.get(u.id) ?? (u.papel === "admin" ? "Administrador" : "Corretor"))
      : u.papel === "admin"
        ? "Administrador"
        : "Membro";
    const modoFuncao: UsuarioLista["modoFuncao"] = imob
      ? "nenhum"
      : ehVoce && u.papel === "admin"
        ? "minha"
        : u.papel === "membro"
          ? "seletor"
          : u.funcao
            ? "texto"
            : "todas";
    return {
      id: u.id,
      nome: u.nome,
      email: u.email,
      criadoEm: formatarData(u.criado_em),
      papel: u.papel,
      rotulo,
      funcao: u.funcao,
      funcaoTexto: u.funcao ? funcaoLabel(u.funcao, publicoOrg) : null,
      paginasPermitidas: u.paginas_permitidas,
      fotoUrl: u.foto_url,
      dono: u.dono,
      temWhatsapp: !!u.wpp_comercial_e164,
      ehVoce,
      modoFuncao,
      podeAgir: (souAdmin || !ehVoce) && (!u.dono || souSuperAdmin),
      podeEditar: souAdmin,
    };
  });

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

      <main className="max-w-6xl px-6 py-6">
        <p className="mb-4 max-w-2xl text-sm text-neutral-500">
          Todo mundo com acesso ao CRM. Quando alguém sair da empresa,
          exclua o acesso aqui — ele não consegue mais entrar.
        </p>

        <ListaUsuarios
          usuarios={linhas}
          publicoOrg={publicoOrg}
          imobiliario={ehImobiliario(publicoOrg)}
        />
      </main>
    </>
  );
}
