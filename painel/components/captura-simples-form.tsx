"use client";

import { useEffect, useState, useTransition, type CSSProperties } from "react";
import Script from "next/script";
import { registrarLeadIsca } from "@/lib/iscas/actions";
import { lerAnuncioDaUrl } from "@/lib/iscas/anuncio";
import { rotuloComNome, trechosDoRotulo, type PerguntaFormulario } from "@/lib/iscas/perguntas";
import { normalizarTelefone, telefoneValido } from "@/lib/telefone";
import { PaginaObrigadoLigacao } from "@/components/pagina-obrigado-ligacao";
import { telefoneParaMostrar, type PaginaObrigado } from "@/lib/iscas/pagina-obrigado";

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


// Cor de destaque do formulário (botão, barra, seleção). Sem cor = verde de sempre.
// Samuel (04/12/26): o formulário da Veend é amarelo.
function variaveisDeCor(hex: string | null): CSSProperties {
  const padrao = { "--cor": "#22c55e", "--cor-rgb": "34 197 94", "--cor-hover": "#16a34a", "--cor-claro": "#4ade80", "--cor-texto": "#ffffff" };
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return padrao as CSSProperties;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const escuro = (c: number) => Math.round(c * 0.88).toString(16).padStart(2, "0");
  const claro = (r * 299 + g * 587 + b * 114) / 1000 > 150; // cor clara: texto do botão escuro
  return {
    "--cor": hex,
    "--cor-rgb": `${r} ${g} ${b}`,
    "--cor-hover": `#${escuro(r)}${escuro(g)}${escuro(b)}`,
    "--cor-claro": hex,
    "--cor-texto": claro ? "#1c1500" : "#ffffff",
  } as CSSProperties;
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
  cor = null,
  emEtapas = false,
  instagramUrl = null,
  metaPixelId,
  googleTagId,
  perguntas = [],
  grupo = null,
  fraseEmDestaque = false,
  paginaObrigado = null,
}: {
  // Página "obrigado" personalizada (ex.: "Vamos te ligar agora"); sem ela, o agradecimento simples.
  paginaObrigado?: PaginaObrigado | null;
  // Samuel (07/12/26): em vez do título + texto pequeno, mostra só o texto de
  // apresentação, grande e em destaque (título da página fica só na aba/link).
  fraseEmDestaque?: boolean;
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
  // Cor de destaque em hex (nulo = verde) e modo "uma pergunta por tela".
  cor?: string | null;
  emEtapas?: boolean;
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
  const [etapa, setEtapa] = useState(0);
  const [enviando, iniciarEnvio] = useTransition();
  const [statusWhats, setStatusWhats] = useState<
    "idle" | "checando" | "existe" | "nao_existe" | "indefinido"
  >("idle");
  // Número sem WhatsApp (14/12/26): o primeiro clique só avisa; a pessoa confirma clicando de novo.
  const [confirmouSemWhats, setConfirmouSemWhats] = useState(false);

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
    setConfirmouSemWhats(false);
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

  // Modo em etapas: nome, WhatsApp e depois cada pergunta extra, uma por tela.
  type Etapa = { tipo: "nome" } | { tipo: "whats" } | { tipo: "pergunta"; p: PerguntaFormulario };
  const etapas: Etapa[] = [{ tipo: "nome" }, { tipo: "whats" }, ...perguntas.map((p) => ({ tipo: "pergunta" as const, p }))];
  const etapaAtual = emEtapas && !ehGrupo ? etapas[Math.min(etapa, etapas.length - 1)] : null;
  const ultimaEtapa = !etapaAtual || etapa >= etapas.length - 1;
  const etapaValida = !etapaAtual
    ? true
    : etapaAtual.tipo === "nome"
    ? nome.trim().length > 0
    : etapaAtual.tipo === "whats"
    ? formatoOk && statusWhats !== "checando"
    : !etapaAtual.p.obrigatoria || (extras[etapaAtual.p.id] ?? "").trim().length > 0;
  const mostra = (t: "nome" | "whats") => !etapaAtual || etapaAtual.tipo === t;
  const estiloCor = variaveisDeCor(cor);
  const campoFoco =
    "focus:border-[var(--cor)] focus:ring-2 focus:ring-[rgb(var(--cor-rgb)/0.3)]";

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    // Número que o WhatsApp não reconhece: não envia de primeira. O verificador às vezes erra, então
    // quem confirma que o número está certo passa na segunda vez (Samuel, 14/12/26).
    if (statusWhats === "nao_existe" && !confirmouSemWhats && (!etapaAtual || etapaAtual.tipo === "whats")) {
      setConfirmouSemWhats(true);
      setErro("Esse número não aparece no WhatsApp. Confere se digitou certinho — se estiver certo mesmo, é só clicar de novo.");
      return;
    }

    // Nas etapas do meio, "Continuar" (ou Enter) só avança pra próxima tela.
    if (!ultimaEtapa) {
      if (etapaValida) setEtapa(etapa + 1);
      return;
    }
    if (!podeEnviar) return;
    if (!nome.trim()) return setErro("Preenche seu nome");
    const numero = numeroNormalizado;
    if (!telefone.trim() || !telefoneValido(numero)) {
      return setErro("Confere seu WhatsApp — precisa ser um número com DDD, tipo (62) 99999-9999");
    }

    iniciarEnvio(async () => {
      const resposta = await registrarLeadIsca(slug, { nome, telefone: numeroNormalizado, ...RESPOSTAS_VAZIAS }, extras, lerAnuncioDaUrl());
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
      <div
        style={estiloCor}
        className={`mx-auto flex w-full min-w-0 max-w-md flex-col justify-center space-y-4 px-6 ${
          paginaObrigado?.tipo === "ligacao_agora" ? "min-h-[100dvh] py-4" : "min-h-screen py-16"
        }`}
      >
        {scripts}
        {paginaObrigado?.tipo === "ligacao_agora" ? (
          <PaginaObrigadoLigacao config={paginaObrigado} telefone={telefoneParaMostrar(numeroNormalizado)} />
        ) : (
          <>
        <div className="h-1 w-16 rounded-full bg-[var(--cor-claro)]" />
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
          </>
        )}
      </div>
    );
  }

  const grande = emEtapas && !ehGrupo; // modo em etapas: letras maiores
  const rotuloClasse = grande
    ? "block text-xl font-semibold leading-snug text-[#eef1f6]"
    : "text-sm font-medium text-[#c4cad3]";
  // Pergunta de várias linhas (modo em etapas): letra normal, só os trechos marcados ficam sublinhados.
  const perguntaClasse = grande
    ? "block text-xl font-normal leading-relaxed text-[#eef1f6]"
    : rotuloClasse;
  const entradaClasse = `w-full rounded-lg border border-[#262f3d] bg-[#10141b] px-4 ${grande ? "py-4 text-lg" : "py-3 text-base"} text-[#eef1f6] outline-none transition placeholder:text-[#6b7280] ${campoFoco}`;

  return (
    <div style={estiloCor} className="mx-auto flex min-h-screen w-full min-w-0 max-w-md flex-col justify-center px-6 py-16">
      {scripts}
      <div className="mb-6 h-1 w-16 rounded-full bg-[var(--cor-claro)]" />
      {fraseEmDestaque && !grupo && textoApresentacao ? (
        (!etapaAtual || etapa === 0) && (
          // Trechos entre **dois asteriscos** ficam em negrito; o resto, em letra normal.
          <h1 className="break-words text-3xl font-normal leading-tight tracking-tight text-[#c4cad3] sm:text-4xl">
            {trechosDoRotulo(textoApresentacao).map((parte, i) =>
              parte.destaque ? (
                <strong key={i} className="font-extrabold text-[#eef1f6]">
                  {parte.texto}
                </strong>
              ) : (
                <span key={i}>{parte.texto}</span>
              )
            )}
          </h1>
        )
      ) : (
        <h1 className="break-words text-2xl font-bold leading-snug text-[#eef1f6]">
          {grupo ? grupo.nome : titulo}
        </h1>
      )}
      {fraseEmDestaque && !grupo && textoApresentacao ? null : grupo ? (
        grupo.descricao && (
          <p className="mt-3 whitespace-pre-line break-words text-base leading-relaxed text-[#c4cad3]">
            {grupo.descricao}
          </p>
        )
      ) : (
        (!etapaAtual || etapa === 0) && (
          <p className="mt-2 text-base text-[#c4cad3]">
            {textoApresentacao
              ? textoApresentacao
              : whatsappContatoE164
              ? "Preencha os dados para saber mais informações do imóvel."
              : "Preencha seu nome e WhatsApp para fazer seu cadastro."}
          </p>
        )
      )}

      {etapaAtual && (
        <div className="mt-6 flex items-center gap-3" aria-label={`Etapa ${etapa + 1} de ${etapas.length}`}>
          <div className="flex flex-1 gap-1.5">
            {etapas.map((_, n) => (
              <div
                key={n}
                className={`h-1.5 flex-1 rounded-full ${n <= etapa ? "bg-[var(--cor)]" : "bg-[#262f3d]"}`}
              />
            ))}
          </div>
          <span className="text-sm text-[#6b7280]">
            {etapa + 1}/{etapas.length}
          </span>
        </div>
      )}

      <form onSubmit={enviar} className={`${etapaAtual ? "mt-6" : "mt-8"} space-y-5`}>
        {mostra("nome") && (
          <div className="space-y-1.5">
            <label htmlFor="nome" className={rotuloClasse}>
              Qual o seu nome?
            </label>
            <input
              id="nome"
              type="text"
              autoComplete="name"
              autoFocus={!!etapaAtual}
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Seu nome"
              className={entradaClasse}
            />
          </div>
        )}

        {mostra("whats") && (
          <div className="space-y-1.5">
            <label htmlFor="telefone" className={rotuloClasse}>
              Qual o seu WhatsApp?
            </label>
            <input
              id="telefone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              autoFocus={!!etapaAtual}
              required
              value={telefone}
              onChange={(e) => setTelefone(e.target.value)}
              placeholder="(62) 99999-9999"
              className={entradaClasse}
            />
          </div>
        )}

        {mostra("whats") && semDdd && formatoOk && dddPadrao && (statusWhats === "existe" || statusWhats === "nao_existe" || statusWhats === "indefinido") && (
          <p className="text-sm text-[#c4cad3]">Sem DDD? Vamos usar o ({dddPadrao}).</p>
        )}
        {mostra("whats") && telefone.trim() && !formatoOk && (
          <p className="text-sm text-[#c4cad3]">Digite o número com DDD, tipo (62) 99999-9999.</p>
        )}
        {mostra("whats") && statusWhats === "checando" && (
          <p className="text-sm text-[#c4cad3]">Verificando seu WhatsApp...</p>
        )}
        {mostra("whats") && statusWhats === "existe" && (
          <p className="text-sm text-[var(--cor-claro)]">✓ WhatsApp confirmado</p>
        )}
        {mostra("whats") && statusWhats === "nao_existe" && (
          <p className="text-sm text-red-400">
            Não conseguimos confirmar o WhatsApp desse número. Confere se digitou certinho.
          </p>
        )}
        {!ehGrupo && perguntas.map((p) => {
          if (etapaAtual && !(etapaAtual.tipo === "pergunta" && etapaAtual.p.id === p.id)) return null;
          return (
          <div key={p.id} className="space-y-1.5">
            <label id={`extra-${p.id}-rotulo`} htmlFor={`extra-${p.id}`} className={perguntaClasse}>
              {trechosDoRotulo(rotuloComNome(p.rotulo, nome, true)).map((t, n) =>
                t.destaque ? (
                  <span
                    key={n}
                    className="underline decoration-[var(--cor)] decoration-2 underline-offset-[5px]"
                  >
                    {t.texto}
                  </span>
                ) : (
                  <span key={n}>{t.texto}</span>
                )
              )}
              {!p.obrigatoria && <span className="text-[#6b7280]"> (opcional)</span>}
            </label>
            {p.tipo === "opcoes" && p.opcoes.length <= 5 ? (
              // Poucas opções: já aparecem todas na tela, a pessoa só toca numa (Samuel, 04/12/26).
              <div role="radiogroup" aria-labelledby={`extra-${p.id}-rotulo`} className={`${grande ? "space-y-3 pt-3" : "space-y-2.5 pt-1"}`}>
                {p.opcoes.map((o) => {
                  const marcada = extras[p.id] === o;
                  return (
                    <button
                      key={o}
                      type="button"
                      role="radio"
                      aria-checked={marcada}
                      onClick={() => setExtras((atual) => ({ ...atual, [p.id]: o }))}
                      className={`flex w-full items-center gap-3 rounded-lg border px-4 ${grande ? "py-4 text-lg" : "py-3 text-base"} text-left transition focus:outline-none ${
                        marcada
                          ? "border-[var(--cor)] bg-[rgb(var(--cor-rgb)/0.12)] text-[#eef1f6]"
                          : "border-[#262f3d] bg-[#10141b] text-[#c4cad3] hover:border-[#3a4658]"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                          marcada ? "border-[var(--cor)]" : "border-[#4b5563]"
                        }`}
                      >
                        {marcada && <span className="h-2.5 w-2.5 rounded-full bg-[var(--cor)]" />}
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
                className={entradaClasse}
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
                autoFocus={!!etapaAtual}
                required={p.obrigatoria}
                value={extras[p.id] ?? ""}
                onChange={(e) => setExtras((atual) => ({ ...atual, [p.id]: e.target.value }))}
                maxLength={1000}
                className={entradaClasse}
              />
            )}
          </div>
          );
        })}

        {!ehGrupo && whatsappContatoE164 && ultimaEtapa && (
          <p className="text-base font-semibold text-[#eef1f6]">
            Fale agora mesmo com a Ketlyn no WhatsApp 👇
          </p>
        )}

        {erro && <p className="text-sm text-red-400">{erro}</p>}

        <button
          type="submit"
          disabled={enviando || (ultimaEtapa ? !podeEnviar : !etapaValida)}
          className="inline-flex w-full items-center justify-center gap-2.5 rounded-lg bg-[var(--cor)] px-4 py-3.5 text-sm font-bold uppercase tracking-wide text-[var(--cor-texto)] shadow-sm transition hover:bg-[var(--cor-hover)] disabled:cursor-not-allowed disabled:bg-[#2a3441] disabled:text-[#6b7280] disabled:hover:bg-[#2a3441]"
        >
          {ultimaEtapa && (ehGrupo || whatsappContatoE164) && (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.9-4.45 9.9-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.12h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.21 8.21 0 0 1-1.26-4.36c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.83 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.55-3.7 8.21-8.24 8.21Zm4.52-6.16c-.25-.12-1.47-.72-1.7-.81-.23-.08-.39-.12-.56.13-.17.24-.64.81-.78.97-.14.17-.29.19-.53.06-.25-.12-1.04-.38-1.99-1.22-.73-.66-1.23-1.46-1.37-1.71-.14-.24-.01-.38.11-.5.11-.11.25-.29.37-.43.12-.14.16-.24.25-.41.08-.16.04-.31-.02-.43-.06-.13-.56-1.35-.77-1.84-.2-.48-.41-.42-.56-.43h-.48c-.16 0-.42.06-.65.31-.22.24-.85.83-.85 2.03s.87 2.35.99 2.51c.12.17 1.7 2.6 4.13 3.64.58.25 1.03.4 1.38.51.58.18 1.1.16 1.52.1.46-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.15-1.18-.07-.11-.23-.17-.48-.29Z" />
          </svg>
          )}
          {!ultimaEtapa
            ? "Continuar"
            : enviando
            ? ehGrupo ? "Entrando no grupo..." : whatsappContatoE164 ? "Abrindo o WhatsApp..." : "Enviando..."
            : ehGrupo ? "Entre agora no grupo do WhatsApp" : whatsappContatoE164 ? "Falar no WhatsApp" : textoBotao || "Quero me cadastrar"}
        </button>

        {etapaAtual && etapa > 0 && (
          <button
            type="button"
            onClick={() => setEtapa(etapa - 1)}
            className="w-full text-center text-sm text-[#8b94a3] transition hover:text-[#eef1f6]"
          >
            ← Voltar
          </button>
        )}
      </form>
    </div>
  );
}
