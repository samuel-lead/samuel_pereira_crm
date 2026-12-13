"use client";

// Segmento de filtro: botões lado a lado dentro de um único cartão (padrão premium do painel).
export function Segmentos<T extends string>({
  rotulo,
  valor,
  opcoes,
  onChange,
}: {
  rotulo: string;
  valor: T;
  opcoes: { valor: T; rotulo: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-col justify-center gap-1 px-3 py-2">
      <span className="text-[10px] font-medium text-neutral-500">{rotulo}</span>
      <div className="flex gap-0.5 rounded-lg bg-neutral-100 p-0.5">
        {opcoes.map((o) => (
          <button
            key={o.valor}
            type="button"
            onClick={() => onChange(o.valor)}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${
              valor === o.valor ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500 hover:text-neutral-800"
            }`}
          >
            {o.rotulo}
          </button>
        ))}
      </div>
    </div>
  );
}

