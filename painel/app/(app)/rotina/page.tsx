import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, usuarioAutenticado } from "@/lib/supabase/server";
import { atividadesDaRotina, metaDiariaDaRotina, metaMensalDaRotina } from "@/lib/rotina/atividades";
import { buscarRotinaHoje, buscarRotinaEquipe } from "@/lib/rotina/actions";
import { PageHeader } from "@/components/page-header";
import { RotinaDiaria } from "@/components/rotina-diaria";
import { RotinaEquipeAdmin } from "@/components/rotina-equipe";
import { RotinaDono } from "@/components/rotina-dono";
import { ATIVIDADES_ROTINA_DONO } from "@/lib/rotina/rotina-dono";

export default async function RotinaPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string }>;
}) {
  const { usuario } = await usuarioAutenticado();
  const { aba } = await searchParams;

  // Só existe pro público mentoria (o imobiliário não separa SDR de
  // Closer, não tem essa rotina) — mesma trava de acesso que o middleware
  // já aplica, repetida aqui pra ninguém cair aqui digitando a URL direto.
  if (!usuario || usuario.publico_org === "imobiliario") {
    redirect("/leads");
  }

  const [concluidasIniciais, equipe, { data: orgRotina }] = await Promise.all([
    buscarRotinaHoje(),
    buscarRotinaEquipe(),
    (await createClient()).from("orgs").select("rotina_modelo, mercado_gondolas").eq("id", usuario.org_id).maybeSingle(),
  ]);
  // Cada empresa tem a sua rotina (orgs.rotina_modelo) — ex.: a Banker.
  const atividades = atividadesDaRotina(orgRotina?.rotina_modelo);

  // Samuel (06/12/26): o dono da plataforma tem uma segunda aba, "Minha
  // rotina" (a rotina pessoal dele). SDRs e demais admins não veem nada disso.
  const ehDono = usuario.super_admin === true;
  const abaDono = ehDono && aba === "dono";
  const idsSdr = new Set<string>(atividades.map((a) => a.id));
  const idsDono = new Set<string>(ATIVIDADES_ROTINA_DONO.map((a) => a.id));

  return (
    <>
      <PageHeader titulo={ehDono ? (abaDono ? "Minha rotina" : "Rotina SDR") : "Minha rotina"} />
      <main className="min-h-full bg-[#f4f5f7]">
        {ehDono && (
          <div className="flex gap-2 px-6 pt-6">
            {[
              { href: "/rotina", texto: "Rotina SDR", ativa: !abaDono },
              { href: "/rotina?aba=dono", texto: "Minha rotina", ativa: abaDono },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                  item.ativa
                    ? "bg-slate-900 text-white"
                    : "border border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
                }`}
              >
                {item.texto}
              </Link>
            ))}
          </div>
        )}
        {abaDono ? (
          <RotinaDono
            concluidasIniciais={concluidasIniciais.filter((id) => idsDono.has(id))}
            atividades={ATIVIDADES_ROTINA_DONO}
          />
        ) : (
        <>
        <RotinaDiaria
          titulo={ehDono ? "Rotina SDR" : "Minha rotina"}
          concluidasIniciais={concluidasIniciais.filter((id) => idsSdr.has(id))}
          atividades={atividades}
          metaDiaria={metaDiariaDaRotina(orgRotina?.rotina_modelo)}
          metaMensal={metaMensalDaRotina(orgRotina?.rotina_modelo, usuario.publico_org, orgRotina?.mercado_gondolas)}
          publicoOrg={usuario.publico_org}
        />
        {equipe && <RotinaEquipeAdmin equipe={equipe} atividades={atividades} publicoOrg={usuario.publico_org} />}
        </>
        )}
      </main>
    </>
  );
}
