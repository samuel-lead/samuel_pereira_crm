// Página "obrigado" personalizada do formulário (Samuel, 07/12/26): depois do cadastro,
// em vez do agradecimento simples, mostra "VAMOS TE LIGAR AGORA" com contagem regressiva
// (ideia vista no reel do Gustavo). Guardada em iscas.pagina_obrigado (jsonb).
export type PaginaObrigado = {
  tipo: "ligacao_agora";
  // "Um especialista da ___ vai te ligar…"
  empresa: string;
  // Contagem regressiva, em segundos (a ligação "sai" quando chega a zero).
  segundos: number;
  // Passos mostrados embaixo. **Trecho entre asteriscos** vira negrito.
  passos: string[];
};

export function normalizarPaginaObrigado(bruto: unknown): PaginaObrigado | null {
  if (!bruto || typeof bruto !== "object") return null;
  const p = bruto as Record<string, unknown>;
  if (p.tipo !== "ligacao_agora") return null;
  const empresa = String(p.empresa ?? "").trim().slice(0, 60);
  if (!empresa) return null;
  const segundos = Math.min(600, Math.max(10, Number(p.segundos) || 60));
  const passos = Array.isArray(p.passos)
    ? p.passos.map((x) => String(x ?? "").trim().slice(0, 200)).filter(Boolean).slice(0, 5)
    : [];
  return { tipo: "ligacao_agora", empresa, segundos, passos };
}

// "5562991234567" -> "(62) 99123-4567" (só pra mostrar; sem DDD válido devolve como veio).
export function telefoneParaMostrar(numero: string): string {
  const d = numero.replace(/\D/g, "").replace(/^55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return numero;
}
