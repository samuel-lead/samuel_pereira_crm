import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { ListaEmpresas, type EmpresaLinha } from "@/components/lista-empresas";

export default async function EmpresasPage() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("listar_organizacoes_super_admin");
  const empresas = (data ?? []) as EmpresaLinha[];

  return (
    <>
      <PageHeader
        titulo="Empresas"
        acao={
          <Link
            href="/empresas/nova"
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
          >
            + Nova empresa
          </Link>
        }
      />

      <main className="max-w-6xl px-6 py-6">
        <p className="mb-4 text-sm text-neutral-500">
          Cada empresa é um cliente seu usando esse CRM, com os próprios leads e usuários — totalmente separado dos
          outros. Clique numa pra ver os dados de quem trabalha lá.
        </p>

        <ListaEmpresas empresas={empresas} />
      </main>
    </>
  );
}
