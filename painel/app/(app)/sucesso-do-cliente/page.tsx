import { redirect } from "next/navigation";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { buscarTodas } from "@/lib/supabase/paginar";
import { ORG_ID_SAMUEL } from "@/lib/scripts-sdr";
import { diasRestantes, etapaValida, hojeSP, type EtapaSucesso } from "@/lib/sucesso-cliente/etapas";
import { sugerirSaude } from "@/lib/sucesso-cliente/saude";
import { diasEntre } from "@/lib/sucesso-cliente/jornada";
import { QuadroSucessoCliente, type ClienteSucesso } from "@/components/quadro-sucesso-cliente";

// Sucesso do Cliente (Samuel, 15/12/26): quadro com as etapas Onboarding, Acompanhamento,
// Renovação e Fidelização, com os clientes (leads vendidos). Só o CRM do Samuel, só admin.
export default async function SucessoDoClientePage() {
  const { usuario } = await usuarioAutenticado();
  if (!usuario || usuario.org_id !== ORG_ID_SAMUEL) redirect("/leads");
  const souAdmin = usuario.papel === "admin" || usuario.super_admin === true;
  if (!souAdmin) redirect("/leads");

  const supabase = await createClient();
  const [{ data: leadsData }, { data: usuariosData }, { data: extrasData }, { data: itensData }, { data: jornadasData }, { data: notasData }, { data: interacoesData }] = await Promise.all([
    buscarTodas((de, ate) =>
      supabase
        .from("leads")
        .select(
          "id, nome, foto_url, telefone_e164, email, produto, valor_venda, vendido_em, responsavel_id, sucesso_etapa, sucesso_prazo_final, sucesso_encontros_feitos, sucesso_encontros_total, sucesso_status, sucesso_engajamento, sucesso_link_pasta, sucesso_depoimento, sucesso_indicacao, sucesso_renovacao, sucesso_observacao, sucesso_tambem_em, sucesso_atualizado_em, sucesso_etapa_em, sucesso_proximo_passo, sucesso_proximo_contato, sucesso_motivo_perda, sucesso_renovacoes, sucesso_churn_em"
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
    // Encontros e marcos da jornada de cada cliente (pra contar feitos, atrasados e o próximo).
    buscarTodas((de, ate) =>
      supabase
        .from("sucesso_jornada_itens")
        .select("id, lead_id, tipo, titulo, status, data_prevista, hora, confirmado")
        .is("excluido_em", null)
        .order("id")
        .range(de, ate)
    ),
    buscarTodas((de, ate) => supabase.from("sucesso_jornadas").select("lead_id, inicio, fim").order("lead_id").range(de, ate)),
    // Notas de satisfação que o cliente deu na página da jornada.
    buscarTodas((de, ate) =>
      supabase.from("sucesso_nps").select("id, lead_id, nota, criado_em").order("id").range(de, ate)
    ),
    // Último contato registrado no lead (ligação, mensagem, anotação...).
    buscarTodas((de, ate) =>
      supabase
        .from("interacoes")
        .select("id, lead_id, ocorreu_em")
        .is("excluido_em", null)
        .order("id")
        .range(de, ate)
    ),
  ]);

  const extrasPorLead = new Map<string, number>();
  for (const e of extrasData ?? []) extrasPorLead.set(e.lead_id, (extrasPorLead.get(e.lead_id) ?? 0) + 1);

  const hoje = hojeSP();
  const jornadaPorLead = new Map((jornadasData ?? []).map((j) => [j.lead_id as string, { inicio: j.inicio as string, fim: j.fim as string }]));
  const itensPorLead = new Map<string, { tipo: string; titulo: string; status: string; data: string | null; confirmado: boolean }[]>();
  for (const i of itensData ?? []) {
    const lista = itensPorLead.get(i.lead_id as string) ?? [];
    lista.push({ tipo: i.tipo as string, titulo: i.titulo as string, status: i.status as string, data: (i.data_prevista as string | null) ?? null, confirmado: (i.confirmado as boolean) === true });
    itensPorLead.set(i.lead_id as string, lista);
  }
  const notaPorLead = new Map<string, { nota: number; em: string }>();
  for (const n of notasData ?? []) {
    const atual = notaPorLead.get(n.lead_id as string);
    if (!atual || (n.criado_em as string) > atual.em) notaPorLead.set(n.lead_id as string, { nota: n.nota as number, em: n.criado_em as string });
  }
  const ultimaInteracao = new Map<string, string>();
  for (const i of interacoesData ?? []) {
    const atual = ultimaInteracao.get(i.lead_id as string);
    if (!atual || (i.ocorreu_em as string) > atual) ultimaInteracao.set(i.lead_id as string, i.ocorreu_em as string);
  }

  const nomePorUsuario = new Map((usuariosData ?? []).map((u) => [u.id, u.nome as string]));
  const clientes: ClienteSucesso[] = (leadsData ?? []).map((l) => {
    const jornada = jornadaPorLead.get(l.id);
    const itens = (itensPorLead.get(l.id) ?? []).filter((i) => !jornada || !i.data || i.data >= jornada.inicio);
    const encontros = itens.filter((i) => i.tipo === "encontro");
    const encontrosFeitos = encontros.filter((i) => i.status === "feito").length;
    const prazoJornada = l.sucesso_prazo_final ?? jornada?.fim ?? null;
    const jornadaAtiva = !prazoJornada || prazoJornada >= hoje;
    const atrasados = jornadaAtiva ? encontros.filter((i) => i.status === "pendente" && i.confirmado && i.data && i.data < hoje).length : 0;
    const proximo = encontros
      .filter((i) => i.status === "pendente" && i.confirmado && i.data && i.data >= hoje)
      .sort((a, b) => (a.data! < b.data! ? -1 : 1))[0];
    const datas = [l.sucesso_atualizado_em, l.sucesso_etapa_em, ultimaInteracao.get(l.id), l.vendido_em]
      .filter(Boolean)
      .map((d) => new Date(d as string).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));
    const ultimoContato = datas.length ? datas.sort().at(-1)! : null;
    const diasSemContato = ultimoContato ? diasEntre(ultimoContato, hoje) : null;
    const nota = notaPorLead.get(l.id)?.nota ?? null;
    const saude = sugerirSaude({
      diasSemContato,
      encontrosAtrasados: atrasados,
      engajamento: l.sucesso_engajamento,
      proximoContatoAtrasadoDias:
        l.sucesso_proximo_contato && l.sucesso_proximo_contato < hoje ? diasEntre(l.sucesso_proximo_contato, hoje) : null,
      ultimaNota: nota,
      diasParaPrazo: diasRestantes(l.sucesso_prazo_final),
      renovacao: l.sucesso_renovacao,
      diasDeCasa: l.vendido_em ? diasEntre(new Date(l.vendido_em).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }), hoje) : null,
    });
    return {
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
    tem_jornada: !!jornada,
    encontros_feitos: jornada ? encontrosFeitos : (l.sucesso_encontros_feitos ?? 0),
    encontros_total: jornada ? encontros.length : l.sucesso_encontros_total,
    encontros_atrasados: atrasados,
    proximo_encontro: proximo ? { data: proximo.data!, titulo: proximo.titulo } : null,
    dias_sem_contato: diasSemContato,
    nota,
    saude,
    proximo_passo: l.sucesso_proximo_passo,
    proximo_contato: l.sucesso_proximo_contato,
    motivo_perda: l.sucesso_motivo_perda,
    churn_em: (l.sucesso_churn_em as string | null) ?? null,
    renovacoes: l.sucesso_renovacoes ?? 0,
    status: l.sucesso_status,
    engajamento: l.sucesso_engajamento,
    link_pasta: l.sucesso_link_pasta,
    depoimento: l.sucesso_depoimento ?? false,
    indicacao: l.sucesso_indicacao ?? false,
    renovacao: l.sucesso_renovacao,
    observacao: l.sucesso_observacao,
    };
  });

  return (
    <>
      <PageHeader titulo="Sucesso do Cliente" />
      <main className="flex flex-col px-4 py-4 md:h-[calc(100vh-var(--page-header-altura,64px))] md:overflow-hidden md:px-6 md:py-6">
        <QuadroSucessoCliente clientes={clientes} />
      </main>
    </>
  );
}
