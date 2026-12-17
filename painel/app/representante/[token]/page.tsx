import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { createClientPublico } from "@/lib/supabase/publico";
import { RepresentanteApp } from "@/components/representante-app";
import type { DadosRepresentante } from "@/lib/representantes/publico-actions";

// Tela do representante da Inove Gôndolas (Samuel, 17/12/26): abre pelo link no celular, sem login.
// O código secreto no endereço identifica o representante; o banco só devolve os leads dele.
const fonte = Inter({ subsets: ["latin"] });

export const dynamic = "force-dynamic";

// O atalho na tela inicial tem que abrir ESTA página (e não o /leads do CRM, que pede login):
// por isso o manifesto próprio do link e o nome do app "Meus leads".
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "Meus leads",
    robots: { index: false, follow: false },
    manifest: `/representante/${token}/manifest.json`,
    appleWebApp: { capable: true, title: "Meus leads", statusBarStyle: "default" },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RepresentantePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { data } = await createClientPublico().rpc("representante_dados", { p_token: token });
  if (!data) notFound();

  return (
    <div className={`${fonte.className} min-h-screen bg-neutral-100`}>
      <main className="mx-auto max-w-md px-4 py-5 pb-16">
        <RepresentanteApp token={token} inicial={data as DadosRepresentante} />
      </main>
    </div>
  );
}
