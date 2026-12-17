import { redirect } from "next/navigation";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { ehGondolas } from "@/lib/terminologia";
import { PainelRepresentantes, type LinhaRepresentante } from "@/components/painel-representantes";

// Representantes (Samuel, 17/12/26): cadastra quem manda lead e venda pelo link no celular.
// Só admin, só Inove Gôndolas.
export default async function RepresentantesPage() {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || !(usuario.papel === "admin" || usuario.super_admin) || !ehGondolas(usuario.publico_org)) redirect("/dashboard");

  const supabase = await createClient();
  const { data: reps } = await supabase
    .from("representantes")
    .select("id, nome, whatsapp, token, ativo")
    .eq("org_id", usuario.org_id)
    .is("arquivado_em", null)
    .order("created_at");

  const ids = (reps ?? []).map((r) => r.id);
  const { data: leads } = ids.length
    ? await supabase.from("leads").select("representante_id, status, valor_venda").in("representante_id", ids).is("arquivado_em", null)
    : { data: [] as { representante_id: string; status: string; valor_venda: number | null }[] };

  const linhas: LinhaRepresentante[] = (reps ?? []).map((r) => {
    const meus = (leads ?? []).filter((l) => l.representante_id === r.id);
    const vendidos = meus.filter((l) => l.status === "vendido");
    return {
      id: r.id,
      nome: r.nome,
      whatsapp: r.whatsapp,
      token: r.token,
      ativo: r.ativo,
      leads: meus.length,
      vendas: vendidos.length,
      valor: vendidos.reduce((s, l) => s + Number(l.valor_venda ?? 0), 0),
    };
  });

  return (
    <>
      <PageHeader titulo="Representantes" />
      <main className="space-y-6 bg-[#f4f5f7] px-4 py-6 sm:px-6">
        <PainelRepresentantes representantes={linhas} />
      </main>
    </>
  );
}
