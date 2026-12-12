"use client";

import { IconeWhatsapp } from "@/components/icons";
import { linkWhatsApp, abrirWhatsApp } from "@/lib/whatsapp";

// Versão do botão de WhatsApp usável a partir de Server Component (ex.:
// dentro de uma tabela renderizada no servidor) — respeita a preferência
// "Só o aplicativo/Só o navegador" do Meu Perfil, igual ao
// botão já usado no Kanban.
export function BotaoWhatsapp({ telefone }: { telefone: string }) {
  return (
    <a
      href={linkWhatsApp(telefone)}
      onClick={(e) => {
        e.preventDefault();
        abrirWhatsApp(telefone);
      }}
      title="Chamar no WhatsApp"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-500 text-white transition hover:bg-green-600"
    >
      <IconeWhatsapp className="h-4 w-4" />
    </a>
  );
}

// Botão do WhatsApp 2 do lead imobiliário (Samuel, 12/12/26): mesmo visual, mais escuro, com
// o nome de quem é (ou "2") — só aparece quando o lead tem o segundo número.
export function BotaoWhatsapp2({ telefone, nome }: { telefone: string; nome?: string | null }) {
  return (
    <a
      href={linkWhatsApp(telefone)}
      onClick={(e) => {
        e.preventDefault();
        abrirWhatsApp(telefone);
      }}
      title={`WhatsApp 2${nome ? ` — ${nome}` : ""}`}
      className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-green-700 px-2.5 text-white transition hover:bg-green-800"
    >
      <IconeWhatsapp className="h-4 w-4" />
      <span className="max-w-[64px] truncate text-xs font-medium">{nome || "2"}</span>
    </a>
  );
}
