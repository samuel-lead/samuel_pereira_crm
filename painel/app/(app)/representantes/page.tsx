import { redirect } from "next/navigation";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { PainelRepresentantes, type LinhaRepresentante, type LeadDoRepresentante } from "@/components/painel-representantes";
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
  const [{ data: repsData }, { data: leadsData }, { data: niveisData }] = await Promise.all([
    supabase
      .from("representantes")
      .select("id, nome, whatsapp, token, ativo")
      .eq("org_id", usuario.org_id)
      .is("arquivado_em", null)
      .order("created_at"),
    buscarTodas<{
      id: string;
      nome: string;
      telefone_e164: string | null;
      representante_id: string;
      status: string | null;
      valor_venda: number | null;
      vendido_em: string | null;
      proposta_valor: number | null;
      proposta_enviada_em: string | null;
      declarado_em: string;
      nivel_ordem: number | null;
      representante_veio_de: string | null;
    }>((de, ate) =>
      supabase
        .from("leads")
        .select("id, nome, telefone_e164, representante_id, status, valor_venda, vendido_em, proposta_valor, proposta_enviada_em, declarado_em, nivel_ordem, representante_veio_de")
        .eq("org_id", usuario.org_id)
        .not("representante_id", "is", null)
        .is("arquivado_em", null)
        .order("declarado_em", { ascending: false })
        .order("id")
        .range(de, ate)
    ),
    supabase.from("niveis").select("ordem, nome").eq("org_id", usuario.org_id),
  ]);

  const leads = leadsData ?? [];
  const nomeEtapa = new Map((niveisData ?? []).map((n) => [n.ordem as number, n.nome as string]));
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
      listaLeads: meus.map(
        (l): LeadDoRepresentante => ({
          id: l.id,
          nome: l.nome,
          telefone: l.telefone_e164,
          cadastro: l.declarado_em,
          etapa: l.status === "vendido" ? "Vendido" : (nomeEtapa.get(l.nivel_ordem ?? 0) ?? "Novos Leads"),
          vendido: l.status === "vendido",
          proposta: l.status !== "vendido" && !!l.proposta_enviada_em,
          valor: l.status === "vendido" ? Number(l.valor_venda ?? 0) : l.proposta_enviada_em ? Number(l.proposta_valor ?? 0) : null,
          dataValor: l.status === "vendido" ? l.vendido_em : l.proposta_enviada_em,
          veioDe: l.representante_veio_de,
        })
      ),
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
