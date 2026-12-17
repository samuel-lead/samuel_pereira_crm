import type { SupabaseClient } from "@supabase/supabase-js";

// Visão geral da Inove Gôndolas (Samuel, 17/12/26): quanto cada representante mandou de lead e
// vendeu no período escolhido. Os representantes não são usuários do sistema (entram por link),
// então não aparecem nos rankings da equipe — por isso este bloco à parte.
function dinheiro(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export async function BlocoRepresentantes({
  supabase,
  orgId,
  inicio,
  fim,
  periodo,
}: {
  supabase: SupabaseClient;
  orgId: string;
  inicio: Date;
  fim: Date;
  periodo: string;
}) {
  const { data: reps } = await supabase
    .from("representantes")
    .select("id, nome, ativo")
    .eq("org_id", orgId)
    .is("arquivado_em", null)
    .order("created_at");
  if (!reps || reps.length === 0) return null;

  const { data: leads } = await supabase
    .from("leads")
    .select("representante_id, created_at, status, vendido_em, valor_venda")
    .eq("org_id", orgId)
    .not("representante_id", "is", null)
    .is("arquivado_em", null)
    .limit(20000);

  const ini = inicio.getTime();
  const f = fim.getTime();
  const linhas = reps
    .map((r) => {
      const meus = (leads ?? []).filter((l) => l.representante_id === r.id);
      const novos = meus.filter((l) => {
        const t = new Date(l.created_at).getTime();
        return t >= ini && t < f;
      });
      const vendidos = meus.filter((l) => {
        if (l.status !== "vendido" || !l.vendido_em) return false;
        const t = new Date(l.vendido_em).getTime();
        return t >= ini && t < f;
      });
      return {
        id: r.id as string,
        nome: r.nome as string,
        ativo: r.ativo as boolean,
        leads: novos.length,
        vendas: vendidos.length,
        valor: vendidos.reduce((s, l) => s + Number(l.valor_venda ?? 0), 0),
      };
    })
    .sort((a, b) => b.valor - a.valor || b.vendas - a.vendas || b.leads - a.leads);

  const total = linhas.reduce(
    (t, l) => ({ leads: t.leads + l.leads, vendas: t.vendas + l.vendas, valor: t.valor + l.valor }),
    { leads: 0, vendas: 0, valor: 0 }
  );

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-neutral-900">Representantes</h2>
          <p className="text-xs text-neutral-500">{periodo}</p>
        </div>
        <p className="text-sm text-neutral-600">
          {total.leads} lead{total.leads === 1 ? "" : "s"} · {total.vendas} venda{total.vendas === 1 ? "" : "s"} · {dinheiro(total.valor)}
        </p>
      </div>
      <ul className="divide-y divide-neutral-100">
        {linhas.map((l, i) => (
          <li key={l.id} className="flex items-center gap-3 py-3">
            <span className="w-6 shrink-0 text-center text-lg font-extrabold text-neutral-300">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold text-neutral-900">
                {l.nome}
                {!l.ativo && <span className="ml-2 text-xs font-normal text-neutral-400">(link desativado)</span>}
              </p>
              <p className="text-xs text-neutral-500">
                {l.leads} lead{l.leads === 1 ? "" : "s"} cadastrado{l.leads === 1 ? "" : "s"} · {l.vendas} venda{l.vendas === 1 ? "" : "s"}
              </p>
            </div>
            <p className="shrink-0 text-sm font-bold text-neutral-900">{dinheiro(l.valor)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
