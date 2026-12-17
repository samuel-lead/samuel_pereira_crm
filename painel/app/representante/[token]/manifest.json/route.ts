// Atalho do representante na tela inicial do celular (Samuel, 17/12/26). O manifesto geral do
// site abre em /leads (pede login). Este faz o atalho abrir SEMPRE na página do próprio
// representante, sem login.
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-z0-9]{20,200}$/.test(token)) {
    return new Response("Not found", { status: 404 });
  }
  const caminho = `/representante/${token}`;
  const corpo = {
    name: "Meus leads",
    short_name: "Meus leads",
    description: "Cadastre seus leads e registre suas vendas",
    id: caminho,
    start_url: caminho,
    scope: caminho,
    display: "standalone",
    background_color: "#f5f5f5",
    theme_color: "#171717",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
  return new Response(JSON.stringify(corpo), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "no-store" },
  });
}
