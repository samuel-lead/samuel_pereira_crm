import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DetalheEmpresaView, type Org, type UsuarioOrg } from "@/components/detalhe-empresa-view";

export default async function DetalheEmpresaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: orgData }, { data: usuariosData }] = await Promise.all([
    supabase.rpc("detalhe_org_super_admin", { p_org_id: id }),
    supabase.rpc("listar_usuarios_org_super_admin", { p_org_id: id }),
  ]);

  const org = ((orgData as Org[] | null) ?? [])[0];
  if (!org) notFound();

  return <DetalheEmpresaView org={org} usuarios={(usuariosData ?? []) as UsuarioOrg[]} />;
}
