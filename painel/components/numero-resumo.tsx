// Número grande de um cartão de resumo (rótulo pequeno em maiúsculas + número em negrito forte).
// Usado nas telas Empresas e no detalhe da empresa (dono da plataforma).
export function Numero({
  label,
  value,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
}) {
  return (
    <div className="min-w-fit flex-1 px-4 py-2.5">
      <p className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{label}</p>
      <p className="mt-0.5 text-2xl font-black leading-none tabular-nums text-neutral-900">{value}</p>
      {sub && <p className="mt-1 whitespace-nowrap text-[10px] leading-none text-neutral-400">{sub}</p>}
    </div>
  );
}
