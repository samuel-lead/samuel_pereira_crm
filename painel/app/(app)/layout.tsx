import { AppShell } from "@/components/app-shell";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { capturaLeadsLiberada, paginasOcultasDaOrg } from "@/lib/paginas-ocultas";
import { ehGerenteDeEquipe } from "@/lib/equipes/gerente";
import { ProvedorLeadModal } from "@/components/provedor-lead-modal";
import { Sdr } from "@/lib/terminologia";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { usuario } = await usuarioAutenticado();

  let isAdmin = true;
  let isSuperAdmin = false;
  let paginasPermitidas: string[] = [];
  let nomeUsuario = "";
  let fotoUsuario: string | null = null;
  let cargo = "Membro";
  let funcao: string | null = null;
  let publicoOrg = "mentoria";
  // Páginas que a empresa não usa (ex.: Banker - Consorcio) — ficam fora do
  // menu. Lista em orgs.paginas_ocultas.
  let paginasOcultas: string[] = [];
  let capturaLeads = false;
  let ehGerente = false;
  let orgId = "";

  if (usuario) {
    const supabase = await createClient();
    [paginasOcultas, capturaLeads] = await Promise.all([
      paginasOcultasDaOrg(supabase, usuario.org_id),
      capturaLeadsLiberada(supabase, usuario.org_id),
    ]);

    isSuperAdmin = usuario.super_admin === true;
    isAdmin = usuario.papel === "admin" || isSuperAdmin;
    // Gerente de equipe (imobiliário) também enxerga "Configurações" (só as Origens).
    if (!isAdmin && (usuario.publico_org ?? "").startsWith("imobiliario")) {
      ehGerente = await ehGerenteDeEquipe(supabase, usuario.id);
    }
    paginasPermitidas = usuario.paginas_permitidas ?? [];
    nomeUsuario = usuario.nome ?? "";
    fotoUsuario = usuario.foto_url ?? null;
    funcao = usuario.funcao ?? null;
    publicoOrg = usuario.publico_org ?? "mentoria";
    orgId = usuario.org_id;
    cargo = isAdmin
      ? "Admin"
      : usuario?.funcao === "sdr"
        ? Sdr(publicoOrg)
        : usuario?.funcao === "closer"
          ? "Closer"
          : "Membro";
  }

  return (
    <ProvedorLeadModal>
      <AppShell
        isAdmin={isAdmin}
        paginasPermitidas={paginasPermitidas}
        nomeUsuario={nomeUsuario}
        fotoUsuario={fotoUsuario}
        cargo={cargo}
        funcao={funcao}
        publicoOrg={publicoOrg}
        paginasOcultas={paginasOcultas}
        capturaLeads={capturaLeads}
        ehGerente={ehGerente}
        orgId={orgId}
      >
        {children}
      </AppShell>
    </ProvedorLeadModal>
  );
}
