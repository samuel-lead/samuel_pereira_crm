// Manda um WhatsApp pra um usuário do CRM — usada pelos gatilhos internos
// (lead novo, lead sem responsável, contato vencido, lead parado, reunião
// chegando, relatório diário), chamados de dentro do Postgres via
// pg_cron/pg_net (ver supabase/migrations/20260912140000_lembretes_por_whatsapp.sql).
// Espelha o mesmo desenho do enviar-push: usa o mesmo segredo interno
// (PUSH_INTERNAL_SECRET) guardado no Vault, nunca a service role key fora
// das Edge Functions. Sem IA nenhuma aqui — é só busca do telefone do
// usuário + texto pronto que já veio montado do banco.
import { createClient } from "jsr:@supabase/supabase-js@2";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}


// Samuel (03/12/26): o número pode estar cadastrado com o 9 a mais ou a menos
// (celular de DDD antigo: 55 62 9XXXX-XXXX ↔ 55 62 XXXX-XXXX). O WhatsApp só tem
// UMA dessas formas por pessoa, e a Z-API aceita enviar pra qualquer uma "que
// exista" mesmo sem chegar na pessoa certa. Então, antes de mandar, a gente
// pergunta pra Z-API (phone-exists) qual das formas existe e usa a que ela
// devolve. Digitou certo de qualquer jeito → chega.
function variantesDoNumero(telefone: string): string[] {
  const t = telefone.replace(/\D/g, "");
  const lista = [t];
  if (/^55\d{2}9\d{8}$/.test(t)) lista.push(t.slice(0, 4) + t.slice(5));
  else if (/^55\d{2}[6-9]\d{7}$/.test(t)) lista.push(t.slice(0, 4) + "9" + t.slice(4));
  return lista;
}

async function resolverNumero(
  telefone: string,
  instancia: string,
  token: string,
  clientToken: string | undefined
): Promise<{ numero: string | null; consultou: boolean }> {
  for (const candidato of variantesDoNumero(telefone)) {
    try {
      const r = await fetch(
        `https://api.z-api.io/instances/${instancia}/token/${token}/phone-exists/${candidato}`,
        { headers: clientToken ? { "Client-Token": clientToken } : {} }
      );
      if (!r.ok) return { numero: telefone, consultou: false };
      const dados = await r.json();
      const item = Array.isArray(dados) ? dados[0] : dados;
      if (item?.exists === true) {
        const canonico = typeof item.phone === "string" ? item.phone.replace(/\D/g, "") : "";
        return { numero: canonico || candidato, consultou: true };
      }
    } catch {
      return { numero: telefone, consultou: false };
    }
  }
  return { numero: null, consultou: true };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { erro: "Método não permitido" });

  const segredoInterno = Deno.env.get("PUSH_INTERNAL_SECRET");
  const tokenChamador = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!segredoInterno || tokenChamador !== segredoInterno) {
    return json(401, { erro: "Não autorizado" });
  }

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return json(400, { erro: "Corpo inválido" });
  }

  const usuarioId = String(corpo.usuario_id ?? "");
  const mensagem = String(corpo.mensagem ?? "");
  if (!usuarioId || !mensagem) return json(400, { erro: "usuario_id e mensagem são obrigatórios" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceRoleKey);

  const { data: usuario } = await admin
    .from("usuarios")
    .select("wpp_comercial_e164")
    .eq("id", usuarioId)
    .maybeSingle();

  const telefone = usuario?.wpp_comercial_e164?.replace(/\D/g, "");
  if (!telefone) {
    // Quem chama isso (pg_cron via net.http_post) nunca olha a resposta —
    // sem logar aqui, uma falha fica invisível pra sempre. Samuel perguntou
    // se os lembretes chegavam certo pra todo mundo e essa foi exatamente
    // a causa real que achei em dois usuários (sem telefone cadastrado).
    console.error(`enviar-whatsapp-interno: usuario ${usuarioId} sem telefone cadastrado`);
    return json(200, { enviado: false, motivo: "sem telefone cadastrado" });
  }

  const instancia = Deno.env.get("ZAPI_INSTANCIA_A");
  const token = Deno.env.get("ZAPI_TOKEN_A");
  const clientToken = Deno.env.get("ZAPI_CLIENT_TOKEN_A");
  if (!instancia || !token) {
    console.error("enviar-whatsapp-interno: Z-API não configurada (faltam secrets)");
    return json(200, { enviado: false, motivo: "Z-API não configurada" });
  }

  try {
    const { numero, consultou } = await resolverNumero(telefone, instancia, token, clientToken);
    if (!numero) {
      console.error(
        `enviar-whatsapp-interno: o número cadastrado do usuario ${usuarioId} não tem WhatsApp (testei com e sem o 9)`
      );
      return json(200, { enviado: false, motivo: "número sem WhatsApp (testado com e sem o 9)" });
    }
    const resposta = await fetch(`https://api.z-api.io/instances/${instancia}/token/${token}/send-text`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(clientToken ? { "Client-Token": clientToken } : {}),
      },
      body: JSON.stringify({ phone: numero, message: mensagem }),
    });
    if (!resposta.ok) {
      const corpoResposta = await resposta.text().catch(() => "");
      console.error(
        `enviar-whatsapp-interno: Z-API recusou o envio pra usuario ${usuarioId} (status ${resposta.status}): ${corpoResposta}`
      );
    }
    return json(200, { enviado: resposta.ok, usou_sem_9: numero.length < telefone.length, consultou });
  } catch (erro) {
    console.error(`enviar-whatsapp-interno: erro chamando a Z-API pra usuario ${usuarioId}: ${String(erro)}`);
    return json(200, { enviado: false, motivo: String(erro) });
  }
});
