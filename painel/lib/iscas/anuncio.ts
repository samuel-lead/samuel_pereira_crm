// Samuel (03/12/26): de qual anúncio o lead veio. O Meta preenche o nome do anúncio,
// da campanha e do conjunto na URL do formulário (parâmetros utm_*); o formulário lê
// da URL e manda pro banco (função registrar_anuncio_lead). Este arquivo é só
// funções puras — usado tanto no navegador (ler a URL) quanto no card (mostrar).

export type AnuncioLead = {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  ad_id?: string;
};

const CHAVES: (keyof AnuncioLead)[] = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "ad_id",
];

// Só no navegador: lê os parâmetros da URL aberta. Devolve null se não tem nenhum.
export function lerAnuncioDaUrl(): AnuncioLead | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const achado: AnuncioLead = {};
  for (const chave of CHAVES) {
    const valor = params.get(chave)?.trim();
    if (valor) achado[chave] = valor.slice(0, 200);
  }
  return Object.keys(achado).length > 0 ? achado : null;
}

// Texto curto pra mostrar no card: o nome do anúncio; sem ele, a campanha.
export function rotuloDoAnuncio(a: AnuncioLead | null | undefined): string | null {
  if (!a) return null;
  return a.utm_content || a.utm_campaign || a.utm_term || a.ad_id || null;
}
