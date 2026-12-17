import { NextResponse, type NextRequest } from "next/server";
import { ROTAS_RESERVADAS } from "@/lib/rotas-reservadas";

// Link público de formulário: /<slug> (e a imagem de preview /<slug>/opengraph-image).
const LINK_PUBLICO = /^\/([a-z0-9][a-z0-9-]*)(\/opengraph-image)?$/;

export async function proxy(request: NextRequest) {
  // Jornada do cliente (Samuel, 16/12/26): o cliente abre /jornada/<código> sem login.
  // Representante da Inove (17/12/26): abre /representante/<código> no celular, também sem login.
  if (request.nextUrl.pathname.startsWith("/jornada/") || request.nextUrl.pathname.startsWith("/representante/")) {
    return NextResponse.next();
  }
  // Samuel (02/12/26): o link do formulário tem que abrir em menos de 1 segundo no
  // celular. Quem chega nele nunca está logado — então pula a checagem de login e a
  // consulta ao banco (que antes rodavam em TODO clique) e segue direto. Quem tem
  // cookie de login (equipe) e as páginas do sistema seguem o caminho normal.
  const m = LINK_PUBLICO.exec(request.nextUrl.pathname);
  if (m && !ROTAS_RESERVADAS.has(m[1]) && !request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) {
    return NextResponse.next();
  }
  // Só carrega o código pesado do login quando precisa.
  const { updateSession } = await import("@/lib/supabase/middleware");
  return await updateSession(request);
}

export const config = {
  matcher: [
    // manifest.json e sw.js precisam responder mesmo sem login — é o
    // celular checando se o site pode virar um app instalável (PWA),
    // antes da pessoa nem ter entrado ainda.
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
