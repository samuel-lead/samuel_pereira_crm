import { redirect } from "next/navigation";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { buscarTodas } from "@/lib/supabase/paginar";
import { ORG_ID_SAMUEL } from "@/lib/scripts-sdr";
import { etapaValida, type EtapaSucesso } from "@/lib/sucesso-cliente/etapas";
import { QuadroSucessoCliente, type ClienteSucesso } from "@/components/quadro-sucesso-cliente";

// Sucesso do Cliente (Samuel, 15/12/26): quadro com as etapas Onboarding, Acompanhamento,
// Renovação e Fidelização, com os clientes (leads vendidos). Só o CRM do Samuel, só admin.
export default async function SucessoDoClientePage() {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.org_id !== ORG_ID_SAMUEL) redirect("/leads");
  const souAdmin = usuario.papel === "admin" || usuario.super_admin === true;
  if (!souAdmin) redirect("/leads");

  const supabase = await createClient();
  const [{ data: leadsData }, { data: usuariosData }, { data: extrasData }] = await Promise.all([
    buscarTodas((de, ate) =>
      supabase
        .from("leads")
        .select(
          "id, nome, foto_url, telefone_e164, email, produto, valor_venda, vendido_em, responsavel_id, sucesso_etapa, sucesso_prazo_final, sucesso_encontros_feitos, sucesso_encontros_total, sucesso_status, sucesso_engajamento, sucesso_link_pasta, sucesso_depoimento, sucesso_indicacao, sucesso_renovacao, sucesso_observacao, sucesso_tambem_em"
        )
        .eq("status", "vendido")
        .is("arquivado_em", null)
        .order("vendido_em", { ascending: false })
        .order("id")
        .range(de, ate)
    ),
    supabase.from("usuarios").select("id, nome").order("nome"),
    // Vendas extras (cliente antigo que comprou de novo): somam com a 1ª venda.
    buscarTodas((de, ate) =>
      supabase
        .from("lead_vendas_extras")
        .select("id, lead_id")
        .is("excluido_em", null)
        .order("id")
        .range(de, ate)
    ),
  ]);

  const extrasPorLead = new Map<string, number>();
  for (const e of extrasData ?? []) extrasPorLead.set(e.lead_id, (extrasPorLead.get(e.lead_id) ?? 0) + 1);

  const nomePorUsuario = new Map((usuariosData ?? []).map((u) => [u.id, u.nome as string]));
  const clientes: ClienteSucesso[] = (leadsData ?? []).map((l) => ({
    id: l.id,
    nome: l.nome,
    foto_url: l.foto_url,
    telefone_e164: l.telefone_e164,
    email: l.email,
    compras: 1 + (extrasPorLead.get(l.id) ?? 0),
    produto: l.produto,
    valor_venda: l.valor_venda,
    vendido_em: l.vendido_em,
    responsavel: l.responsavel_id ? (nomePorUsuario.get(l.responsavel_id) ?? null) : null,
    etapa: etapaValida(l.sucesso_etapa ?? "") ? (l.sucesso_etapa as EtapaSucesso) : "onboarding",
    tambem_em: ((l.sucesso_tambem_em as string[] | null) ?? []).filter(etapaValida) as EtapaSucesso[],
    prazo_final: l.sucesso_prazo_final,
    encontros_feitos: l.sucesso_encontros_feitos ?? 0,
    encontros_total: l.sucesso_encontros_total,
    status: l.sucesso_status,
    engajamento: l.sucesso_engajamento,
    link_pasta: l.sucesso_link_pasta,
    depoimento: l.sucesso_depoimento ?? false,
    indicacao: l.sucesso_indicacao ?? false,
    renovacao: l.sucesso_renovacao,
    observacao: l.sucesso_observacao,
  }));

  return (
    <>
      <PageHeader titulo="Sucesso do Cliente" />
      <main className="flex flex-col px-4 py-4 md:h-[calc(100vh-var(--page-header-altura,64px))] md:overflow-hidden md:px-6 md:py-6">
        <QuadroSucessoCliente clientes={clientes} />
      </main>
    </>
  );
}
