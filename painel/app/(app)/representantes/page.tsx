import { redirect } from "next/navigation";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { PainelRepresentantes, type LinhaRepresentante } from "@/components/painel-representantes";
import { buscarTodas } from "@/lib/supabase/paginar";
import { ehGondolas } from "@/lib/terminologia";

// Representantes (Samuel, 17/12/26): cadastro fixo no topo + lista com link de cada um.
// O dashboard com gráficos/ranking foi tirado a pedido dele (components/dashboard-representantes.tsx
// e lib/representantes/painel.ts ficam guardados, sem uso, caso ele queira de volta).
// Só admin, só Inove Gôndolas.
export default async function RepresentantesPage() {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || !(usuario.papel === "admin" || usuario.super_admin) || !ehGondolas(usuario.publico_org)) redirect("/dashboard");

  const supabase = await createClient();
  const [{ data: repsData }, { data: leadsData }] = await Promise.all([
    supabase
      .from("representantes")
      .select("id, nome, whatsapp, token, ativo")
      .eq("org_id", usuario.org_id)
      .is("arquivado_em", null)
      .order("created_at"),
    buscarTodas<{ id: string; representante_id: string; status: string | null; valor_venda: number | null; proposta_enviada_em: string | null }>((de, ate) =>
      supabase
        .from("leads")
        .select("id, representante_id, status, valor_venda, proposta_enviada_em")
        .eq("org_id", usuario.org_id)
        .not("representante_id", "is", null)
        .is("arquivado_em", null)
        .order("id")
        .range(de, ate)
    ),
  ]);

  const leads = leadsData ?? [];
  const linhas: LinhaRepresentante[] = (repsData ?? []).map((r) => {
    const meus = leads.filter((l) => l.representante_id === r.id);
    const vendidos = meus.filter((l) => l.status === "vendido");
    return {
      id: r.id,
      nome: r.nome,
      whatsapp: r.whatsapp,
      token: r.token,
      ativo: r.ativo,
      leads: meus.length,
      propostas: meus.filter((l) => l.proposta_enviada_em).length,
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
