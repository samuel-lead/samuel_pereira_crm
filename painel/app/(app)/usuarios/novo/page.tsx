import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { NovoUsuarioForm } from "@/components/novo-usuario-form";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { ehImobiliario } from "@/lib/terminologia";

export default async function NovoUsuarioPage() {
  const { usuario } = await usuarioAutenticado();

  // Imobiliário: lista as equipes ativas (e quem já é o gerente de cada uma) pro formulário perguntar a equipe.
  let equipes: { id: string; nome: string; gerente_nome: string | null }[] = [];
  if (ehImobiliario(usuario?.publico_org ?? "mentoria")) {
    const supabase = await createClient();
    const [{ data: eq }, { data: pessoas }] = await Promise.all([
      supabase
        .from("equipes")
        .select("id, nome, gerente_id")
        .eq("org_id", usuario!.org_id)
        .is("arquivado_em", null)
        .order("nome"),
      supabase.from("usuarios").select("id, nome").eq("org_id", usuario!.org_id),
    ]);
    const nomePorId = new Map((pessoas ?? []).map((u) => [u.id, u.nome]));
    equipes = (eq ?? []).map((e) => ({
      id: e.id,
      nome: e.nome,
      gerente_nome: e.gerente_id ? (nomePorId.get(e.gerente_id) ?? "gerente") : null,
    }));
  }

  return (
    <>
      <PageHeader
        titulo="Novo usuário"
        acao={
          <Link
            href="/usuarios"
            className="text-sm text-neutral-500 hover:text-neutral-700"
          >
            Cancelar
          </Link>
        }
      />

      <main className="mx-auto max-w-lg px-6 py-10">
        <div className="rounded-lg border border-neutral-200 bg-white p-6 shadow-sm">
          <NovoUsuarioForm publicoOrg={usuario?.publico_org ?? "mentoria"} equipes={equipes} />
        </div>
      </main>
    </>
  );
}
