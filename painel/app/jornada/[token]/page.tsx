import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { createClientPublico } from "@/lib/supabase/publico";
import { JornadaCliente } from "@/components/jornada-cliente";
import { JornadaNota } from "@/components/jornada-nota";
import { BotaoImprimir } from "@/components/botao-imprimir";
import type { DadosJornada } from "@/lib/sucesso-cliente/jornada";

// Página que o cliente abre pelo link da jornada dele (sem login). O código secreto no endereço é
// a chave: o banco só devolve a jornada se ele bater. Nada de valor, telefone ou anotação interna.
const fonte = Inter({ subsets: ["latin"] });

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sua jornada",
  robots: { index: false, follow: false },
};

export default async function JornadaPublicaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { data } = await createClientPublico().rpc("jornada_publica", { p_token: token });
  if (!data) notFound();
  const dados = data as DadosJornada;

  return (
    <div className={`${fonte.className} min-h-screen bg-neutral-50`}>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        <div className="mb-4 flex justify-end">
          <BotaoImprimir />
        </div>
        <JornadaCliente
          dados={dados}
          modo="cliente"
          rodape={<JornadaNota token={token} jaEnviouEm={dados.nps_em} />}
        />
      </main>
    </div>
  );
}
