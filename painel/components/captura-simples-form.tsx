"use client";

import { useEffect, useState, useTransition } from "react";
import Script from "next/script";
import { registrarLeadIsca } from "@/lib/iscas/actions";
import { rotuloComNome, type PerguntaFormulario } from "@/lib/iscas/perguntas";
import { normalizarTelefone, telefoneValido } from "@/lib/telefone";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    gtag?: (...args: unknown[]) => void;
  }
}

// Número sem DDD (8 ou 9 dígitos, ex.: "99161-2661") vira com o DDD de quem
// recebe os leads (o da Ketlyn, 62) — o resto (com/sem 55, com/sem o 9 extra,
// parênteses, traços) o normalizarTelefone já resolve. Samuel (27/10/26):
// o formulário não pode dar erro por causa do jeito de digitar.
function normalizarComDddPadrao(valor: string, dddPadrao: string | null): string {
  const digitos = valor.replace(/\D/g, "");
  if (dddPadrao && (digitos.length === 8 || digitos.length === 9)) {
    return normalizarTelefone(`${dddPadrao}${digitos}`);
  }
  return normalizarTelefone(valor);
}

const RESPOSTAS_VAZIAS = {
  instagram: "",
  tempoMercado: "",
  maiorDesafio: "",
  prioridade: null,
  disponibilidadeFinanceira: "",
  atuacao: "",
};

// Formulário público de 2 perguntas (nome e WhatsApp) pra inscritos e leads
// de tráfego — Samuel pediu em 27/10/26 pra Ketlyn. O botão do WhatsApp no
// final é o próprio "enviar": grava o lead no CRM e, em seguida, abre a
// conversa direto no WhatsApp dela. Sem questionário de qualificação.
export function CapturaSimplesForm({
  slug,
  titulo,
  whatsappContatoE164,
  whatsappMensagem,
  mensagemAgradecimento = null,
  textoApresentacao = null,
  textoBotao = null,
  instagramUrl = null,
  metaPixelId,
  googleTagId,
  perguntas = [],
  grupo = null,
}: {
  perguntas?: PerguntaFormulario[];
  // Formulário "Grupo do WhatsApp" (Samuel, 17/11/26): mostra o nome e a
  // descrição do grupo, pede nome + WhatsApp (conferido no Z-API, como nos
  // outros formulários) e leva pro link de convite.
  grupo?: { nome: string; descricao: string | null } | null;
  slug: string;
  titulo: string;
  whatsappContatoE164: string | null;
  whatsappMensagem: string | null;
  // Texto que aparece depois do cadastro (quando não tem botão de WhatsApp).
  mensagemAgradecimento?: string | null;
  textoApresentacao?: string | null;
  textoBotao?: string | null;
  // Botão "Seguir no Instagram" na tela de agradecimento.
  instagramUrl?: string | null;
  metaPixelId?: string | null;
  googleTagId?: string | null;
}) {
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [extras, setExtras] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [concluido, setConcluido] = useState(false);
  const [enviando, iniciarEnvio] = useTransition();
  const [statusWhats, setStatusWhats] = useState<
    "idle" | "checando" | "existe" | "nao_existe" | "indefinido"
  >("idle");

  const ehGrupo = grupo !== null;
  const dddPadrao = whatsappContatoE164?.startsWith("55") ? whatsappContatoE164.slice(2, 4) : null;
  const semDdd = /^\d{8,9}$/.test(telefone.replace(/\D/g, "")) && telefone.replace(/\D/g, "").length <= 9;
  const numeroNormalizado = normalizarComDddPadrao(telefone, dddPadrao);
  const formatoOk = telefoneValido(numeroNormalizado);

  // Enquanto a pessoa digita, confere com o Z-API se o número existe de
  // verdade no WhatsApp (mesma checagem do formulário de iscas). Samuel
  // pediu (27/10/26): o botão verde só libera com nome preenchido e número
  // confirmado. Se o Z-API não responder (status "indefinido"), não prende a
  // pessoa — libera mesmo assim, pra não perder lead por falha nossa.
  useEffect(() => {
    if (!formatoOk) {
      setStatusWhats("idle");
      return;
    }

    setStatusWhats("checando");
    const controlador = new AbortController();
    const espera = setTimeout(() => {
      fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/checar-whatsapp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ telefone: numeroNormalizado }),
        signal: controlador.signal,
      })
        .then((r) => r.json())
        .then((dados: { existe: boolean | null }) => {
          setStatusWhats(dados.existe === true ? "existe" : dados.existe === false ? "nao_existe" : "indefinido");
        })
        .catch((e) => {
          if (e?.name !== "AbortError") setStatusWhats("indefinido");
        });
    }, 600);

    return () => {
      clearTimeout(espera);
      controlador.abort();
    };
  }, [numeroNormalizado, formatoOk]);

  const faltaObrigatoria = perguntas.some((p) => p.obrigatoria && !(extras[p.id] ?? "").trim());
  const podeEnviar =
    nome.trim().length > 0 && formatoOk && statusWhats !== "checando" && !faltaObrigatoria;

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    if (!podeEnviar) return;
    if (!nome.trim()) return setErro("Preenche seu nome");
    const numero = numeroNormalizado;
    if (!telefone.trim() || !telefoneValido(numero)) {
      return setErro("Confere seu WhatsApp — precisa ser um número com DDD, tipo (62) 99999-9999");
    }

    iniciarEnvio(async () => {
      const resposta = await registrarLeadIsca(slug, { nome, telefone: numeroNormalizado, ...RESPOSTAS_VAZIAS }, extras);
      if (resposta.erro) {
        setErro(resposta.erro);
        return;
      }
      window.fbq?.("track", "Lead");
      window.gtag?.("event", "generate_lead");

      const destino = resposta.whatsappContatoE164 ?? whatsappContatoE164;
      const mensagem = resposta.whatsappMensagem ?? whatsappMensagem;
      if (ehGrupo && !resposta.grupoLink) {
        setConcluido(true);
        return;
      }
      if (!ehGrupo && !destino) {
        setConcluido(true);
        return;
      }
      const linkWhatsapp = ehGrupo
        ? (resposta.grupoLink as string)
        : `https://wa.me/${destino}${mensagem ? `?text=${encodeURIComponent(mensagem)}` : ""}`;
      // Com pixel/tag configurado, dá meio segundo pro navegador enviar o
      // evento "Lead" antes de sair da página — sem isso o envio podia ser
      // cortado pela troca de página e o anúncio não contava o cadastro.
      if (metaPixelId || googleTagId) {
        setTimeout(() => {
          window.location.href = linkWhatsapp;
        }, 600);
      } else {
        window.location.href = linkWhatsapp;
      }
    });
  }

  const scripts = (
    <>
      {metaPixelId && (
        <Script id="meta-pixel-base" strategy="afterInteractive">
          {`
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', '${metaPixelId}');
          `}
        </Script>
      )}
      {googleTagId && (
        <>
          <Script
            id="google-tag-src"
            strategy="afterInteractive"
            src={`https://www.googletagmanager.com/gtag/js?id=${googleTagId}`}
          />
          <Script id="google-tag-init" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', '${googleTagId}', { send_page_view: false });
            `}
          </Script>
        </>
      )}
    </>
  );

  if (concluido) {
    return (
      <div className="mx-auto flex min-h-screen w-full min-w-0 max-w-md flex-col justify-center space-y-4 px-6 py-16">
        {scripts}
        <div className="h-1 w-16 rounded-full bg-[#4ade80]" />
        {mensagemAgradecimento ? (
          <p className="whitespace-pre-line break-words text-xl font-bold leading-snug text-[#eef1f6]">
            {mensagemAgradecimento}
          </p>
        ) : (
          <>
            <p className="text-2xl font-bold leading-tight text-[#eef1f6]">Obrigado, seu cadastro foi concluído.</p>
            <p className="text-base text-[#c4cad3]">Em breve entramos em contato com você.</p>
          </>
        )}
        {instagramUrl && (
          <p className="mt-6 border-t border-[#262f3d] pt-6 text-base text-[#c4cad3]">
            Enquanto isso, nos siga no Instagram 👇
          </p>
        )}
        {instagramUrl && (
          <a
            href={instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              background:
                "linear-gradient(45deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%)",
            }}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3.5 text-sm font-bold uppercase tracking-wide text-white shadow-sm transition hover:opacity-90"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="2" y="2" width="20" height="20" rx="5" />
              <circle cx="12" cy="12" r="4.2" />
              <circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" />
            </svg>
            Siga no Instagram
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen w-full min-w-0 max-w-md flex-col justify-center px-6 py-16">
      {scripts}
      <div className="mb-6 h-1 w-16 rounded-full bg-[#4ade80]" />
      <h1 className="break-words text-2xl font-bold leading-snug text-[#eef1f6]">
        {grupo ? grupo.nome : titulo}
      </h1>
      {grupo ? (
        grupo.descricao && (
          <p className="mt-3 whitespace-pre-line break-words text-base leading-relaxed text-[#c4cad3]">
            {grupo.descricao}
          </p>
        )
      ) : (
        <p className="mt-2 text-base text-[#c4cad3]">
          {textoApresentacao
            ? textoApresentacao
            : whatsappContatoE164
            ? "Preencha os dados para saber mais informações do imóvel."
            : "Preencha seu nome e WhatsApp para fazer seu cadastro."}
        </p>
      )}

      <form onSubmit={enviar} className="mt-8 space-y-5">
        <div className="space-y-1.5">
          <label htmlFor="nome" className="text-sm font-medium text-[#c4cad3]">
            Qual o seu nome?
          </label>
          <input
            id="nome"
            type="text"
            autoComplete="name"
            required
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Seu nome"
            className="w-full rounded-lg border border-[#262f3d] bg-[#10141b] px-4 py-3 text-base text-[#eef1f6] outline-none transition placeholder:text-[#6b7280] focus:border-[#22c55e] focus:ring-2 focus:ring-[#22c55e]/30"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="telefone" className="text-sm font-medium text-[#c4cad3]">
            Qual o seu WhatsApp?
          </label>
          <input
            id="telefone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            value={telefone}
            onChange={(e) => setTelefone(e.target.value)}
            placeholder="(62) 99999-9999"
            className="w-full rounded-lg border border-[#262f3d] bg-[#10141b] px-4 py-3 text-base text-[#eef1f6] outline-none transition placeholder:text-[#6b7280] focus:border-[#22c55e] focus:ring-2 focus:ring-[#22c55e]/30"
          />
        </div>

        {semDdd && formatoOk && dddPadrao && (statusWhats === "existe" || statusWhats === "nao_existe" || statusWhats === "indefinido") && (
          <p className="text-sm text-[#c4cad3]">Sem DDD? Vamos usar o ({dddPadrao}).</p>
        )}
        {telefone.trim() && !formatoOk && (
          <p className="text-sm text-[#c4cad3]">Digite o número com DDD, tipo (62) 99999-9999.</p>
        )}
        {statusWhats === "checando" && (
          <p className="text-sm text-[#c4cad3]">Verificando seu WhatsApp...</p>
        )}
        {statusWhats === "existe" && <p className="text-sm text-[#4ade80]">✓ WhatsApp confirmado</p>}
        {statusWhats === "nao_existe" && (
          <p className="text-sm text-red-400">
            Não conseguimos confirmar o WhatsApp desse número. Confere se digitou certinho.
          </p>
        )}
        {!ehGrupo && perguntas.map((p) => (
          <div key={p.id} className="space-y-1.5">
            <label
              id={`extra-${p.id}-rotulo`}
              htmlFor={`extra-${p.id}`}
              className="text-sm font-medium text-[#c4cad3]"
            >
              {rotuloComNome(p.rotulo, nome)}
              {!p.obrigatoria && <span className="text-[#6b7280]"> (opcional)</span>}
            </label>
            {p.tipo === "opcoes" && p.opcoes.length <= 5 ? (
              // Poucas opções: já aparecem todas na tela, a pessoa só toca numa (Samuel, 04/12/26).
              <div role="radiogroup" aria-labelledby={`extra-${p.id}-rotulo`} className="space-y-2.5 pt-1">
                {p.opcoes.map((o) => {
                  const marcada = extras[p.id] === o;
                  return (
                    <button
                      key={o}
                      type="button"
                      role="radio"
                      aria-checked={marcada}
                      onClick={() => setExtras((atual) => ({ ...atual, [p.id]: o }))}
                      className={`flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left text-base transition focus:outline-none focus:ring-2 focus:ring-[#22c55e]/30 ${
                        marcada
                          ? "border-[#22c55e] bg-[#22c55e]/10 text-[#eef1f6]"
                          : "border-[#262f3d] bg-[#10141b] text-[#c4cad3] hover:border-[#3a4658]"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                          marcada ? "border-[#22c55e]" : "border-[#4b5563]"
                        }`}
                      >
                        {marcada && <span className="h-2.5 w-2.5 rounded-full bg-[#22c55e]" />}
                      </span>
                      <span className="min-w-0 break-words">{o}</span>
                    </button>
                  );
                })}
              </div>
            ) : p.tipo === "opcoes" ? (
              <select
                id={`extra-${p.id}`}
                required={p.obrigatoria}
                value={extras[p.id] ?? ""}
                onChange={(e) => setExtras((atual) => ({ ...atual, [p.id]: e.target.value }))}
                className="w-full rounded-lg border border-[#262f3d] bg-[#10141b] px-4 py-3 text-base text-[#eef1f6] outline-none transition focus:border-[#22c55e] focus:ring-2 focus:ring-[#22c55e]/30"
              >
                <option value="">Escolha uma opção</option>
                {p.opcoes.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={`extra-${p.id}`}
                type="text"
                required={p.obrigatoria}
                value={extras[p.id] ?? ""}
                onChange={(e) => setExtras((atual) => ({ ...atual, [p.id]: e.target.value }))}
                maxLength={1000}
                className="w-full rounded-lg border border-[#262f3d] bg-[#10141b] px-4 py-3 text-base text-[#eef1f6] outline-none transition placeholder:text-[#6b7280] focus:border-[#22c55e] focus:ring-2 focus:ring-[#22c55e]/30"
              />
            )}
          </div>
        ))}

        {!ehGrupo && whatsappContatoE164 && (
          <p className="text-base font-semibold text-[#eef1f6]">
            Fale agora mesmo com a Ketlyn no WhatsApp 👇
          </p>
        )}

        {erro && <p className="text-sm text-red-400">{erro}</p>}

        <button
          type="submit"
          disabled={enviando || !podeEnviar}
          className="inline-flex w-full items-center justify-center gap-2.5 rounded-lg bg-[#22c55e] px-4 py-3.5 text-sm font-bold uppercase tracking-wide text-white shadow-sm transition hover:bg-[#16a34a] disabled:cursor-not-allowed disabled:bg-[#2a3441] disabled:text-[#6b7280] disabled:hover:bg-[#2a3441]"
        >
          {(ehGrupo || whatsappContatoE164) && (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.9-4.45 9.9-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.12h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.21 8.21 0 0 1-1.26-4.36c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.83 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.55-3.7 8.21-8.24 8.21Zm4.52-6.16c-.25-.12-1.47-.72-1.7-.81-.23-.08-.39-.12-.56.13-.17.24-.64.81-.78.97-.14.17-.29.19-.53.06-.25-.12-1.04-.38-1.99-1.22-.73-.66-1.23-1.46-1.37-1.71-.14-.24-.01-.38.11-.5.11-.11.25-.29.37-.43.12-.14.16-.24.25-.41.08-.16.04-.31-.02-.43-.06-.13-.56-1.35-.77-1.84-.2-.48-.41-.42-.56-.43h-.48c-.16 0-.42.06-.65.31-.22.24-.85.83-.85 2.03s.87 2.35.99 2.51c.12.17 1.7 2.6 4.13 3.64.58.25 1.03.4 1.38.51.58.18 1.1.16 1.52.1.46-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.15-1.18-.07-.11-.23-.17-.48-.29Z" />
          </svg>
          )}
          {enviando
            ? ehGrupo ? "Entrando no grupo..." : whatsappContatoE164 ? "Abrindo o WhatsApp..." : "Enviando..."
            : ehGrupo ? "Entre agora no grupo do WhatsApp" : whatsappContatoE164 ? "Falar no WhatsApp" : textoBotao || "Quero me cadastrar"}
        </button>
      </form>
    </div>
  );
}
