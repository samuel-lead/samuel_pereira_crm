"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [trocando, setTrocando] = useState(false);
  const senhaRef = useRef<HTMLInputElement>(null);

  // Link "Abrir CRM" (tela Empresas): vem com o e-mail do cliente já preenchido.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const emailDoLink = params.get("email");
    if (emailDoLink) {
      setEmail(emailDoLink);
      senhaRef.current?.focus();
    }
    if (params.get("trocar") === "1") setTrocando(true);
  }, []);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCarregando(true);

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password: senha,
    });

    setCarregando(false);

    if (error) {
      setErro("E-mail ou senha errados.");
      return;
    }

    router.push("/leads");
    router.refresh();
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-slate-900 p-6">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-[#2563eb]/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 right-1/4 h-80 w-80 rounded-full bg-[#60a5fa]/15 blur-3xl" />

      <div className="relative z-10 mb-8 flex flex-col items-center gap-3">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2563eb] text-lg font-bold text-white shadow-lg shadow-black/30">
          MV
        </span>
        <span className="text-2xl font-bold text-white">Meu Vendedor</span>
        <span className="text-sm text-slate-400">Entre para gerenciar seu time de vendas</span>
      </div>

      {/* O navegador pinta o campo de cinza-azulado quando preenche sozinho
          (e mais ainda se o painel estiver em modo escuro) — isso deixava o
          texto digitado quase sem contraste. Força fundo branco e letra
          preta nos dois casos. */}
      <style>{`
        .campo-login:-webkit-autofill,
        .campo-login:-webkit-autofill:hover,
        .campo-login:-webkit-autofill:focus {
          -webkit-box-shadow: 0 0 0 1000px #ffffff inset;
          -webkit-text-fill-color: #0a0a0a;
          caret-color: #0a0a0a;
        }
      `}</style>

      <form
        onSubmit={entrar}
        style={{ colorScheme: "light" }}
        className="relative z-10 w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-[#ffffff] p-8 shadow-2xl"
      >
        <div className="space-y-1">
          <label className="text-sm font-medium text-[#404040]" htmlFor="email">
            E-mail
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            placeholder="seu@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="campo-login w-full rounded-lg border border-[#a3a3a3] bg-[#ffffff] px-3 py-3 text-base font-medium text-[#0a0a0a] outline-none transition placeholder:font-normal placeholder:text-[#737373] focus:border-blue-600 focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        <div className="space-y-1">
          <label className="text-sm font-medium text-[#404040]" htmlFor="senha">
            Senha
          </label>
          <input
            id="senha"
            ref={senhaRef}
            type="password"
            required
            autoComplete="current-password"
            placeholder="Sua senha"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            className="campo-login w-full rounded-lg border border-[#a3a3a3] bg-[#ffffff] px-3 py-3 text-base font-medium text-[#0a0a0a] outline-none transition placeholder:font-normal placeholder:text-[#737373] focus:border-blue-600 focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        {trocando && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Você pode já estar logado no seu CRM neste navegador. Ao entrar aqui, essa sessão é trocada pela deste cliente —
            depois, para voltar ao seu, é só entrar de novo com o seu e-mail.
          </p>
        )}

        {erro && <p className="text-sm text-red-600">{erro}</p>}

        <button
          type="submit"
          disabled={carregando}
          className="w-full rounded-lg bg-[#2563eb] px-3 py-2.5 text-sm font-semibold text-white shadow-lg shadow-black/20 transition hover:brightness-110 disabled:opacity-50"
        >
          {carregando ? "Entrando..." : "Entrar"}
        </button>
      </form>
    </main>
  );
}
