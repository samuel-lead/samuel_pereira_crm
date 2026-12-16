"use server";

import { revalidatePath } from "next/cache";
import type { AnuncioLead } from "@/lib/iscas/anuncio";
import { redirect } from "next/navigation";
import { createClient, usuarioDoToken } from "@/lib/supabase/server";
import {
  ORDEM_OPORTUNIDADE_FUTURA,
  ORDEM_DOCUMENTACAO,
  posicaoNoFunil,
  ordenarNiveisDoFunil,
  numerarNiveis,
  bloqueiaVoltarNoFunil,
  niveisReativacaoDaOrg,
  comNomesDoFarming,
  motivosBaseDaOrg,
  type NivelResumo,
} from "@/lib/niveis";
import { garantirOrigem } from "@/lib/origens/actions";
import { pareceOrigemInvalida } from "@/lib/origens/validacao";
import { normalizarTelefone, telefoneValido } from "@/lib/telefone";
import { ORG_ID_SAMUEL, ORGS_VENDA_DIRETA } from "@/lib/scripts-sdr";
import { reuniao, Reuniao, ehImobiliario, usaComissaoDoVendedor, montarPublicoOrg, funilConsorcio, funilGondolas, semReuniaoNoFunil } from "@/lib/terminologia";
import { lerPropostaConsorcioDoForm, type PropostaConsorcio } from "@/lib/proposta-consorcio";
import { traduzirErro } from "@/lib/traduzir-erro";
import { idsDaEquipeDoGerente, souGerenteDe } from "@/lib/equipes/gerente";
import type { RespostasFormulario } from "@/components/respostas-formulario-card";

export type EstadoFormulario = { erro: string | null };

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

const NIVEL_REUNIAO_MARCADA = 4;
const NIVEL_NO_SHOW = 5;
const NIVEL_REAGENDAMENTO = 6;
const NIVEL_FOLLOW_POS_REUNIAO = 7;
const NIVEL_REUNIAO_FEITA = 8;
const NIVEL_BASE = 9;
// Níveis em que o SDR que marcou a reunião pode "pegar o lead de volta"
// (reivindicarLead / podeReivindicar) quando ele está com o Closer. Precisa
// bater com reivindicar_lead_sdr_original no banco.
const NIVEIS_SDR_PEGA_DE_VOLTA: number[] = [
  NIVEL_REUNIAO_MARCADA,
  NIVEL_NO_SHOW,
  NIVEL_REAGENDAMENTO,
  NIVEL_FOLLOW_POS_REUNIAO,
  NIVEL_REUNIAO_FEITA,
];

// <input type="datetime-local"> manda um horário "solto", sem fuso (ex.:
// "2026-08-25T14:30"). O servidor roda em UTC — sem isso, "new Date(...)"
// direto interpretava esse horário como UTC e a hora salva saía errada
// (3h a menos do que a pessoa digitou). Todo usuário aqui é do Brasil
// (America/Sao_Paulo, UTC-3, sem horário de verão), então fixamos o fuso.
function parseDataHoraLocal(valor: string): Date {
  const comSegundos = valor.length === 16 ? `${valor}:00` : valor;
  return new Date(`${comSegundos}-03:00`);
}

// Imobiliário não digita receita à mão — "receita" pro corretor não é o
// preço do imóvel (isso é VGV), é o que ele embolsa mesmo. Dois jeitos de
// calcular: porcentagem do valor da venda, ou um valor fixo sempre igual,
// não importa o preço do imóvel. O tipo e o número vêm do próprio
// formulário da venda (escolha venda a venda); se não vierem (aba antiga
// aberta), cai no que o corretor configurou em Meu perfil
// (ver components/comissao-form.tsx). Sem nada, fica sem receita.
type ComissaoDoPerfil = {
  comissao_tipo: string | null;
  comissao_percentual: number | null;
  comissao_valor_fixo: number | null;
} | null;

function resolverComissaoDaVenda(
  valor: number,
  formData: FormData,
  perfil: ComissaoDoPerfil
):
  | { erro: string }
  | { erro: null; receita: number | null; tipo: "percentual" | "fixo"; numero: number | null } {
  const tipoForm = String(formData.get("comissao_tipo") ?? "").trim();
  const tipo: "percentual" | "fixo" =
    tipoForm === "fixo" || tipoForm === "percentual"
      ? tipoForm
      : perfil?.comissao_tipo === "fixo"
        ? "fixo"
        : "percentual";

  const campo = tipo === "fixo" ? "comissao_valor_fixo" : "comissao_percentual";
  const bruto = String(formData.get(campo) ?? "").trim();
  let numero: number | null;
  if (bruto) {
    numero = Number(bruto.replace(",", "."));
    if (Number.isNaN(numero) || numero < 0 || (tipo === "percentual" && numero > 100)) {
      return { erro: tipo === "fixo" ? "Informe um valor fixo válido" : "Informe uma porcentagem entre 0 e 100" };
    }
  } else if (tipoForm) {
    numero = null;
  } else {
    numero = (tipo === "fixo" ? perfil?.comissao_valor_fixo : perfil?.comissao_percentual) ?? null;
  }

  const receita =
    numero === null || numero === 0
      ? null
      : tipo === "fixo"
        ? numero
        : Math.round(valor * (numero / 100) * 100) / 100;
  return { erro: null, receita, tipo, numero };
}

async function contextoUsuario() {
  const supabase = await createClient();
  const user = await usuarioDoToken(supabase);

  if (!user) {
    throw new Error("Não autenticado");
  }

  const { data: usuario, error } = await supabase
    .from("usuarios")
    .select(
      "id, org_id, papel, funcao, super_admin, orgs(publico, nome_oportunidades_futuras, chama_sdr_de_vendedor, sem_closer, sem_farming, chama_receita_de_comissao, dashboard_em_barras, mercado_gondolas, metas_so_taxas, funil_dias_abordagem, no_show_em_vendas)"
    )
    .eq("id", user.id)
    .single();

  if (error || !usuario) {
    throw new Error("Usuário não encontrado");
  }

  type OrgCrua = Parameters<typeof montarPublicoOrg>[1] & { publico?: string };
  const orgInfo = usuario.orgs as OrgCrua | OrgCrua[] | null;
  const org = Array.isArray(orgInfo) ? orgInfo[0] : orgInfo;
  const publicoOrg = org?.publico ?? "mentoria";

  return {
    supabase,
    usuario: {
      ...usuario,
      publico_org: publicoOrg,
      // Com os sufixos de vocabulário da empresa — só pra o que vai pra tela
      // (ex.: card do lead). A comparação de regra de negócio segue com a
      // versão sem sufixo acima.
      publico_org_completo: montarPublicoOrg(publicoOrg, org),
    },
  };
}

type UsuarioContexto = { id: string; org_id: string; papel: string };

// Inove Gôndolas: nível 3 = "Leads para o Elton". Quem recebe o lead é o
// closer da empresa (Elton). Se não achar nenhum, devolve null e o lead só
// muda de coluna, sem trocar de responsável.
const NIVEL_ENVIADO_AO_CLOSER = 3;

async function buscarCloserDaOrg(supabase: SupabaseServerClient, orgId: string) {
  const { data } = await supabase
    .from("usuarios")
    .select("id")
    .eq("org_id", orgId)
    .eq("funcao", "closer")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

const ERRO_SEM_PERMISSAO = "Você só pode mexer em leads que são seus.";

// O Closer de uma reunião marcada pode ser outra pessoa, diferente do SDR
// responsável pelo lead — ele também pode editar esse lead (ex.: fechar a
// venda), sem virar o dono. Lead continua sendo do SDR.
async function souCloserAtivo(
  supabase: SupabaseServerClient,
  leadId: string,
  usuarioId: string
): Promise<boolean> {
  const { data } = await supabase
    .from("reunioes")
    .select("id")
    .eq("lead_id", leadId)
    .eq("closer_id", usuarioId)
    .eq("status", "marcada")
    .limit(1)
    .maybeSingle();

  return !!data;
}

// Admin, o responsável pelo lead, ou o Closer da reunião marcada dele
// podem alterar/arquivar/anotar. Todo mundo com acesso ao Funil continua
// enxergando o lead (visão de equipe).
async function garantirPodeEditar(
  supabase: SupabaseServerClient,
  usuario: UsuarioContexto,
  leadId: string
): Promise<string | null> {
  if (usuario.papel === "admin") return null;

  const { data: lead, error } = await supabase
    .from("leads")
    .select("responsavel_id")
    .eq("id", leadId)
    .single();

  if (error || !lead) return "Lead não encontrado";
  if (lead.responsavel_id === usuario.id) return null;
  if (await souCloserAtivo(supabase, leadId, usuario.id)) return null;
  // Gerente trabalha os leads dos corretores da equipe dele.
  if (await souGerenteDe(supabase, usuario.id, lead.responsavel_id)) return null;
  return ERRO_SEM_PERMISSAO;
}

// Receita = pagamentos com data própria (tabela venda_recebimentos), contada no
// mês em que o dinheiro caiu (Samuel, 23/10/26). Imobiliário e CRMs com
// comissão calculada por % (Banker) têm um valor só, calculado na hora da
// venda: aí a receita é sempre UM pagamento, na data da venda, e este helper
// o refaz toda vez que a venda é gravada/editada.
async function gravarRecebimentoUnico(
  supabase: SupabaseServerClient,
  usuario: UsuarioContexto,
  leadId: string,
  valor: number | null,
  recebidoEm: string
) {
  await supabase
    .from("venda_recebimentos")
    .update({ excluido_em: new Date().toISOString() })
    .eq("lead_id", leadId)
    .is("excluido_em", null);
  if (valor != null && valor > 0) {
    await supabase.from("venda_recebimentos").insert({
      org_id: usuario.org_id,
      usuario_id: usuario.id,
      lead_id: leadId,
      valor,
      recebido_em: recebidoEm,
    });
  }
}

// Botão "Passar pra outro SDR": todos os CRMs de serviço (mentoria), menos
// Inove Gôndolas e Banker, que têm regra própria (Samuel, 18/11/26).
function empresaPodePassarLeadParaSdr(usuario: { publico_org: string; publico_org_completo: string }) {
  return usuario.publico_org !== "imobiliario" && !semReuniaoNoFunil(usuario.publico_org_completo);
}

function receitaEhPorPagamentos(usuario: { publico_org: string; publico_org_completo: string }) {
  return !usaComissaoDoVendedor(usuario.publico_org_completo) && usuario.publico_org !== "imobiliario";
}

function mensagemAmigavel(codigo: string | undefined, mensagemOriginal: string) {
  if (codigo === "23505") {
    return "Já existe um lead com esse telefone.";
  }
  return mensagemOriginal;
}

// Mantém a tabela `reunioes` em sincronia com a mudança de nível.
// Entrando em "Reunião marcada": cria a reunião (data de agendamento = o
// que a pessoa informou, default agora — data da reunião = o que a pessoa
// informou). Saindo de "Reunião marcada" pra "No Show", "Follow após
// reunião" ou "Oportunidades": atualiza o status da reunião mais recente.
async function sincronizarReuniao(
  supabase: SupabaseServerClient,
  params: {
    orgId: string;
    usuarioId: string;
    leadId: string;
    deOrdem: number;
    paraOrdem: number;
    agendadaPara?: string | null;
    marcadaEm?: string | null;
    closerId?: string | null;
    // Só é perguntado saindo de "Reunião marcada" pra "Follow após reunião"
    // ou "Oportunidades" — indica se a reunião realmente aconteceu. Se
    // false, não conta como "realizada" (mesmo efeito de um No-show na
    // taxa de comparecimento), mesmo o lead seguindo pro nível escolhido.
    reuniaoAconteceu?: boolean;
    // Só perguntado (no CRM de serviço/mentoria) quando a reunião aconteceu
    // e NÃO teve proposta: o Closer diz se o lead era qualificado. false =
    // a reunião fica marcada como não qualificada e não conta pro bônus
    // por call do SDR. undefined = qualificada (venda e proposta já provam
    // que era, e toda reunião nasce qualificada).
    reuniaoQualificada?: boolean;
    // Só perguntado quando existe uma reunião anterior "esquecida" (ainda
    // "marcada", data já passada) — true = sumiu sem avisar (conta como
    // no-show), false = avisou antes que precisava remarcar (não conta).
    // undefined = ainda não perguntou, então nem tenta marcar a nova.
    reuniaoAnteriorSumiu?: boolean;
    publicoOrg?: string;
    // "Oportunidades futuras" (repescagem de ICP) é a mesma coluna
    // 8 por baixo, mas não exige reunião registrada — só a "Oportunidades"
    // normal exige (Samuel pediu essa distinção explicitamente).
    querFutura?: boolean;
    // Funil de consórcio (Banker): não existe reunião — mudar de nível só
    // muda o nível, nunca cria nem fecha reunião.
    semReunioes?: boolean;
  }
): Promise<{ erro: string | null; transferirParaCloserId?: string | null }> {
  const {
    orgId,
    usuarioId,
    leadId,
    deOrdem,
    paraOrdem,
    agendadaPara,
    marcadaEm,
    closerId,
    reuniaoAconteceu,
    reuniaoQualificada,
    reuniaoAnteriorSumiu,
    publicoOrg = "mentoria",
    querFutura = false,
    semReunioes = false,
  } = params;

  if (semReunioes) return { erro: null };

  // Trava 1: sair de "Reunião marcada" só pode ir pra No-show, Precisa
  // reagendar, Follow ou Oportunidades — são os únicos caminhos que fecham
  // a reunião certinho (ver bloco abaixo). Voltar direto pra um nível
  // anterior (ou pular pra Base) deixava a reunião "marcada" pra sempre,
  // esquecida, sem ninguém saber que ela existe (foi o que aconteceu com a
  // Camila Flora).
  if (
    deOrdem === NIVEL_REUNIAO_MARCADA &&
    paraOrdem !== NIVEL_NO_SHOW &&
    paraOrdem !== NIVEL_REAGENDAMENTO &&
    paraOrdem !== NIVEL_FOLLOW_POS_REUNIAO &&
    paraOrdem !== NIVEL_REUNIAO_FEITA
  ) {
    return {
      erro: `Não dá pra sair de "${Reuniao(publicoOrg)} marcada" direto pra esse nível — a ${reuniao(publicoOrg)} ficaria perdida no sistema. Se ela não aconteceu, mova pra "No-show" ou "Precisa reagendar"; se aconteceu, mova pra "Follow após reunião" ou "Oportunidades".`,
    };
  }

  // Trava 2: não dá pra pular direto pra Follow/Oportunidades sem o lead
  // nunca ter tido nenhuma reunião registrada — foi o que aconteceu com o
  // Igor Basílio (foi parar em "Oportunidades" sem reunião nenhuma).
  // Base NÃO entra aqui (Samuel pediu explicitamente): é o balde de "não
  // virou nada", e a maioria dos motivos de ir pra lá (sumiu, não
  // qualificou, não teve interesse) nem chega perto de uma reunião — travar
  // isso deixava lead de pré-venda preso sem conseguir arquivar.
  // "Oportunidades futuras" (repescagem de ICP) também fica fora — Samuel
  // foi explícito que ela não precisa ser só pra quem já teve reunião.
  // Imobiliário (Samuel, 12/11/26): "Leads em negociação" (8) não exige visita
  // registrada — pode vir direto da Pré-vendas. "Follow após visita" exige.
  if (
    paraOrdem === NIVEL_FOLLOW_POS_REUNIAO ||
    (paraOrdem === NIVEL_REUNIAO_FEITA && !querFutura && !ehImobiliario(publicoOrg))
  ) {
    const { count: totalReunioes } = await supabase
      .from("reunioes")
      .select("id", { count: "exact", head: true })
      .eq("lead_id", leadId);

    if (!totalReunioes) {
      return {
        erro: `Esse lead nunca teve uma ${reuniao(publicoOrg)} registrada — não dá pra pular direto pra esse nível. Marque a ${reuniao(publicoOrg)} primeiro.`,
      };
    }
  }

  // Corrigir "qual dos dois é": No-show <-> Precisa reagendar. A reunião
  // já foi fechada ao sair de "Reunião marcada" (No-show = nao_compareceu,
  // Precisa reagendar = cancelada) — trocar de um pro outro tem que trocar
  // o status dela também, senão o card muda de coluna mas a métrica não
  // (foi o que aconteceu com a Rayssa: movida pra Precisa reagendar e
  // depois pra No-show, o no-show nunca foi contado).
  if (
    (deOrdem === NIVEL_NO_SHOW && paraOrdem === NIVEL_REAGENDAMENTO) ||
    (deOrdem === NIVEL_REAGENDAMENTO && paraOrdem === NIVEL_NO_SHOW)
  ) {
    const { data: ultimaReuniao } = await supabase
      .from("reunioes")
      .select("id, status")
      .eq("lead_id", leadId)
      .in("status", ["cancelada", "nao_compareceu"])
      .order("agendada_para", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (ultimaReuniao) {
      const novoStatus = paraOrdem === NIVEL_NO_SHOW ? "nao_compareceu" : "cancelada";
      if (ultimaReuniao.status !== novoStatus) {
        const { error } = await supabase
          .from("reunioes")
          .update({ status: novoStatus })
          .eq("id", ultimaReuniao.id);
        if (error) return { erro: traduzirErro(error.message) };
      }
    }
    return { erro: null };
  }

  if (paraOrdem === NIVEL_REUNIAO_MARCADA && deOrdem !== NIVEL_REUNIAO_MARCADA) {
    if (!agendadaPara) {
      return { erro: `Informe a data e hora da ${reuniao(publicoOrg)}.` };
    }

    const data = parseDataHoraLocal(agendadaPara);
    if (Number.isNaN(data.getTime())) {
      return { erro: `Data da ${reuniao(publicoOrg)} inválida.` };
    }

    let dataMarcada = new Date();
    if (marcadaEm) {
      const parsed = parseDataHoraLocal(marcadaEm);
      if (Number.isNaN(parsed.getTime())) {
        return { erro: "Data de agendamento inválida." };
      }
      // Samuel (19/11/26): "Data em que foi marcada" nunca pode ser no futuro —
      // se alguém digitou o dia da reunião aqui por engano, a reunião sumia da
      // contagem de "marcadas hoje". No futuro, vale agora.
      dataMarcada = parsed.getTime() > Date.now() ? new Date() : parsed;
    }

    // Reunião anterior "esquecida" (ainda "marcada", com a data já
    // passada) precisa ser resolvida antes de marcar a nova — sem isso
    // ela ficava pra sempre sem status definido, derrubando a taxa de
    // comparecimento sem nunca aparecer como no-show em lugar nenhum.
    // NUNCA adivinha pela data — só quem confirma explicitamente que a
    // pessoa sumiu sem avisar conta como no-show; quem avisou antes que
    // precisava remarcar não conta (regra explícita do Samuel).
    const { data: reunioesPendentes } = await supabase
      .from("reunioes")
      .select("id")
      .eq("lead_id", leadId)
      .eq("status", "marcada")
      .lt("agendada_para", new Date().toISOString());

    if (reunioesPendentes && reunioesPendentes.length > 0) {
      if (reuniaoAnteriorSumiu === undefined) {
        return {
          erro: `Antes de marcar essa nova ${reuniao(publicoOrg)}, confirme: na ${reuniao(publicoOrg)} anterior (que já passou da data), a pessoa sumiu sem avisar ou avisou antes que precisava remarcar?`,
        };
      }

      const { error: erroAnterior } = await supabase
        .from("reunioes")
        .update({ status: reuniaoAnteriorSumiu ? "nao_compareceu" : "cancelada" })
        .in(
          "id",
          reunioesPendentes.map((r) => r.id)
        );
      if (erroAnterior) return { erro: erroAnterior.message };
    }

    // "Reagendada" é reservado pra mesma reunião mudando de data (ex.:
    // veio de um No-show ou Precisa reagendar) — não conta como "call
    // marcada" nova na métrica do dia. Se a reunião anterior desse lead
    // foi REALIZADA, essa aqui é uma segunda reunião de verdade (proposta
    // não fechou de primeira, por exemplo), não um reagendamento — conta
    // como call marcada nova sim. Samuel pegou isso ao vivo: reunião
    // marcada, lead fez a call, precisou de uma segunda, e ela estava
    // sumindo do "Calls marcadas" e indo pra "Calls reagendadas" por
    // engano.
    const { data: reuniaoAnterior } = await supabase
      .from("reunioes")
      .select("status")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { error } = await supabase.from("reunioes").insert({
      org_id: orgId,
      usuario_id: usuarioId,
      lead_id: leadId,
      agendada_para: data.toISOString(),
      marcada_em: dataMarcada.toISOString(),
      closer_id: closerId || null,
      status: "marcada",
      reagendada: !!reuniaoAnterior && reuniaoAnterior.status !== "realizada",
    });

    if (error) return { erro: traduzirErro(error.message) };
    return { erro: null };
  }

  if (
    deOrdem === NIVEL_REUNIAO_MARCADA &&
    (paraOrdem === NIVEL_NO_SHOW ||
      paraOrdem === NIVEL_REAGENDAMENTO ||
      paraOrdem === NIVEL_FOLLOW_POS_REUNIAO ||
      paraOrdem === NIVEL_REUNIAO_FEITA)
  ) {
    const { data: reuniaoAtiva } = await supabase
      .from("reunioes")
      .select("id, closer_id, agendada_para")
      .eq("lead_id", leadId)
      .eq("status", "marcada")
      .order("marcada_em", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (reuniaoAtiva) {
      // No Show = sumiu sem avisar. Reagendamento = avisou antes que ia
      // precisar remarcar. Nenhum dos dois é "realizada" — só conta como
      // realizada quem seguiu pra Follow/Oportunidades com a call feita.
      const novoStatus =
        paraOrdem === NIVEL_NO_SHOW
          ? "nao_compareceu"
          : paraOrdem === NIVEL_REAGENDAMENTO
            ? "cancelada"
            : reuniaoAconteceu === false
              ? "nao_compareceu"
              : "realizada";

      // Trava 3: não dá pra marcar como realizada uma reunião cuja data
      // ainda não chegou — foi o que aconteceu com o Jardel Alves (data
      // errada, 31/08, marcada como realizada antes mesmo de chegar lá).
      if (novoStatus === "realizada" && new Date(reuniaoAtiva.agendada_para) > new Date()) {
        return {
          erro: `Essa ${reuniao(publicoOrg)} está marcada pra uma data que ainda não chegou (${new Date(
            reuniaoAtiva.agendada_para
          ).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}) — confira se a data está certa antes de marcar como realizada.`,
        };
      }

      const { error } = await supabase
        .from("reunioes")
        .update({
          status: novoStatus,
          ...(novoStatus === "realizada" && reuniaoQualificada === false
            ? { qualificada: false }
            : {}),
        })
        .eq("id", reuniaoAtiva.id);
      if (error) return { erro: traduzirErro(error.message) };

      // Reunião realizada de verdade (foi pra Follow ou já virou
      // Oportunidade E a reunião de fato aconteceu, inclui Repescagem
      // futura de ICP — ela é só uma divisão visual dentro de
      // Oportunidades, não muda quem é dono): o lead passa a ser 100% do
      // Closer que fez a call. Samuel confirmou que a transferência em si
      // não é o problema — o SDR continua conseguindo "pegar pra ele" de
      // volta se precisar (ver reivindicarLead). A transferência só
      // acontece DEPOIS que quem chamou essa função já salvou tudo que
      // precisava salvar como o dono atual do lead (nivel_ordem,
      // histórico) — se ela rodasse aqui, o responsavel_id mudava no meio
      // do caminho e o resto das escritas (feitas pela pessoa que ainda
      // não é a dona nova) era barrado pela política de segurança do
      // banco, sem erro nenhum aparecer pra avisar (foi o que aconteceu
      // com um lead do Rafael Torres — reunião marcada como realizada,
      // mas o card nunca saiu de "Reunião marcada").
      if (novoStatus === "realizada" && reuniaoAtiva.closer_id) {
        return { erro: null, transferirParaCloserId: reuniaoAtiva.closer_id };
      }
    }
    return { erro: null };
  }

  return { erro: null };
}

// Lê o "WhatsApp 2" do formulário. Só vale pra empresa imobiliária; "enviado" diz se o campo
// veio no formulário (campo ausente = não mexe no que já está salvo; vazio = apaga).
function lerSegundoWhatsapp(
  formData: FormData,
  publicoOrg: string
): { enviado: boolean; telefone: string | null; nome: string | null; erro?: string } {
  if (publicoOrg !== "imobiliario" || !formData.has("telefone2")) {
    return { enviado: false, telefone: null, nome: null };
  }
  const digitado = String(formData.get("telefone2") ?? "").trim();
  const telefone = digitado ? normalizarTelefone(digitado) : null;
  if (telefone && !telefoneValido(telefone)) {
    return { enviado: true, telefone: null, nome: null, erro: "O WhatsApp 2 não parece um número válido (use DDD + número)." };
  }
  const nome = String(formData.get("telefone2_nome") ?? "").trim().slice(0, 60);
  // Nome sem número não faz sentido: some junto.
  return { enviado: true, telefone, nome: telefone ? nome || null : null };
}

export async function criarLead(
  _estadoAnterior: EstadoFormulario,
  formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario } = await contextoUsuario();

  const nome = String(formData.get("nome") ?? "").trim();
  const telefoneDigitado = String(formData.get("telefone") ?? "").trim();
  const telefone = telefoneDigitado ? normalizarTelefone(telefoneDigitado) : null;
  // WhatsApp 2 (imobiliário, Samuel 12/12/26): opcional, com o nome de quem é.
  const segundo = lerSegundoWhatsapp(formData, usuario.publico_org);
  if (segundo.erro) return { erro: segundo.erro };
  const instagram = String(formData.get("instagram") ?? "").trim() || null;
  const documentoNovo = String(formData.get("documento") ?? "").trim() || null;
  const origem = String(formData.get("origem") ?? "").trim() || null;
  const quemIndicou = String(formData.get("quem_indicou") ?? "").trim();
  const responsavelId =
    usuario.papel === "admin"
      ? String(formData.get("responsavel_id") ?? "").trim() || null
      : usuario.id;
  // Imóvel de interesse (opcional) — só o imobiliário manda esse campo.
  let imovelId = String(formData.get("imovel_id") ?? "").trim() || null;

  if (!nome) {
    return { erro: "Nome é obrigatório" };
  }

  // Só aceita imóvel que existe nessa empresa (a política de segurança já
  // esconde os das outras).
  if (imovelId) {
    const { data: imovelDaEmpresa } = await supabase
      .from("imoveis")
      .select("id")
      .eq("id", imovelId)
      .is("arquivado_em", null)
      .maybeSingle();
    if (!imovelDaEmpresa) imovelId = null;
  }

  const { data: novoLead, error } = await supabase
    .from("leads")
    .insert({
      org_id: usuario.org_id,
      usuario_id: usuario.id,
      nome,
      telefone_e164: telefone,
      ...(segundo.enviado ? { telefone2_e164: segundo.telefone, telefone2_nome: segundo.nome } : {}),
      instagram,
      documento: documentoNovo,
      origem,
      quem_indicou: quemIndicou || null,
      responsavel_id: responsavelId,
      imovel_id: imovelId,
    })
    .select("id")
    .single();

  if (error) {
    return { erro: mensagemAmigavel(error.code, error.message) };
  }

  await garantirOrigem(supabase, usuario.org_id, origem);

  // Origem "Indicação" (qualquer variante) + campo preenchido: grava quem
  // indicou direto nas notas do lead, pra não perder esse contexto solto
  // numa conversa por fora — mesma regra que já existe em atualizarLead.
  if (origem && origem.toLowerCase().includes("indica") && quemIndicou) {
    await supabase.from("interacoes").insert({
      org_id: usuario.org_id,
      usuario_id: usuario.id,
      lead_id: novoLead.id,
      tipo: "nota",
      canal: "manual",
      conteudo: `Indicação — quem indicou: ${quemIndicou}`,
      ocorreu_em: new Date().toISOString(),
      origem: "declarado",
    });
  }

  revalidatePath("/leads");
  redirect("/leads");
}

const NIVEL_LEADS = 0;

export type ResultadoImportacao = {
  erro: string | null;
  criados: number;
  duplicados: number;
  invalidos: number;
  total: number;
  // Leads que entraram, mas sem telefone (ou com um número que não parece de WhatsApp).
  semTelefone?: number;
  // Detalhes pra janela de resultado (Samuel, 20/11/26): quem NÃO entrou e por quê,
  // quem entrou sem telefone válido, e com que origem/responsável foi gravado.
  naoImportados?: ItemNaoImportado[];
  semTelefoneNomes?: string[];
  origemUsada?: string;
  responsavelId?: string | null;
};

export type ItemNaoImportado = { nome: string; telefone: string | null; motivo: string };

// Cola de planilha (Excel/Sheets) manda TAB entre colunas — prioriza isso,
// e cai pra vírgula/ponto-e-vírgula/pipe se a pessoa digitou a lista à mão.
function dividirLinhaImportacao(linha: string): string[] {
  if (linha.includes("\t")) return linha.split("\t");
  if (linha.includes("|")) return linha.split("|");
  if (linha.includes(";")) return linha.split(";");
  return linha.split(",");
}

// Lista de contato exportada só com telefone (sem nome) vira uma linha
// com uma coluna só — sem isso, o número ia inteiro pro "Nome" e o campo
// Telefone ficava vazio (Samuel pegou isso ao vivo, importação de leads
// do WhatsApp dele). 8 dígitos é o menor telefone válido no Brasil (fixo
// sem DDD já com o 0 tirado).
function pareceTelefone(texto: string): boolean {
  return texto.replace(/\D/g, "").length >= 8;
}

type LinhaImportacao = {
  nome: string | null;
  telefone: string | null;
  origemLinha: string | null;
  motivoInvalido?: string;
  // Texto original da linha (pra mostrar na conferência quando ela é inválida).
  nomeOriginal?: string;
};

// Nome de verdade: pelo menos 2 caracteres e alguma letra. "/" ou "&" sozinhos não
// são nome (Samuel, 20/11/26: uma barra digitada virava lead "pronto pra importar").
function nomeValido(nome: string): boolean {
  return nome.trim().length >= 2 && /\p{L}/u.test(nome);
}

// Transforma o texto da lista em linhas "nome / telefone / origem". Usada
// tanto na prévia quanto na importação de verdade, pra as duas sempre
// entenderem a lista do mesmo jeito.
function interpretarLinhasImportacao(lista: string): LinhaImportacao[] {
  return lista
    .split("\n")
    .map((linha) => linha.trim())
    .filter(Boolean)
    .map((linha) => {
      const partes = dividirLinhaImportacao(linha)
        .map((parte) => parte.trim())
        .filter(Boolean);
      // Linha com uma coluna só que parece telefone (lista de contato sem
      // nome) — em vez de repetir o número no campo Nome, deixa "Sem nome"
      // escrito ali (Samuel pediu), com o telefone certinho no campo dele.
      const soTelefone = partes.length === 1 && pareceTelefone(partes[0]);
      const nome = soTelefone ? "Sem nome" : (partes[0] ?? null);
      const telefoneDigitado = soTelefone ? partes[0] : partes[1];
      // Código de grupo do WhatsApp (18+ dígitos) não é telefone — linha inválida,
      // não vira lead (Samuel, 20/11/26: grupos entravam como leads do Glauber).
      if (telefoneDigitado && telefoneDigitado.replace(/\D/g, "").length > 15) {
        return {
          nome: null,
          telefone: telefoneDigitado,
          origemLinha: null,
          motivoInvalido: "Código de grupo do WhatsApp (não é um telefone)",
        };
      }
      const telefoneNormalizado = telefoneDigitado ? normalizarTelefone(telefoneDigitado) : null;
      // Samuel (20/11/26): lead SEM telefone (ou com telefone que não é um WhatsApp
      // do Brasil) não entra — não tem como o time falar com ele.
      if (!telefoneNormalizado) {
        return {
          nome: null,
          telefone: null,
          origemLinha: null,
          nomeOriginal: nome ?? undefined,
          motivoInvalido: "Sem telefone — todo lead precisa de um WhatsApp com DDD",
        };
      }
      if (!telefoneValido(telefoneNormalizado)) {
        return {
          nome: null,
          telefone: telefoneNormalizado,
          origemLinha: null,
          nomeOriginal: nome ?? undefined,
          motivoInvalido: "Telefone inválido — precisa ser um WhatsApp do Brasil com DDD",
        };
      }
      // Nome estranho (ex.: só "&") mas o telefone é bom: entra como "Sem nome".
      const nomeFinal = nome && nomeValido(nome) ? nome : "Sem nome";
      return {
        nome: nomeFinal,
        telefone: telefoneNormalizado,
        origemLinha: partes[2] || null,
        nomeOriginal: nome ?? undefined,
      };
    });
}

// Mesmo número escrito de jeitos diferentes (com e sem o 9 extra) tem que
// contar como um só: pra 55 + DDD + número compara DDD + 8 últimos dígitos.
function chaveTelefone(telefone: string): string {
  return telefone.startsWith("55") && telefone.length >= 12
    ? `${telefone.slice(2, 4)}-${telefone.slice(-8)}`
    : telefone;
}

type ExistenteNoCrm = { nome: string; excluido: boolean };

// Pergunta ao banco quais desses telefones já estão na empresa (inclusive
// leads excluídos) — ver migration conferir_telefones_leads.
async function telefonesQueJaExistem(
  supabase: Awaited<ReturnType<typeof createClient>>,
  telefones: string[]
): Promise<Map<string, ExistenteNoCrm>> {
  const existentes = new Map<string, ExistenteNoCrm>();
  const unicos = Array.from(new Set(telefones));
  for (let inicio = 0; inicio < unicos.length; inicio += 500) {
    const { data } = await supabase.rpc("conferir_telefones_leads", {
      p_telefones: unicos.slice(inicio, inicio + 500),
    });
    for (const linha of (data ?? []) as { telefone: string; nome: string; excluido: boolean }[]) {
      const jaTem = existentes.get(chaveTelefone(linha.telefone));
      // Prefere mostrar o lead que NÃO está excluído, se houver os dois.
      if (!jaTem || (jaTem.excluido && !linha.excluido)) {
        existentes.set(chaveTelefone(linha.telefone), { nome: linha.nome, excluido: linha.excluido });
      }
    }
  }
  return existentes;
}

export type ItemPreviaImportacao = {
  nome: string;
  telefone: string | null;
  motivo?: string;
  // Entra, mas o telefone está vazio ou não parece um WhatsApp do Brasil.
  telefoneInvalido?: boolean;
  situacao: "novo" | "ja_existe" | "repetido_na_lista" | "invalido";
  nomeExistente?: string;
  excluido?: boolean;
};

// Prévia da importação: diz, linha por linha, quem vai entrar e quem já
// existe — sem gravar nada (Samuel pediu: ver antes de confirmar).
export async function conferirListaImportacao(
  lista: string
): Promise<{ erro: string | null; itens: ItemPreviaImportacao[] }> {
  const { supabase } = await contextoUsuario();

  const linhas = interpretarLinhasImportacao(lista);
  const telefones = linhas.map((l) => l.telefone).filter((t): t is string => !!t);
  const existentes = await telefonesQueJaExistem(supabase, telefones);

  const vistosNaLista = new Set<string>();
  const itens: ItemPreviaImportacao[] = linhas.map((linha) => {
    if (!linha.nome) {
      return {
        nome: linha.nomeOriginal ?? "(sem nome)",
        telefone: linha.telefone,
        situacao: "invalido",
        motivo: linha.motivoInvalido ?? "Linha sem nome",
      };
    }
    if (linha.telefone) {
      const chave = chaveTelefone(linha.telefone);
      const existente = existentes.get(chave);
      if (existente) {
        return {
          nome: linha.nome,
          telefone: linha.telefone,
          situacao: "ja_existe",
          nomeExistente: existente.nome,
          excluido: existente.excluido,
        };
      }
      if (vistosNaLista.has(chave)) {
        return { nome: linha.nome, telefone: linha.telefone, situacao: "repetido_na_lista" };
      }
      vistosNaLista.add(chave);
    }
    return {
      nome: linha.nome,
      telefone: linha.telefone,
      situacao: "novo",
      telefoneInvalido: !linha.telefone || !telefoneValido(linha.telefone),
    };
  });

  return { erro: null, itens };
}

// Importação em massa — cada linha "Nome, Telefone" vira um lead direto na
// coluna "Leads" (nivel_ordem 0), sem responsável, pronto pra alguém
// reivindicar e começar a abordar. Insere um por um (não em lote só)
// porque precisa contar quantos foram criados/ignorados, pra dar o resumo
// pra quem importou. Quem já existe no CRM (mesmo número, com ou sem o 9
// extra, mesmo excluído) e repetido dentro da própria lista é ignorado.
// Linha que já passou pela checagem de nome (nunca vazio).
type LinhaComNome = LinhaImportacao & { nome: string };

export async function importarLeads(
  _estadoAnterior: ResultadoImportacao,
  formData: FormData
): Promise<ResultadoImportacao> {
  const { supabase, usuario } = await contextoUsuario();

  const lista = String(formData.get("lista") ?? "");
  const origemPadrao =
    String(formData.get("origem") ?? "").trim() || "Prospecção fria";
  const quemIndicou = String(formData.get("quem_indicou") ?? "").trim();

  // Responsável dos leads importados (opcional). Admin escolhe qualquer
  // pessoa da empresa; quem não é admin só pode escolher a si mesmo — qualquer
  // outro valor vira "sem responsável" (fila de novos leads).
  let responsavelId: string | null = String(formData.get("responsavel_id") ?? "").trim() || null;
  if (responsavelId) {
    if (usuario.papel !== "admin") {
      if (responsavelId !== usuario.id) responsavelId = null;
    } else {
      const { data: dessaEmpresa } = await supabase
        .from("usuarios")
        .select("id")
        .eq("id", responsavelId)
        .maybeSingle();
      if (!dessaEmpresa) responsavelId = null;
    }
  }

  const linhas = interpretarLinhasImportacao(lista);
  const existentes = await telefonesQueJaExistem(
    supabase,
    linhas.map((l) => l.telefone).filter((t): t is string => !!t)
  );
  const { data: origensDaEmpresa } = await supabase.from("origens").select("nome");
  const origensExistentes = new Set(
    (origensDaEmpresa ?? []).map((o) => String(o.nome).trim().toLowerCase())
  );

  let criados = 0;
  let duplicados = 0;
  let invalidos = 0;
  let semTelefone = 0;
  const naoImportados: ItemNaoImportado[] = [];
  const semTelefoneNomes: string[] = [];
  const vistosNaLista = new Set<string>();
  const notas: { lead_id: string; conteudo: string }[] = [];
  const fila: { linha: LinhaComNome; origemLinha: string }[] = [];

  for (const linha of linhas) {
    if (!linha.nome) {
      invalidos++;
      naoImportados.push({
        nome: linha.nomeOriginal ?? "(sem nome)",
        telefone: linha.telefone,
        motivo: linha.motivoInvalido ?? "Linha sem nome",
      });
      continue;
    }

    if (linha.telefone) {
      const chave = chaveTelefone(linha.telefone);
      const jaNoCrm = existentes.get(chave);
      if (jaNoCrm || vistosNaLista.has(chave)) {
        duplicados++;
        naoImportados.push({
          nome: linha.nome,
          telefone: linha.telefone,
          motivo: jaNoCrm
            ? `Já existe no CRM${jaNoCrm.nome && jaNoCrm.nome !== linha.nome ? ` (cadastrado como ${jaNoCrm.nome})` : ""}${jaNoCrm.excluido ? " — estava excluído" : ""}`
            : "Repetido dentro da própria lista (entrou só uma vez)",
        });
        continue;
      }
      vistosNaLista.add(chave);
    }

    // A 3ª coluna de uma linha só vale como origem se for uma origem que a
    // empresa JÁ TEM (ou o texto digitado no campo Origem da tela). Antes
    // qualquer coluna extra da planilha virava origem e criava lixo no cadastro.
    const origemLinha =
      linha.origemLinha &&
      !pareceOrigemInvalida(linha.origemLinha) &&
      origensExistentes.has(linha.origemLinha.trim().toLowerCase())
        ? linha.origemLinha.trim()
        : origemPadrao;
    fila.push({ linha: { ...linha, nome: linha.nome }, origemLinha });
  }

  // Grava em blocos de 100 (e não um lead por vez) — uma lista grande demorava
  // tanto que podia estourar o tempo do servidor e parar no meio. Se um bloco
  // falhar (ex.: um telefone repetido no banco), refaz aquele bloco lead por
  // lead, então só o lead com problema fica de fora, com o motivo.
  const registrarFalha = (linha: LinhaComNome, error: { code?: string; message?: string } | null) => {
    if (error?.code === "23505") {
      duplicados++;
      naoImportados.push({
        nome: linha.nome,
        telefone: linha.telefone,
        motivo: "Já existe um lead com esse telefone",
      });
    } else {
      invalidos++;
      naoImportados.push({
        nome: linha.nome,
        telefone: linha.telefone,
        motivo: `Erro ao gravar: ${traduzirErro(error?.message ?? "erro desconhecido")}`,
      });
    }
  };
  const registrarCriado = (linha: LinhaComNome, origemLinha: string, leadId: string) => {
    criados++;
    if (!linha.telefone || !telefoneValido(linha.telefone)) {
      semTelefone++;
      semTelefoneNomes.push(linha.nome);
    }
    if (quemIndicou && origemLinha.toLowerCase().includes("indica")) {
      notas.push({ lead_id: leadId, conteudo: `Indicação — quem indicou: ${quemIndicou}` });
    }
  };
  const montarLinhaBanco = (item: { linha: LinhaComNome; origemLinha: string }) => ({
    org_id: usuario.org_id,
    usuario_id: usuario.id,
    nome: item.linha.nome,
    telefone_e164: item.linha.telefone,
    origem: item.origemLinha,
    quem_indicou: quemIndicou || null,
    nivel_ordem: NIVEL_LEADS,
    responsavel_id: responsavelId,
  });

  const TAMANHO_BLOCO = 100;
  for (let i = 0; i < fila.length; i += TAMANHO_BLOCO) {
    const bloco = fila.slice(i, i + TAMANHO_BLOCO);
    const { data: gravados, error: erroBloco } = await supabase
      .from("leads")
      .insert(bloco.map(montarLinhaBanco))
      .select("id");

    if (!erroBloco && gravados && gravados.length === bloco.length) {
      bloco.forEach((item, j) => registrarCriado(item.linha, item.origemLinha, gravados[j].id));
      continue;
    }

    // O bloco inteiro é desfeito pelo banco quando falha — então aqui nada
    // foi gravado ainda; tenta um por um pra achar quem deu problema.
    for (const item of bloco) {
      const { data: novoLead, error } = await supabase
        .from("leads")
        .insert(montarLinhaBanco(item))
        .select("id")
        .single();
      if (error || !novoLead) {
        registrarFalha(item.linha, error);
        continue;
      }
      registrarCriado(item.linha, item.origemLinha, novoLead.id);
    }
  }

  // Cada origem usada é garantida uma vez só (antes era uma ida ao banco por lead).
  const origensUsadas = new Set(fila.map((item) => item.origemLinha));
  for (const nomeOrigem of origensUsadas) {
    await garantirOrigem(supabase, usuario.org_id, nomeOrigem);
  }

  // Um aviso resumo (e não um por lead) pra quem recebeu os leads — o aviso
  // individual é travado em lote no banco (ver notificar_lead_atribuido).
  if (responsavelId && responsavelId !== usuario.id && criados > 0) {
    await supabase.rpc("avisar_leads_importados", {
      p_responsavel_id: responsavelId,
      p_quantidade: criados,
      p_origem: origemPadrao,
    });
  }

  // Mesma nota que o cadastro de um lead só já grava (criarLead).
  if (notas.length > 0) {
    await supabase.from("interacoes").insert(
      notas.map((nota) => ({
        org_id: usuario.org_id,
        usuario_id: usuario.id,
        lead_id: nota.lead_id,
        tipo: "nota",
        canal: "manual",
        conteudo: nota.conteudo,
        ocorreu_em: new Date().toISOString(),
        origem: "declarado",
      }))
    );
  }

  revalidatePath("/leads");

  return {
    erro: null,
    criados,
    duplicados,
    invalidos,
    total: linhas.length,
    semTelefone,
    naoImportados: naoImportados.slice(0, 300),
    semTelefoneNomes: semTelefoneNomes.slice(0, 300),
    origemUsada: origemPadrao,
    responsavelId,
  };
}

// redirecionar=true (página cheia) volta pra /leads como sempre foi.
// redirecionar=false (dentro do pop-up) não pode fazer isso — a pessoa
// pode estar em qualquer tela; quem atualiza a tela nesse caso é o
// próprio formulário no cliente, chamando recarregar() (ver
// components/editar-lead-form.tsx e components/contexto-lead-modal.tsx).
export async function atualizarLead(
  leadId: string,
  redirecionar: boolean,
  _estadoAnterior: EstadoFormulario,
  formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario } = await contextoUsuario();

  const nome = String(formData.get("nome") ?? "").trim();
  const telefoneDigitado = String(formData.get("telefone") ?? "").trim();
  const telefone = telefoneDigitado ? normalizarTelefone(telefoneDigitado) : null;
  const segundo = lerSegundoWhatsapp(formData, usuario.publico_org);
  if (segundo.erro) return { erro: segundo.erro };
  const email = String(formData.get("email") ?? "").trim() || null;
  const documento = String(formData.get("documento") ?? "").trim() || null;
  const instagram = String(formData.get("instagram") ?? "").trim() || null;
  const origem = String(formData.get("origem") ?? "").trim() || null;
  const imovelId = String(formData.get("imovel_id") ?? "").trim() || null;
  const quemIndicou = String(formData.get("quem_indicou") ?? "").trim();
  const criterioProblema =
    String(formData.get("criterio_problema") ?? "").trim() || null;
  const criterioUrgencia = String(
    formData.get("criterio_urgencia") ?? "desconhecida"
  );
  const criterioCapacidade = String(
    formData.get("criterio_capacidade") ?? "desconhecida"
  );
  const novoNivel = Number(formData.get("nivel_ordem"));
  const reuniaoData = String(formData.get("reuniao_data") ?? "").trim() || null;
  // Samuel (19/11/26): só admin pode escolher a "data em que foi marcada" (pra
  // registrar reunião antiga). SDR/vendedor: é sempre AGORA — mesmo que alguém
  // force o campo, o servidor ignora. Evita a métrica "marcadas hoje" errada.
  const reuniaoMarcadaEm =
    usuario.papel === "admin" ? String(formData.get("marcada_em") ?? "").trim() || null : null;
  const closerId = String(formData.get("closer_id") ?? "").trim() || null;
  const motivoBaseForm = String(formData.get("motivo_base") ?? "").trim() || null;
  const motivoBaseDetalheForm = String(formData.get("motivo_base_detalhe") ?? "").trim() || null;
  const motivoRepescagemFuturaForm =
    String(formData.get("motivo_repescagem_futura") ?? "").trim() || null;
  const reuniaoAconteceuForm = String(formData.get("reuniao_aconteceu") ?? "").trim();
  const tevePropostaForm = String(formData.get("teve_proposta") ?? "").trim();
  const leadQualificadoForm = String(formData.get("lead_qualificado") ?? "").trim();
  const reuniaoAnteriorSumiuForm = String(formData.get("reuniao_anterior_sumiu") ?? "").trim();
  // Só faz sentido em Oportunidades (nível 6) — fora dele, fica sempre false.
  const oportunidadeFutura =
    novoNivel === NIVEL_REUNIAO_FEITA && formData.get("oportunidade_futura") === "on";

  if (!nome) {
    return { erro: "Nome é obrigatório" };
  }

  const { data: leadAtual, error: erroAtual } = await supabase
    .from("leads")
    .select("nivel_ordem, responsavel_id, motivo_base, proposta_valor, instagram, foto_url, quem_indicou, status")
    .eq("id", leadId)
    .single();

  if (erroAtual || !leadAtual) {
    return { erro: "Lead não encontrado" };
  }

  if (
    usuario.papel !== "admin" &&
    leadAtual.responsavel_id !== usuario.id &&
    !(await souCloserAtivo(supabase, leadId, usuario.id)) &&
    !(await souGerenteDe(supabase, usuario.id, leadAtual.responsavel_id))
  ) {
    return { erro: ERRO_SEM_PERMISSAO };
  }

  // Gerente (Samuel, 03/12/26): passa o lead pra outro corretor, mas só da equipe dele.
  const gerenteDoLead =
    usuario.papel !== "admin" && leadAtual.responsavel_id !== usuario.id
      ? await souGerenteDe(supabase, usuario.id, leadAtual.responsavel_id)
      : false;

  // Só admin pode trocar quem é o responsável; o "dono" do lead mantém o
  // valor atual (o formulário nem mostra o campo editável pra ele).
  // Se o admin não mexeu no campo (o valor enviado é igual ao que o formulário
  // mostrou ao abrir), mantém o responsável que está salvo AGORA — assim um
  // formulário aberto antes de "Passar pra outro SDR" não devolve o lead.
  const responsavelDoForm = String(formData.get("responsavel_id") ?? "").trim() || null;
  const responsavelQueOFormMostrou = formData.has("responsavel_inicial")
    ? String(formData.get("responsavel_inicial") ?? "").trim() || null
    : undefined;
  const responsavelId =
    usuario.papel === "admin" || gerenteDoLead
      ? responsavelQueOFormMostrou !== undefined && responsavelDoForm === responsavelQueOFormMostrou
        ? leadAtual.responsavel_id
        : responsavelDoForm
      : leadAtual.responsavel_id;
  if (gerenteDoLead && responsavelId !== leadAtual.responsavel_id) {
    const idsEquipe = await idsDaEquipeDoGerente(supabase, usuario.id);
    if (!responsavelId || !idsEquipe.includes(responsavelId)) {
      return { erro: "Você só pode passar o lead para um corretor da sua equipe." };
    }
  }

  const nivelMudou = novoNivel !== leadAtual.nivel_ordem;
  // Banker (consórcio) não tem reunião: níveis 4 e 7 são "Proposta iniciada"
  // e "Aguardando assinatura", sem data, sem closer, sem travas de reunião.
  const semReunioes = semReuniaoNoFunil(usuario.publico_org_completo);
  const gondolas = funilGondolas(usuario.publico_org_completo);

  // Inove Gôndolas não tem Oportunidades / Repescagem futura (Samuel, 04/11/26).
  if (gondolas && (oportunidadeFutura || (nivelMudou && (novoNivel === 5 || novoNivel === 6 || novoNivel === 8)))) {
    return { erro: "Esse nível não existe nesse funil." };
  }

  // Nenhuma reunião pode ficar marcada sem os 3 critérios de qualificação
  // preenchidos (regra do CLAUDE.md) — vale sempre que o nível FINAL é
  // "Reunião marcada", não só na hora de entrar nele. Sem isso, um lead
  // que já estava marcado conseguia salvar de novo com o perfil vazio
  // (Samuel pegou isso ao vivo). Só o e-mail pode ficar faltando — esse
  // não trava o salvamento, só impede a sincronização com o Google
  // Agenda (ver mais abaixo).
  // Venda já fechada (Samuel, 23/10/26): o lead continua parado no nível de
  // "Reunião marcada" onde estava, mas não está marcando reunião nenhuma —
  // só corrigindo dado da venda. Não cobra os 3 critérios aqui.
  if (!semReunioes && novoNivel === NIVEL_REUNIAO_MARCADA && leadAtual.status !== "vendido") {
    const faltando: string[] = [];
    if (!criterioProblema) faltando.push("o perfil do lead");
    if (criterioUrgencia === "desconhecida") faltando.push("se tem urgência");
    if (criterioCapacidade === "desconhecida") faltando.push("se consegue pagar");

    if (faltando.length > 0) {
      return {
        erro: `Antes de marcar a ${reuniao(usuario.publico_org)}, preencha: ${faltando.join(", ")}.`,
      };
    }
  }

  // Igual à reunião: ninguém move pra Base sem dizer o motivo — precisa pra
  // separar certo nas colunas de "por que não virou venda".
  // Pra Base só pelo botão "Base de leads" (pede motivo E o dia do próximo
  // contato) — o menu Nível do card não oferece mais Base (Samuel pediu).
  if (nivelMudou && novoNivel === NIVEL_BASE) {
    return {
      erro: 'Pra mandar um lead pra Base, arraste o card até o botão "Base de leads" — ele pede o motivo e o dia do próximo contato.',
    };
  }

  // Mesma ideia pra "Repescagem futura de ICP" — vale sempre que o lead
  // está marcado assim (não só ao entrar), igual a trava dos critérios de
  // qualificação, pra não ficar sem motivo depois de salvar de novo sem
  // preencher.
  if (oportunidadeFutura && !motivoRepescagemFuturaForm) {
    return {
      erro: "Escreva o motivo pelo qual esse lead está indo pra Repescagem futura de ICP.",
    };
  }

  // "Desqualificado" exige dizer por quê — sem isso, a coluna vira um
  // monte de lead sem perfil nenhum registrado, e ninguém sabe depois o
  // que exatamente tirou esse lead do perfil ideal (Samuel pediu que
  // fosse obrigatório).
  if (
    nivelMudou &&
    novoNivel === NIVEL_BASE &&
    motivoBaseForm === "desqualificado" &&
    !motivoBaseDetalheForm
  ) {
    return {
      erro: 'Descreva por que esse lead está desqualificado antes de mover pra "Base".',
    };
  }

  // No Show só existe se teve reunião marcada antes — sem isso não tem o
  // que sincronizar em `reunioes` e a taxa de no-show fica sempre zerada,
  // mesmo com lead "parado" ali na coluna (Samuel pediu essa trava).
  if (
    nivelMudou &&
    novoNivel === NIVEL_NO_SHOW &&
    leadAtual.nivel_ordem !== NIVEL_REUNIAO_MARCADA
  ) {
    return {
      erro: `Só dá pra marcar "No-show" a partir de "${Reuniao(usuario.publico_org)} marcada" — esse lead nunca teve uma marcada.`,
    };
  }

  // Mesma trava do No Show: Reagendamento só existe se veio de "Reunião
  // marcada" — é a pessoa avisando antes que ia precisar remarcar.
  if (
    nivelMudou &&
    novoNivel === NIVEL_REAGENDAMENTO &&
    leadAtual.nivel_ordem !== NIVEL_REUNIAO_MARCADA
  ) {
    return {
      erro: `Só dá pra marcar "Precisa reagendar" a partir de "${Reuniao(usuario.publico_org)} marcada" — esse lead nunca teve uma marcada.`,
    };
  }

  // Novos Leads → Sem conversa → Em qualificação → Topou reunião é uma
  // progressão de mão única: uma vez num desses níveis, não existe voltar
  // pra um de antes — não importa se já teve reunião ou não (Samuel foi
  // enfático: não tem lógica nenhuma, ex. quem já "Topou reunião"
  // claramente já teve conversa). Mesma trava do menu (ver
  // nivelDeveApareceNoMenu em lib/niveis.ts), agora no servidor pra não
  // dar pra burlar.
  if (nivelMudou && bloqueiaVoltarNoFunil(novoNivel, leadAtual.nivel_ordem, usuario.publico_org_completo)) {
    return {
      erro: "Esse lead já avançou — não dá pra voltar pra um nível de antes.",
    };
  }

  // Follow após reunião e Oportunidades só existem pra quem já teve uma
  // reunião de verdade em algum momento — sem essa trava dava pra pular
  // direto de "Novos Leads" pra lá (Samuel pegou isso ao vivo, testando).
  // Mesma trava do menu (ver nivelDeveApareceNoMenu em lib/niveis.ts),
  // agora no servidor pra não dar pra burlar. EXCETO "Repescagem futura de
  // ICP" (oportunidadeFutura) — essa sempre pode, de qualquer nível, sem
  // reunião nenhuma (ver comentário em ORDEM_OPORTUNIDADE_FUTURA,
  // lib/niveis.ts) — o servidor não tinha essa exceção (só o menu tinha),
  // por isso travava mesmo o menu deixando escolher (Samuel pegou isso ao
  // vivo com o lead "Norton").
  if (
    !semReunioes &&
    nivelMudou &&
    (novoNivel === NIVEL_FOLLOW_POS_REUNIAO ||
      (novoNivel === NIVEL_REUNIAO_FEITA && !oportunidadeFutura && !ehImobiliario(usuario.publico_org)))
  ) {
    const { count: totalReunioes } = await supabase
      .from("reunioes")
      .select("id", { count: "exact", head: true })
      .eq("lead_id", leadId);

    if (!totalReunioes) {
      return {
        erro: `Esse lead nunca teve uma ${reuniao(usuario.publico_org)} registrada — não dá pra pular direto pra "${novoNivel === NIVEL_FOLLOW_POS_REUNIAO ? "Follow após reunião" : "Oportunidades"}".`,
      };
    }
  }

  // "Fiz proposta e não comprou" só faz sentido se a proposta e o perfil
  // do lead já estiverem registrados — senão fica um lead na Base sem
  // nenhum contexto de por que não fechou.
  if (
    nivelMudou &&
    novoNivel === NIVEL_BASE &&
    motivoBaseForm === "proposta_nao_comprou"
  ) {
    const faltando: string[] = [];
    if (!semReunioes && !criterioProblema) faltando.push("o perfil do lead");
    if (!semReunioes && leadAtual.proposta_valor == null) {
      faltando.push("a proposta (registre acima antes de mover)");
    }

    if (faltando.length > 0) {
      return {
        erro: `Antes de mover pra Base como "Fiz proposta e não comprou", preencha: ${faltando.join(", ")}.`,
      };
    }
  }

  // Saindo de "Reunião marcada" pra "Follow após reunião" ou
  // "Oportunidades": só faz sentido se a reunião realmente aconteceu.
  // "Não" cancela o movimento inteiro — o lead continua em "Reunião
  // marcada" (mesma regra do drag-and-drop no Kanban); só "Sim" deixa
  // seguir. Sem isso a taxa de comparecimento contava reunião que nunca
  // rolou. EXCETO Repescagem futura de ICP (oportunidadeFutura) — pode ir
  // pra lá mesmo com "Não" (mesma exceção de sempre: não exige reunião
  // nenhuma). A reunião em si ainda fica registrada como não realizada
  // (ver sincronizarReuniao logo abaixo, que lê reuniaoAconteceuForm), só
  // não trava o lead de mudar de nível. Samuel pegou isso ao vivo: reunião
  // marcada, não aconteceu, e não dava pra mandar pra Repescagem futura.
  if (
    !semReunioes &&
    nivelMudou &&
    leadAtual.nivel_ordem === NIVEL_REUNIAO_MARCADA &&
    (novoNivel === NIVEL_FOLLOW_POS_REUNIAO || novoNivel === NIVEL_REUNIAO_FEITA)
  ) {
    if (reuniaoAconteceuForm !== "sim" && reuniaoAconteceuForm !== "nao") {
      return { erro: `Confirme se essa ${reuniao(usuario.publico_org)} realmente aconteceu.` };
    }
    if (reuniaoAconteceuForm === "nao" && !oportunidadeFutura) {
      return {
        erro: `Como a ${reuniao(usuario.publico_org)} não aconteceu, o lead continua em "${Reuniao(usuario.publico_org)} marcada". Mova pra "No-show" ou "Precisa reagendar" se for o caso.`,
      };
    }

    // Disse que teve proposta mas não preencheu — trava o movimento
    // inteiro igual o "Não" acima, o lead continua em "Reunião marcada"
    // até a proposta ser registrada no card ao lado (Samuel pediu essa
    // trava pra ninguém esquecer de registrar).
    if (tevePropostaForm === "sim" && leadAtual.proposta_valor == null) {
      const nomeDestino =
        novoNivel === NIVEL_FOLLOW_POS_REUNIAO ? "Follow após reunião" : "Oportunidades";
      return {
        erro: `Você disse que teve proposta — registre o valor no card de Proposta (menu lateral) antes de mover pra "${nomeDestino}".`,
      };
    }
  }

  const motivoBase = novoNivel === NIVEL_BASE ? motivoBaseForm ?? leadAtual.motivo_base : null;
  const motivoBaseDetalhe = motivoBase === "desqualificado" ? motivoBaseDetalheForm : null;

  let transferirParaCloserId: string | null | undefined;
  if (nivelMudou) {
    const resultadoSincronizacao = await sincronizarReuniao(supabase, {
      orgId: usuario.org_id,
      usuarioId: usuario.id,
      leadId,
      deOrdem: leadAtual.nivel_ordem,
      paraOrdem: novoNivel,
      agendadaPara: reuniaoData,
      marcadaEm: reuniaoMarcadaEm,
      closerId,
      reuniaoAconteceu: reuniaoAconteceuForm === "sim",
      reuniaoQualificada:
        reuniaoAconteceuForm === "sim" && tevePropostaForm === "nao" && leadQualificadoForm === "nao"
          ? false
          : undefined,
      reuniaoAnteriorSumiu:
        reuniaoAnteriorSumiuForm === "sim"
          ? true
          : reuniaoAnteriorSumiuForm === "nao"
            ? false
            : undefined,
      publicoOrg: usuario.publico_org,
      querFutura: oportunidadeFutura,
      semReunioes,
    });
    if (resultadoSincronizacao.erro) {
      return { erro: resultadoSincronizacao.erro };
    }
    transferirParaCloserId = resultadoSincronizacao.transferirParaCloserId;
    // Inove Gôndolas: ao enviar pro Elton, ele vira o responsável (feito por
    // último, depois de salvar tudo — mesma ordem da transferência de closer).
    if (gondolas && novoNivel === NIVEL_ENVIADO_AO_CLOSER) {
      transferirParaCloserId = await buscarCloserDaOrg(supabase, usuario.org_id);
    }
  } else if (
    !semReunioes &&
    novoNivel === NIVEL_REUNIAO_MARCADA &&
    leadAtual.nivel_ordem === NIVEL_REUNIAO_MARCADA
  ) {
    // Lead já estava em "Reunião marcada" (não mudou de nível agora) —
    // o campo de Closer só aparece na hora da transição por padrão, então
    // isso aqui é o que permite definir/trocar o closer depois que a
    // reunião já foi marcada (ver bloco novo em editar-lead-form.tsx).
    const { error: erroCloser } = await supabase
      .from("reunioes")
      .update({ closer_id: closerId })
      .eq("lead_id", leadId)
      .eq("status", "marcada");
    if (erroCloser) {
      return { erro: erroCloser.message };
    }
  }

  const { error } = await supabase
    .from("leads")
    .update({
      nome,
      telefone_e164: telefone,
      ...(segundo.enviado ? { telefone2_e164: segundo.telefone, telefone2_nome: segundo.nome } : {}),
      email,
      documento,
      instagram,
      origem,
      quem_indicou: quemIndicou || null,
      imovel_id: imovelId,
      criterio_problema: criterioProblema,
      criterio_urgencia: criterioUrgencia,
      criterio_capacidade: criterioCapacidade,
      nivel_ordem: novoNivel,
      oportunidade_futura: oportunidadeFutura,
      motivo_repescagem_futura: oportunidadeFutura ? motivoRepescagemFuturaForm : null,
      motivo_base: motivoBase,
      ...(motivoBase === "desqualificado" ? { motivo_base_detalhe: motivoBaseDetalhe } : {}),
      // Quando a reunião realizada tem Closer definido, o responsável
      // final é transferido depois (ver bloco após o histórico) — não
      // sobrescreve aqui com o valor antigo do formulário.
      ...(transferirParaCloserId ? {} : { responsavel_id: responsavelId }),
      // Mudar de nível NÃO apaga mais o "próximo contato" (Samuel pediu
      // que o lembrete sobrevivesse à movimentação — só registrar
      // nota/ligação ou cancelar manualmente é que cumpre ele de verdade).
      ...(nivelMudou ? { entrou_nivel_em: new Date().toISOString() } : {}),
      // Proposta de consórcio (Banker): só grava quando o bloco da proposta
      // estava na tela (senão o formulário nem manda esses campos, e apagaria
      // o que já estava salvo).
      ...(semReunioes && formData.get("prop_consorcio_presente") === "1"
        ? { proposta_consorcio: lerPropostaConsorcioDoForm(formData) }
        : {}),
    })
    .eq("id", leadId);

  if (error) {
    return { erro: mensagemAmigavel(error.code, error.message) };
  }

  await garantirOrigem(supabase, usuario.org_id, origem);

  // Origem "Indicação" (qualquer variante) + campo preenchido: grava quem
  // indicou direto nas notas do lead, pra não perder esse contexto solto
  // numa conversa por fora. Só registra nota quando o nome muda de
  // verdade — antes o campo nunca lia de volta o que já tinha sido salvo
  // (sempre abria vazio, Samuel pegou isso ao vivo), então cada vez que a
  // pessoa reabria e salvava de novo, digitava o mesmo nome e isso
  // duplicava a nota na linha do tempo.
  if (
    origem &&
    origem.toLowerCase().includes("indica") &&
    quemIndicou &&
    quemIndicou !== (leadAtual.quem_indicou ?? "")
  ) {
    await supabase.from("interacoes").insert({
      org_id: usuario.org_id,
      usuario_id: usuario.id,
      lead_id: leadId,
      tipo: "nota",
      canal: "manual",
      conteudo: `Indicação — quem indicou: ${quemIndicou}`,
      ocorreu_em: new Date().toISOString(),
      origem: "declarado",
    });
  }

  if (nivelMudou) {
    const { error: erroHistorico } = await supabase
      .from("nivel_historico")
      .insert({
        org_id: usuario.org_id,
        lead_id: leadId,
        de_ordem: leadAtual.nivel_ordem,
        para_ordem: novoNivel,
        motivo: "Editado manualmente no painel",
        automatico: false,
        usuario_id: usuario.id,
      });

    if (erroHistorico) {
      return { erro: erroHistorico.message };
    }
  }

  // Só transfere o lead pro Closer por último, depois de já ter salvo
  // tudo que precisava salvar como o dono atual — ver comentário em
  // sincronizarReuniao sobre por que a ordem importa.
  if (transferirParaCloserId) {
    const { error: erroTransferencia } = await supabase.rpc("transferir_lead_para_closer", {
      p_lead_id: leadId,
      p_closer_id: transferirParaCloserId,
    });
    if (erroTransferencia) {
      return { erro: erroTransferencia.message };
    }
  }

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);

  // Samuel pediu pra unir os dois botões: assim que o lead está em
  // "Reunião marcada" com e-mail preenchido, "Salvar alterações" já
  // salva no Google Agenda também, sem precisar de um segundo clique
  // separado. Os 3 critérios não precisam ser checados de novo aqui —
  // a trava lá em cima já garante que estão preenchidos sempre que o
  // nível é "Reunião marcada"; só o e-mail é opcional. Best-effort — se
  // a Google Agenda falhar aqui, não trava o salvamento do lead (que já
  // foi feito com sucesso).
  if (!semReunioes && novoNivel === NIVEL_REUNIAO_MARCADA && email) {
    const { data: reuniaoAtiva } = await supabase
      .from("reunioes")
      .select("id")
      .eq("lead_id", leadId)
      .eq("status", "marcada")
      .maybeSingle();

    if (reuniaoAtiva) {
      await salvarReuniaoNoGoogleAgenda(reuniaoAtiva.id).catch(() => null);
    }
  }

  // Busca automática de foto do Instagram DESATIVADA — a API gratuita
  // (RapidAPI) se mostrou instável demais em teste real (falhava até pra
  // contas que já tinham funcionado antes). A função buscarFotoInstagram
  // continua existindo, só não é mais chamada automaticamente aqui.

  if (!redirecionar) {
    return { erro: null };
  }

  redirect("/leads");
}

// Retorna a mensagem de erro (string) em vez de lançar exceção — uma
// exceção lançada direto de uma Server Action chamada assim (fora de
// useActionState) é escondida pelo Next.js em produção, virando um
// "Minified React error #441" genérico e inútil pra quem está usando o
// sistema. Devolvendo a mensagem como valor normal, o Next não mexe nela e
// o alerta em kanban-board.tsx mostra o motivo certinho pra pessoa.
// Dia do próximo contato ao mandar lead pra Base (obrigatório): "AAAA-MM-DD",
// tem que ser de amanhã em diante (horário de Brasília). O lead volta pra
// Novos Leads sozinho às 7h desse dia (ver devolver_leads_da_base no banco).
function validarDiaProximoContatoBase(dia?: string): { erro: string } | { iso: string } {
  if (!dia || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) {
    return { erro: "Informe o dia do próximo contato com esse lead." };
  }
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  if (dia <= hoje) {
    return { erro: "O dia do próximo contato tem que ser de amanhã em diante." };
  }
  const data = new Date(`${dia}T07:00:00-03:00`);
  if (Number.isNaN(data.getTime())) {
    return { erro: "Dia do próximo contato inválido." };
  }
  return { iso: data.toISOString() };
}

export async function moverLeadNivel(
  leadId: string,
  novoNivel: number,
  agendadaPara?: string | null,
  reuniaoAconteceu?: boolean,
  // Resposta da pergunta "teve proposta?" no Kanban (arrastar o card) —
  // mesma trava de atualizarLead: se disse "sim" mas a proposta ainda não
  // foi registrada, o lead não sai de "Reunião marcada" (Samuel pediu).
  tevePropostaConfirmada?: boolean,
  // Só usado indo pra Base (nível 9) — o "Mover para..." do celular pede
  // isso num miniformulário próprio, sem abrir o card inteiro (mesma
  // trava obrigatória de atualizarLead).
  motivoBase?: string,
  motivoBaseDetalhe?: string,
  // Só usado indo pra "Repescagem futura de ICP" — mesma trava obrigatória
  // de atualizarLead, coletada antes de arrastar (ver perguntarTexto em
  // kanban-board.tsx), já que o card não abre nesse fluxo.
  motivoRepescagemFutura?: string,
  // Só usado indo pra Base (nível 9): dia do próximo contato, obrigatório.
  proximoContatoBase?: string,
  // Resposta de "o lead era qualificado?" no Kanban (só serviço/mentoria,
  // só quando a reunião aconteceu sem proposta). false = não qualificado.
  leadQualificado?: boolean
): Promise<string | null> {
  const { supabase, usuario } = await contextoUsuario();

  const { data: leadAtual, error: erroAtual } = await supabase
    .from("leads")
    .select("nivel_ordem, responsavel_id, oportunidade_futura, proposta_valor")
    .eq("id", leadId)
    .single();

  if (erroAtual || !leadAtual) {
    return "Lead não encontrado";
  }

  if (
    usuario.papel !== "admin" &&
    leadAtual.responsavel_id !== usuario.id &&
    !(await souCloserAtivo(supabase, leadId, usuario.id)) &&
    !(await souGerenteDe(supabase, usuario.id, leadAtual.responsavel_id))
  ) {
    return ERRO_SEM_PERMISSAO;
  }

  // "Oportunidades futuras" é uma coluna sintética (divisão visual dentro
  // do nível 8, não um nível de verdade) — arrastar pra ela só liga a
  // marcação `oportunidade_futura`, o nivel_ordem continua 8.
  const querFutura = novoNivel === ORDEM_OPORTUNIDADE_FUTURA;
  const nivelReal = querFutura ? NIVEL_REUNIAO_FEITA : novoNivel;
  const semReunioes = semReuniaoNoFunil(usuario.publico_org_completo);
  const gondolas = funilGondolas(usuario.publico_org_completo);

  // Funil sem reunião (consórcio e Inove Gôndolas) só tem os níveis 0-4, 7 e 9
  // (+ Repescagem futura, que a Inove também não tem).
  if (
    semReunioes &&
    ((!querFutura && (nivelReal === 5 || nivelReal === 6 || nivelReal === 8)) || (gondolas && querFutura))
  ) {
    return "Esse nível não existe nesse funil.";
  }

  if (leadAtual.nivel_ordem === nivelReal && leadAtual.oportunidade_futura === querFutura) {
    return null;
  }

  // No Show e Reagendamento só existem se teve reunião marcada antes —
  // mesma trava de atualizarLead, pra não deixar arrastar o card direto de
  // qualquer coluna e ficar sem reunião pra sincronizar (Samuel pediu essa
  // regra pro No Show, e ela vale igualzinho pro Reagendamento). Ir de um
  // pro outro diretamente (No Show ⇄ Reagendamento) é permitido — o lead
  // já veio de "Reunião marcada" antes, só corrigindo qual dos dois é.
  if (
    (nivelReal === NIVEL_NO_SHOW || nivelReal === NIVEL_REAGENDAMENTO) &&
    leadAtual.nivel_ordem !== NIVEL_REUNIAO_MARCADA &&
    leadAtual.nivel_ordem !== NIVEL_NO_SHOW &&
    leadAtual.nivel_ordem !== NIVEL_REAGENDAMENTO
  ) {
    const nomeNivel = nivelReal === NIVEL_NO_SHOW ? "No-show" : "Precisa reagendar";
    return `Só dá pra marcar "${nomeNivel}" a partir de "${Reuniao(usuario.publico_org)} marcada" — esse lead nunca teve uma marcada.`;
  }

  if (
    leadAtual.nivel_ordem === NIVEL_REUNIAO_MARCADA &&
    (nivelReal === NIVEL_FOLLOW_POS_REUNIAO || nivelReal === NIVEL_REUNIAO_FEITA) &&
    tevePropostaConfirmada &&
    leadAtual.proposta_valor == null
  ) {
    return `Você disse que teve proposta — registre o valor no card de Proposta antes de mover esse lead.`;
  }

  // Mesma trava de atualizarLead: Novos Leads → Sem conversa → Em
  // qualificação → Topou reunião é mão única, não dá pra arrastar de
  // volta pra um nível de antes.
  if (bloqueiaVoltarNoFunil(nivelReal, leadAtual.nivel_ordem, usuario.publico_org_completo)) {
    return "Esse lead já avançou — não dá pra voltar pra um nível de antes.";
  }

  // Igual atualizarLead: ninguém move pra Base sem dizer o motivo — sem
  // essa trava dava pra mover sem querer (foi o que aconteceu com o
  // Samuel testando o "Mover para..." do celular).
  if (nivelReal === NIVEL_BASE && !motivoBase) {
    return "Escolha o motivo pelo qual esse lead está indo pra Base.";
  }

  if (nivelReal === NIVEL_BASE && motivoBase === "desqualificado" && !motivoBaseDetalhe) {
    return 'Descreva por que esse lead está desqualificado antes de mover pra "Base".';
  }

  let voltarDaBaseEm: string | null = null;
  if (nivelReal === NIVEL_BASE) {
    const dia = validarDiaProximoContatoBase(proximoContatoBase);
    if ("erro" in dia) return dia.erro;
    voltarDaBaseEm = dia.iso;
  }

  // Igual atualizarLead: ninguém move pra "Repescagem futura de ICP" sem
  // dizer o motivo — sem essa trava dava pra arrastar o card sem querer
  // e ficar sem registro nenhum do porquê (foi o que aconteceu com o
  // Jackson Trindade, Samuel pegou isso ao vivo).
  if (querFutura && !motivoRepescagemFutura) {
    return "Escreva o motivo pelo qual esse lead está indo pra Repescagem futura de ICP.";
  }

  const { erro: erroReuniao, transferirParaCloserId: closerDaReuniao } = await sincronizarReuniao(supabase, {
    orgId: usuario.org_id,
    usuarioId: usuario.id,
    leadId,
    deOrdem: leadAtual.nivel_ordem,
    paraOrdem: nivelReal,
    agendadaPara,
    reuniaoAconteceu,
    reuniaoQualificada: leadQualificado === false ? false : undefined,
    publicoOrg: usuario.publico_org,
    querFutura,
    semReunioes,
  });
  if (erroReuniao) {
    return erroReuniao;
  }

  // Inove Gôndolas: ao enviar pro Elton (nível 3), ele vira o responsável.
  // Feito por último, igual a transferência de closer logo abaixo.
  const transferirParaCloserId =
    gondolas && nivelReal === NIVEL_ENVIADO_AO_CLOSER && leadAtual.nivel_ordem !== NIVEL_ENVIADO_AO_CLOSER
      ? await buscarCloserDaOrg(supabase, usuario.org_id)
      : closerDaReuniao;

  const { error } = await supabase
    .from("leads")
    .update({
      nivel_ordem: nivelReal,
      oportunidade_futura: querFutura,
      motivo_repescagem_futura: querFutura ? motivoRepescagemFutura : null,
      entrou_nivel_em: new Date().toISOString(),
      ...(nivelReal === NIVEL_BASE
        ? {
            motivo_base: motivoBase,
            motivo_base_detalhe: motivoBaseDetalhe ?? null,
            voltar_da_base_em: voltarDaBaseEm,
          }
        : {}),
    })
    .eq("id", leadId);

  if (error) {
    return mensagemAmigavel(error.code, error.message);
  }

  // Samuel (03/12/26): arrastar o lead pra outra coluna tem que tirar ele do
  // "atrasado". O "Xd parado" já some sozinho (entrou_nivel_em acabou de ser
  // atualizado), mas o "Contato atrasado" continuava vermelho porque a data do
  // próximo contato ficava vencida. Mexer no lead cumpre o lembrete — igual
  // registrar nota ou ligação. Só limpa se já venceu; contato marcado pra
  // frente continua valendo.
  await supabase
    .from("leads")
    .update({ proximo_follow_em: null })
    .eq("id", leadId)
    .lt("proximo_follow_em", new Date().toISOString());

  const { error: erroHistorico } = await supabase.from("nivel_historico").insert({
    org_id: usuario.org_id,
    lead_id: leadId,
    de_ordem: leadAtual.nivel_ordem,
    para_ordem: nivelReal,
    motivo: "Arrastado no Kanban",
    automatico: false,
    usuario_id: usuario.id,
  });

  if (erroHistorico) {
    return erroHistorico.message;
  }

  // Só transfere o lead pro Closer por último, depois de já ter salvo
  // tudo que precisava salvar como o dono atual — ver comentário em
  // sincronizarReuniao sobre por que a ordem importa.
  if (transferirParaCloserId) {
    const { error: erroTransferencia } = await supabase.rpc("transferir_lead_para_closer", {
      p_lead_id: leadId,
      p_closer_id: transferirParaCloserId,
    });
    if (erroTransferencia) {
      return erroTransferencia.message;
    }
  }

  revalidatePath("/leads");
  revalidatePath("/reunioes");
  revalidatePath("/farming");
  revalidatePath(`/leads/${leadId}`);
  return null;
}

export async function reativarLead(
  leadId: string,
  novoNivel: number,
  // Só admin escolhe o responsável na reativação — mesma regra de sempre
  // (ver ResponsavelSelect em editar-lead-form.tsx). Pra quem não é
  // admin, esse valor é ignorado e o responsável não muda.
  novoResponsavelId?: string | null,
  // Só usados quando novoNivel é "Reunião marcada" — reativar direto pra
  // lá exige data (a reunião nasce junto, ver sincronizarReuniao). Só o
  // botão de dentro do card oferece essa opção (o botão rápido do
  // Kanban/Base não tem espaço pra perguntar isso).
  agendadaPara?: string,
  closerId?: string | null
): Promise<string | null> {
  const { supabase, usuario } = await contextoUsuario();

  const reativandoParaReuniao = novoNivel === NIVEL_REUNIAO_MARCADA;
  if (!niveisReativacaoDaOrg(usuario.publico_org_completo).includes(novoNivel) && !reativandoParaReuniao) {
    return "Nível inválido pra reativação.";
  }

  const { data: leadAtual, error: erroAtual } = await supabase
    .from("leads")
    .select(
      "nivel_ordem, responsavel_id, oportunidade_futura, criterio_problema, criterio_urgencia, criterio_capacidade"
    )
    .eq("id", leadId)
    .single();

  if (erroAtual || !leadAtual) {
    return "Lead não encontrado";
  }

  if (
    usuario.papel !== "admin" &&
    leadAtual.responsavel_id !== usuario.id &&
    !(await souCloserAtivo(supabase, leadId, usuario.id)) &&
    !(await souGerenteDe(supabase, usuario.id, leadAtual.responsavel_id))
  ) {
    return ERRO_SEM_PERMISSAO;
  }

  // Nenhuma reunião pode ficar marcada sem os 3 critérios preenchidos
  // (mesma trava de atualizarLead) — reativar pulando essa checagem
  // deixaria entrar em "Reunião marcada" sem perfil/urgência/capacidade.
  if (reativandoParaReuniao) {
    const faltando: string[] = [];
    if (!leadAtual.criterio_problema) faltando.push("o perfil do lead");
    if (leadAtual.criterio_urgencia === "desconhecida") faltando.push("se tem urgência");
    if (leadAtual.criterio_capacidade === "desconhecida") faltando.push("se consegue pagar");
    if (faltando.length > 0) {
      return `Antes de reativar pra ${reuniao(usuario.publico_org)} marcada, preencha no card: ${faltando.join(", ")}.`;
    }

    const resultadoSincronizacao = await sincronizarReuniao(supabase, {
      orgId: usuario.org_id,
      usuarioId: usuario.id,
      leadId,
      deOrdem: leadAtual.nivel_ordem,
      paraOrdem: novoNivel,
      agendadaPara,
      marcadaEm: new Date().toISOString(),
      closerId,
      publicoOrg: usuario.publico_org,
    });
    if (resultadoSincronizacao.erro) {
      return resultadoSincronizacao.erro;
    }
  }

  // Reativar de "Repescagem futura de ICP" usa o mesmo botão e a mesma
  // trava de Base, mas o card em Pré-vendas precisa dizer de onde veio —
  // Samuel foi explícito que os dois textos são diferentes.
  const origem = leadAtual.nivel_ordem === NIVEL_BASE ? "base" : "repescagem_icp";

  const { error } = await supabase
    .from("leads")
    .update({
      nivel_ordem: novoNivel,
      motivo_base: null,
      motivo_base_detalhe: null,
      oportunidade_futura: false,
      entrou_nivel_em: new Date().toISOString(),
      // Fica marcado pra sempre — Samuel quer isso visível direto no
      // card, não só escondido na linha do tempo do lead.
      reativado_da_base_em: new Date().toISOString(),
      reativado_origem: origem,
      // Reativou na mão antes do dia marcado: some o agendamento do robô.
      voltar_da_base_em: null,
      ...(usuario.papel === "admin" ? { responsavel_id: novoResponsavelId || null } : {}),
    })
    .eq("id", leadId);

  if (error) {
    return mensagemAmigavel(error.code, error.message);
  }

  const { error: erroHistorico } = await supabase.from("nivel_historico").insert({
    org_id: usuario.org_id,
    lead_id: leadId,
    de_ordem: leadAtual.nivel_ordem,
    para_ordem: novoNivel,
    motivo: origem === "base" ? "Reativado da Base" : "Reativado da Repescagem de ICP",
    automatico: false,
    usuario_id: usuario.id,
  });

  if (erroHistorico) {
    return erroHistorico.message;
  }

  revalidatePath("/leads/base");
  revalidatePath("/leads");
  // Vendas (Repescagem futura → Reativar) mora em /reunioes: sem isso o card
  // reativado continuava na coluna antiga até recarregar a página, e dava pra
  // clicar de novo no card velho.
  revalidatePath("/reunioes");
  revalidatePath("/farming");
  revalidatePath(`/leads/${leadId}`);
  return null;
}

// Lê do formulário de venda o que foi vendido no imobiliário: empreendimento
// próprio (com unidade opcional) ou captação (imóvel de terceiros, só uma
// descrição). Devolve o que gravar no lead, ou um erro.
async function resolverImovelDaVenda(
  supabase: SupabaseServerClient,
  formData: FormData,
  leadId: string
): Promise<
  | { erro: string }
  | {
      erro: null;
      imovelId: string | null;
      unidadeId: string | null;
      captacao: boolean;
      produto: string | null;
    }
> {
  const tipo = String(formData.get("tipo_imovel") ?? "proprio").trim();

  if (tipo === "captacao") {
    const descricao = String(formData.get("captacao_descricao") ?? "").trim() || null;
    return { erro: null, imovelId: null, unidadeId: null, captacao: true, produto: descricao };
  }

  const imovelId = String(formData.get("imovel_id") ?? "").trim() || null;
  if (!imovelId) {
    // Imóvel NÃO é obrigatório pra registrar a venda (Samuel pediu).
    return { erro: null, imovelId: null, unidadeId: null, captacao: false, produto: null };
  }

  const { data: imovel } = await supabase.from("imoveis").select("titulo").eq("id", imovelId).single();

  let unidadeId: string | null = null;
  const unidadeBruta = String(formData.get("unidade_id") ?? "").trim() || null;
  if (unidadeBruta) {
    const { data: unidade } = await supabase
      .from("unidades_imovel")
      .select("id, status, lead_id")
      .eq("id", unidadeBruta)
      .eq("imovel_id", imovelId)
      .is("arquivado_em", null)
      .maybeSingle();
    if (!unidade) {
      return { erro: "Essa unidade não pertence ao empreendimento escolhido." };
    }
    // Vendida pra OUTRO lead não pode; a que já é desse mesmo lead (edição) pode.
    if (unidade.status === "vendida" && unidade.lead_id !== leadId) {
      return { erro: "Essa unidade já foi vendida. Escolha outra." };
    }
    unidadeId = unidade.id;
  }

  return { erro: null, imovelId, unidadeId, captacao: false, produto: imovel?.titulo ?? null };
}

// Depois de gravar a venda: a unidade escolhida vira "vendida" (ligada ao
// lead) e a que o lead tinha antes, se mudou, volta pra "disponível".
async function atualizarUnidadesDaVenda(
  supabase: SupabaseServerClient,
  leadId: string,
  unidadeNova: string | null,
  unidadeAntiga: string | null
) {
  if (unidadeAntiga && unidadeAntiga !== unidadeNova) {
    await supabase
      .from("unidades_imovel")
      .update({ status: "disponivel", lead_id: null })
      .eq("id", unidadeAntiga)
      .eq("lead_id", leadId);
  }
  if (unidadeNova) {
    await supabase
      .from("unidades_imovel")
      .update({ status: "vendida", lead_id: leadId })
      .eq("id", unidadeNova);
  }
}

export async function marcarVendido(
  leadId: string,
  _estadoAnterior: EstadoFormulario,
  formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    return { erro: erroPermissao };
  }

  const { data: leadAtual } = await supabase
    .from("leads")
    .select("criterio_problema, responsavel_id")
    .eq("id", leadId)
    .single();
  // Banker (consórcio) não preenche perfil/urgência/capacidade do lead.
  // Venda direta (CRM do Glauber): também não exige o perfil.
  const semPerfil = funilConsorcio(usuario.publico_org_completo) || ORGS_VENDA_DIRETA.includes(usuario.org_id);

  // Sem responsável, a venda não entra na conta de ninguém (some do Bônus
  // SDR, mesmo contando no total geral) — trava aqui pra não deixar passar.
  if (!leadAtual?.responsavel_id) {
    return {
      erro: "Esse lead está sem responsável definido — atribua alguém antes de marcar como vendido.",
    };
  }

  if (!semPerfil && !leadAtual?.criterio_problema) {
    return {
      erro: "Preencha o perfil do lead (acima, em \"Sobre o lead\") antes de marcar como vendido.",
    };
  }

  const valorRaw = String(formData.get("valor_venda") ?? "").trim();
  const valor = valorRaw ? Number(valorRaw) : null;

  if (!valor || valor <= 0) {
    return { erro: "Informe o valor da venda" };
  }

  // Data em que a venda REALMENTE aconteceu — sem isso, o sistema contava
  // a venda como se tivesse sido feita na hora em que alguém lembrou de
  // registrar no CRM, mesmo horas ou dias depois. Isso distorcia os
  // relatórios por dia.
  const dataVendaRaw = String(formData.get("vendido_em") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataVendaRaw)) {
    return { erro: "Informe a data em que a venda aconteceu" };
  }
  const vendidoEm = new Date(`${dataVendaRaw}T12:00:00Z`);
  if (Number.isNaN(vendidoEm.getTime()) || vendidoEm.getTime() > Date.now()) {
    return { erro: "Data da venda inválida — não pode ser uma data futura" };
  }

  // Mentoria continua digitando a receita à mão, sem mudança nenhuma —
  // só imobiliário calcula sozinho (ver resolverComissaoDaVenda acima).
  let receita: number | null;
  let comissaoTipoVenda: "percentual" | "fixo" | null = null;
  let comissaoValorVenda: number | null = null;
  if (usaComissaoDoVendedor(usuario.publico_org_completo)) {
    const { data: corretor } = await supabase
      .from("usuarios")
      .select("comissao_tipo, comissao_percentual, comissao_valor_fixo")
      .eq("id", leadAtual.responsavel_id)
      .single();
    const comissao = resolverComissaoDaVenda(valor, formData, corretor);
    if (comissao.erro !== null) return { erro: comissao.erro };
    receita = comissao.receita;
    comissaoTipoVenda = comissao.tipo;
    comissaoValorVenda = comissao.numero;
  } else {
    const receitaRaw = String(formData.get("receita_venda") ?? "").trim();
    receita = receitaRaw ? Number(receitaRaw) : null;
  }

  // Imobiliário não tem lista de "produtos" configurável — o que se vende
  // é o imóvel, já cadastrado em Imóveis. Grava nos dois campos: imovel_id
  // (o vínculo real) e produto = título do imóvel (texto), pra não quebrar
  // nada que já lê leads.produto (dashboard "Vendas por Produto" e a
  // coluna PRODUTO em /leads/vendas).
  let produto: string | null;
  let imovelId: string | null = null;
  let unidadeId: string | null = null;
  let captacao = false;
  if (usuario.publico_org === "imobiliario") {
    const r = await resolverImovelDaVenda(supabase, formData, leadId);
    if (r.erro !== null) return { erro: r.erro };
    imovelId = r.imovelId;
    unidadeId = r.unidadeId;
    captacao = r.captacao;
    produto = r.produto;
  } else {
    produto = String(formData.get("produto") ?? "").trim() || null;
    if (!produto) {
      return { erro: "Selecione o produto vendido antes de salvar." };
    }
  }

  // Busca a reunião ANTES de gravar a venda — se a data dela ainda não
  // chegou, é sinal de data errada (bloqueia antes de mexer em qualquer
  // coisa, pra não deixar o lead marcado como vendido com um erro no meio).
  const { data: reuniaoAtiva } = await supabase
    .from("reunioes")
    .select("id, agendada_para, closer_id")
    .eq("lead_id", leadId)
    .order("marcada_em", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (reuniaoAtiva && new Date(reuniaoAtiva.agendada_para) > new Date()) {
    return {
      erro: `A ${reuniao(usuario.publico_org)} desse lead está marcada pra uma data que ainda não chegou (${new Date(
        reuniaoAtiva.agendada_para
      ).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}) — confira se a data está certa antes de marcar como vendido.`,
    };
  }

  const { error } = await supabase
    .from("leads")
    .update({
      status: "vendido",
      valor_venda: valor,
      receita_venda: receita,
      venda_comissao_tipo: comissaoTipoVenda,
      venda_comissao_valor: comissaoValorVenda,
      produto,
      imovel_id: imovelId,
      unidade_id: unidadeId,
      imovel_captacao: captacao,
      vendido_em: vendidoEm.toISOString(),
    })
    .eq("id", leadId);

  if (error) {
    return { erro: traduzirErro(error.message) };
  }

  // A unidade vendida sai da lista de disponíveis e fica ligada ao lead.
  await atualizarUnidadesDaVenda(supabase, leadId, unidadeId, null);

  // O que já entrou na hora da venda vira o 1º pagamento (data da venda).
  await gravarRecebimentoUnico(supabase, usuario, leadId, receita, vendidoEm.toISOString());

  if (reuniaoAtiva) {
    // Vendeu = a reunião aconteceu de verdade. Sem isso, a reunião ficava
    // "marcada" pra sempre mesmo depois de virar venda — some das contas
    // de "reuniões realizadas" (foi assim que a Thaiana Mourao sumiu da
    // métrica da Elizabeth mesmo já sendo cliente).
    await supabase
      .from("reunioes")
      .update({ status: "realizada", resultado: "vendeu", valor, qualificada: true })
      .eq("id", reuniaoAtiva.id);

    // Reunião com Closer definido = o lead passa a ser 100% do Closer que
    // fechou, igual já acontece ao mover pelo Kanban (ver sincronizarReuniao)
    // — sem isso, vender direto de "Reunião marcada" deixava a venda
    // atribuída a quem quer que estivesse como responsável antes (o SDR
    // que marcou, não o Closer que realizou), bagunçando a métrica de
    // quem vendeu de verdade (foi o que aconteceu com o Lino/Elizabeth).
    if (reuniaoAtiva.closer_id) {
      // Erro aqui ficava invisível — a venda já tinha sido salva no passo
      // de cima, e sem conferir isso o resultado era o lead ficar com o
      // SDR como responsável em vez de passar pro Closer, sem ninguém
      // perceber (foi exatamente o que aconteceu com uma venda da
      // Elizabeth — a causa real era outra, ver migration
      // 20260917100000_corrige_permissao_transferir_lead_closer.sql, mas
      // essa checagem evita que o próximo bug do tipo também fique mudo).
      const { error: erroTransferencia } = await supabase.rpc("transferir_lead_para_closer", {
        p_lead_id: leadId,
        p_closer_id: reuniaoAtiva.closer_id,
      });
      if (erroTransferencia) {
        return {
          erro: `Venda registrada, mas não deu pra passar o lead pro Closer: ${erroTransferencia.message}`,
        };
      }
    }
  }

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

// Editar o motivo da Repescagem futura de ICP depois de já registrado —
// Samuel pediu: a pessoa às vezes digita rápido na hora de mover o lead
// e quer corrigir/detalhar melhor depois, sem precisar mover o lead de
// novo só pra isso.
export async function editarMotivoRepescagem(
  leadId: string,
  _estadoAnterior: EstadoFormulario,
  formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    return { erro: erroPermissao };
  }

  const motivo = String(formData.get("motivo_repescagem_futura") ?? "").trim();
  if (!motivo) {
    return { erro: "Escreva o motivo da repescagem." };
  }

  const { error } = await supabase
    .from("leads")
    .update({ motivo_repescagem_futura: motivo })
    .eq("id", leadId)
    .eq("oportunidade_futura", true);

  if (error) {
    return { erro: mensagemAmigavel(error.code, error.message) };
  }

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

// Samuel pediu (20/10/26): cancelar a venda de um lead. A venda sai de
// Clientes e das contas de faturamento/bônus, o lead vai pra Base (na coluna
// que a pessoa escolher, com o dia do próximo contato) e o motivo do
// cancelamento fica registrado — no card da Base, numa nota e no histórico.
// Nada é apagado: os dados da venda cancelada ficam escritos na nota.
export async function cancelarVenda(
  leadId: string,
  motivoCancelamento: string,
  motivoBase: string,
  proximoContatoBase: string
): Promise<string | null> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) return erroPermissao;

  const motivo = motivoCancelamento.trim();
  if (!motivo) return "Escreva o motivo do cancelamento da venda.";

  if (!motivosBaseDaOrg(usuario.publico_org_completo).some((m) => m.valor === motivoBase)) {
    return "Escolha para qual coluna da Base o lead vai.";
  }

  const dia = validarDiaProximoContatoBase(proximoContatoBase);
  if ("erro" in dia) return dia.erro;

  const { data: lead } = await supabase
    .from("leads")
    .select("nome, status, nivel_ordem, valor_venda, receita_venda, produto, vendido_em, unidade_id")
    .eq("id", leadId)
    .single();

  if (!lead) return "Lead não encontrado.";
  if (lead.status !== "vendido") return "Esse lead não está com venda registrada.";

  // Cliente com novas vendas registradas: cancelar a 1ª venda deixaria as outras
  // soltas (somem dos relatórios sem aviso). Pede pra remover antes.
  const { count: qtdNovasVendas } = await supabase
    .from("lead_vendas_extras")
    .select("id", { count: "exact", head: true })
    .eq("lead_id", leadId)
    .is("excluido_em", null);
  if ((qtdNovasVendas ?? 0) > 0) {
    return "Esse cliente tem novas vendas registradas. Remova as novas vendas antes de cancelar a venda.";
  }

  const { data: atualizado, error } = await supabase
    .from("leads")
    .update({
      status: "ativo",
      valor_venda: null,
      receita_venda: null,
      venda_comissao_tipo: null,
      venda_comissao_valor: null,
      vendido_em: null,
      produto: null,
      unidade_id: null,
      imovel_captacao: false,
      nivel_ordem: NIVEL_BASE,
      oportunidade_futura: false,
      motivo_repescagem_futura: null,
      entrou_nivel_em: new Date().toISOString(),
      motivo_base: motivoBase,
      motivo_base_detalhe: `Venda cancelada: ${motivo}`,
      voltar_da_base_em: dia.iso,
    })
    .eq("id", leadId)
    .select("id");

  if (error) return mensagemAmigavel(error.code, error.message);
  // RLS que bloqueia responde sem erro e sem linha — confere.
  if (!atualizado || atualizado.length === 0) return "Não consegui cancelar a venda. Tente de novo.";

  // A unidade do imóvel volta a ficar disponível (imobiliário).
  await atualizarUnidadesDaVenda(supabase, leadId, null, lead.unidade_id);

  // Pagamentos da venda cancelada saem das contas de receita (ficam só
  // marcados como excluídos — nada é apagado de verdade).
  await supabase
    .from("venda_recebimentos")
    .update({ excluido_em: new Date().toISOString() })
    .eq("lead_id", leadId)
    .is("excluido_em", null);

  await supabase.from("nivel_historico").insert({
    org_id: usuario.org_id,
    lead_id: leadId,
    de_ordem: lead.nivel_ordem,
    para_ordem: NIVEL_BASE,
    motivo: `Venda cancelada: ${motivo}`,
    automatico: false,
    usuario_id: usuario.id,
  });

  const formatarReais = (valor: number | null) =>
    valor == null
      ? "não informado"
      : valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const dataVenda = lead.vendido_em
    ? new Date(lead.vendido_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
    : "data não informada";

  await supabase.from("interacoes").insert({
    org_id: usuario.org_id,
    usuario_id: usuario.id,
    lead_id: leadId,
    tipo: "nota",
    canal: "manual",
    conteudo: `Venda cancelada. Motivo: ${motivo}. Era: ${formatarReais(lead.valor_venda)} (${formatarReais(lead.receita_venda)} de receita)${lead.produto ? `, produto ${lead.produto}` : ""}, vendida em ${dataVenda}.`,
    ocorreu_em: new Date().toISOString(),
    origem: "declarado",
  });

  revalidatePath("/leads");
  revalidatePath("/leads/base");
  revalidatePath("/leads/vendas");
  revalidatePath(`/leads/${leadId}`);
  return null;
}

export async function editarVenda(
  leadId: string,
  _estadoAnterior: EstadoFormulario,
  formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    return { erro: erroPermissao };
  }

  const valorRaw = String(formData.get("valor_venda") ?? "").trim();
  const valor = valorRaw ? Number(valorRaw) : null;

  if (!valor || valor <= 0) {
    return { erro: "Informe o valor da venda" };
  }

  const dataVendaRaw = String(formData.get("vendido_em") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataVendaRaw)) {
    return { erro: "Informe a data em que a venda aconteceu" };
  }
  const vendidoEm = new Date(`${dataVendaRaw}T12:00:00Z`);
  if (Number.isNaN(vendidoEm.getTime()) || vendidoEm.getTime() > Date.now()) {
    return { erro: "Data da venda inválida — não pode ser uma data futura" };
  }

  // Mesma regra de marcarVendido: imobiliário recalcula a receita
  // (comissão) sozinho a partir do valor editado, em vez de aceitar o
  // que veio do formulário — editar o valor da venda tem que atualizar a
  // comissão junto, automaticamente.
  let receita: number | null;
  let comissaoTipoVenda: "percentual" | "fixo" | null = null;
  let comissaoValorVenda: number | null = null;
  if (usaComissaoDoVendedor(usuario.publico_org_completo)) {
    const { data: leadAtual } = await supabase
      .from("leads")
      .select("responsavel_id")
      .eq("id", leadId)
      .single();
    const { data: corretor } = leadAtual?.responsavel_id
      ? await supabase
          .from("usuarios")
          .select("comissao_tipo, comissao_percentual, comissao_valor_fixo")
          .eq("id", leadAtual.responsavel_id)
          .single()
      : { data: null };
    const comissao = resolverComissaoDaVenda(valor, formData, corretor);
    if (comissao.erro !== null) return { erro: comissao.erro };
    receita = comissao.receita;
    comissaoTipoVenda = comissao.tipo;
    comissaoValorVenda = comissao.numero;
  } else {
    const receitaRaw = String(formData.get("receita_venda") ?? "").trim();
    receita = receitaRaw ? Number(receitaRaw) : null;
  }

  // Mesmo dual-write de marcarVendido: imobiliário escolhe o imóvel (ou
  // captação), não digita produto — grava imovel_id (vínculo real) e
  // produto = título do imóvel (texto), pra manter os relatórios que já
  // leem leads.produto.
  let produto: string | null;
  let imovelId: string | null = null;
  let unidadeId: string | null = null;
  let captacao = false;
  let unidadeAntiga: string | null = null;
  if (usuario.publico_org === "imobiliario") {
    const r = await resolverImovelDaVenda(supabase, formData, leadId);
    if (r.erro !== null) return { erro: r.erro };
    imovelId = r.imovelId;
    unidadeId = r.unidadeId;
    captacao = r.captacao;
    produto = r.produto;

    const { data: leadComUnidade } = await supabase
      .from("leads")
      .select("unidade_id")
      .eq("id", leadId)
      .single();
    unidadeAntiga = leadComUnidade?.unidade_id ?? null;
  } else {
    produto = String(formData.get("produto") ?? "").trim() || null;
  }

  const { error } = await supabase
    .from("leads")
    .update({
      valor_venda: valor,
      // Nos CRMs de pagamentos por data, a receita é a soma dos pagamentos
      // (mantida pelo banco) — editar a venda não mexe nela.
      ...(receitaEhPorPagamentos(usuario) ? {} : { receita_venda: receita }),
      venda_comissao_tipo: comissaoTipoVenda,
      venda_comissao_valor: comissaoValorVenda,
      produto,
      imovel_id: imovelId,
      unidade_id: unidadeId,
      imovel_captacao: captacao,
      vendido_em: vendidoEm.toISOString(),
    })
    .eq("id", leadId)
    .eq("status", "vendido");

  if (error) {
    return { erro: traduzirErro(error.message) };
  }

  if (!receitaEhPorPagamentos(usuario)) {
    await gravarRecebimentoUnico(supabase, usuario, leadId, receita, vendidoEm.toISOString());
  }

  if (usuario.publico_org === "imobiliario") {
    await atualizarUnidadesDaVenda(supabase, leadId, unidadeId, unidadeAntiga);
  }

  revalidatePath("/leads/vendas");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

// Registra um pagamento recebido de uma venda (valor + dia em que caiu) — a
// receita conta no mês desse dia, não no mês da venda.
export async function registrarRecebimento(
  leadId: string,
  valor: number,
  dia: string,
  // Preenchido quando o pagamento é de uma NOVA venda do cliente (não da 1ª).
  vendaExtraId?: string
): Promise<{ erro: string | null }> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) return { erro: erroPermissao };
  if (!receitaEhPorPagamentos(usuario)) {
    return { erro: "Nesse CRM a receita é calculada sozinha a partir da venda." };
  }
  if (!Number.isFinite(valor) || valor <= 0) return { erro: "Informe o valor recebido." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { erro: "Informe o dia em que o dinheiro caiu." };

  const hojeSp = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  if (dia > hojeSp) return { erro: "O dia do pagamento não pode ser no futuro." };

  const { data: lead } = await supabase.from("leads").select("status").eq("id", leadId).single();
  if (!lead || lead.status !== "vendido") return { erro: "Esse lead não está com venda registrada." };

  if (vendaExtraId) {
    const { data: extra } = await supabase
      .from("lead_vendas_extras")
      .select("id")
      .eq("id", vendaExtraId)
      .eq("lead_id", leadId)
      .is("excluido_em", null)
      .maybeSingle();
    if (!extra) return { erro: "Não encontrei essa venda do cliente." };
  }

  const { error } = await supabase.from("venda_recebimentos").insert({
    org_id: usuario.org_id,
    usuario_id: usuario.id,
    lead_id: leadId,
    valor: Math.round(valor * 100) / 100,
    recebido_em: `${dia}T12:00:00-03:00`,
    venda_extra_id: vendaExtraId ?? null,
  });
  if (error) return { erro: traduzirErro(error.message) };

  revalidatePath("/leads/vendas");
  revalidatePath("/dashboard");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

// Samuel (24/11/26): cliente que já comprou e compra OUTRO produto. A nova venda
// fica numa lista própria (lead_vendas_extras) e a 1ª venda não é mexida. Conta
// no faturamento, nas vendas e na receita da empresa, mas NÃO no bônus do SDR.
// Só nos CRMs de serviço/mentoria (receita por pagamento).
export async function registrarNovaVenda(
  leadId: string,
  produto: string,
  valor: number,
  dia: string,
  valorRecebido: number,
  // Sucesso do Cliente: se o produto ainda não existe na lista do CRM, cria na hora.
  criarProdutoNovo = false
): Promise<{ erro: string | null }> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) return { erro: erroPermissao };
  if (!receitaEhPorPagamentos(usuario)) {
    return { erro: "Nova venda do cliente só existe nos CRMs de serviço." };
  }

  let produtoLimpo = produto.trim();
  if (!produtoLimpo) return { erro: "Selecione o produto que o cliente comprou." };

  if (criarProdutoNovo) {
    // Se já existe um produto com esse nome (sem diferenciar maiúscula/minúscula), usa o que existe.
    const { data: existentes } = await supabase.from("produtos").select("nome");
    const igual = (existentes ?? []).find((p) => p.nome.trim().toLowerCase() === produtoLimpo.toLowerCase());
    if (igual) {
      produtoLimpo = igual.nome;
    } else {
      const { error: erroProduto } = await supabase.from("produtos").insert({ org_id: usuario.org_id, nome: produtoLimpo });
      if (erroProduto && erroProduto.code !== "23505") {
        return { erro: "Não consegui criar o produto novo. Só admin cria produto." };
      }
      revalidatePath("/configuracoes");
    }
  }
  if (!Number.isFinite(valor) || valor <= 0) return { erro: "Informe o valor da nova venda." };
  if (!Number.isFinite(valorRecebido) || valorRecebido < 0) return { erro: "Valor recebido inválido." };
  if (valorRecebido > valor) return { erro: "O valor recebido não pode ser maior que o valor da venda." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { erro: "Informe a data em que a venda aconteceu." };

  const hojeSp = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  if (dia > hojeSp) return { erro: "A data da venda não pode ser no futuro." };

  const { data: lead } = await supabase.from("leads").select("status").eq("id", leadId).single();
  if (!lead || lead.status !== "vendido") {
    return { erro: "Esse lead ainda não é cliente. Use \"Marcar como vendido\" na primeira venda." };
  }

  const valorArredondado = Math.round(valor * 100) / 100;
  const vendidoEm = `${dia}T12:00:00-03:00`;
  const { data: extra, error } = await supabase
    .from("lead_vendas_extras")
    .insert({
      org_id: usuario.org_id,
      usuario_id: usuario.id,
      lead_id: leadId,
      produto: produtoLimpo,
      valor_venda: valorArredondado,
      vendido_em: vendidoEm,
    })
    .select("id")
    .single();
  if (error || !extra) return { erro: traduzirErro(error?.message ?? "Não consegui registrar a venda.") };

  if (valorRecebido > 0) {
    const { error: erroPagamento } = await supabase.from("venda_recebimentos").insert({
      org_id: usuario.org_id,
      usuario_id: usuario.id,
      lead_id: leadId,
      valor: Math.round(valorRecebido * 100) / 100,
      recebido_em: vendidoEm,
      venda_extra_id: extra.id,
    });
    if (erroPagamento) {
      return {
        erro: `Venda registrada, mas não consegui salvar o pagamento: ${traduzirErro(erroPagamento.message)}`,
      };
    }
  }

  await supabase.from("interacoes").insert({
    org_id: usuario.org_id,
    usuario_id: usuario.id,
    lead_id: leadId,
    tipo: "nota",
    canal: "manual",
    conteudo: `Nova venda do cliente: ${produtoLimpo}, ${valorArredondado.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`,
    ocorreu_em: new Date().toISOString(),
    origem: "declarado",
  });

  revalidatePath("/leads/vendas");
  revalidatePath("/dashboard");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

// Remove uma nova venda registrada errada (e os pagamentos dela). Nada é
// apagado de verdade: fica só marcada como excluída.
export async function removerNovaVenda(leadId: string, vendaExtraId: string): Promise<{ erro: string | null }> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) return { erro: erroPermissao };

  const agora = new Date().toISOString();
  const { data, error } = await supabase
    .from("lead_vendas_extras")
    .update({ excluido_em: agora })
    .eq("id", vendaExtraId)
    .eq("lead_id", leadId)
    .is("excluido_em", null)
    .select("id, produto");
  if (error) return { erro: traduzirErro(error.message) };
  if (!data || data.length === 0) return { erro: "Não consegui remover essa venda." };

  await supabase
    .from("venda_recebimentos")
    .update({ excluido_em: agora })
    .eq("lead_id", leadId)
    .eq("venda_extra_id", vendaExtraId)
    .is("excluido_em", null);

  await supabase.from("interacoes").insert({
    org_id: usuario.org_id,
    usuario_id: usuario.id,
    lead_id: leadId,
    tipo: "nota",
    canal: "manual",
    conteudo: `Nova venda do cliente removida: ${data[0].produto}.`,
    ocorreu_em: agora,
    origem: "declarado",
  });

  revalidatePath("/leads/vendas");
  revalidatePath("/dashboard");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

// Corrige valor e/ou dia de um pagamento já registrado (Samuel, 18/11/26: não dava pra
// editar a receita do mês — só registrar e remover). O banco recalcula a receita da venda
// sozinho (gatilho venda_recebimentos_sincroniza_receita).
export async function editarRecebimento(
  leadId: string,
  recebimentoId: string,
  valor: number,
  dia: string
): Promise<{ erro: string | null }> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) return { erro: erroPermissao };
  if (!receitaEhPorPagamentos(usuario)) {
    return { erro: "Nesse CRM a receita é calculada sozinha a partir da venda." };
  }
  if (!Number.isFinite(valor) || valor <= 0) return { erro: "Informe o valor recebido." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { erro: "Informe o dia em que o dinheiro caiu." };

  const hojeSp = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  if (dia > hojeSp) return { erro: "O dia do pagamento não pode ser no futuro." };

  const { data, error } = await supabase
    .from("venda_recebimentos")
    .update({
      valor: Math.round(valor * 100) / 100,
      recebido_em: `${dia}T12:00:00-03:00`,
    })
    .eq("id", recebimentoId)
    .eq("lead_id", leadId)
    .is("excluido_em", null)
    .select("id");
  if (error) return { erro: traduzirErro(error.message) };
  if (!data || data.length === 0) return { erro: "Não consegui salvar esse pagamento." };

  revalidatePath("/leads/vendas");
  revalidatePath("/dashboard");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

// Remove um pagamento registrado errado. Fica só marcado como excluído.
export async function removerRecebimento(
  leadId: string,
  recebimentoId: string
): Promise<{ erro: string | null }> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) return { erro: erroPermissao };

  const { data, error } = await supabase
    .from("venda_recebimentos")
    .update({ excluido_em: new Date().toISOString() })
    .eq("id", recebimentoId)
    .eq("lead_id", leadId)
    .is("excluido_em", null)
    .select("id");
  if (error) return { erro: traduzirErro(error.message) };
  if (!data || data.length === 0) return { erro: "Não consegui remover esse pagamento." };

  revalidatePath("/leads/vendas");
  revalidatePath("/dashboard");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

export async function registrarProposta(
  leadId: string,
  _estadoAnterior: EstadoFormulario,
  formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    return { erro: erroPermissao };
  }

  const valorRaw = String(formData.get("proposta_valor") ?? "").trim();
  const valor = valorRaw ? Number(valorRaw) : null;

  if (!valor || valor <= 0) {
    return { erro: "Informe o valor da proposta" };
  }

  const observacao = String(formData.get("proposta_observacao") ?? "").trim() || null;

  const { error } = await supabase
    .from("leads")
    .update({
      proposta_valor: valor,
      proposta_enviada_em: new Date().toISOString(),
      proposta_observacao: observacao,
    })
    .eq("id", leadId);

  if (error) {
    return { erro: traduzirErro(error.message) };
  }

  const valorFormatado = valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

  await supabase.from("interacoes").insert({
    org_id: usuario.org_id,
    usuario_id: usuario.id,
    lead_id: leadId,
    tipo: "nota",
    canal: "manual",
    conteudo: `Proposta enviada: ${valorFormatado}${observacao ? ` — ${observacao}` : ""}`,
    ocorreu_em: new Date().toISOString(),
    origem: "declarado",
  });

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

// Inove Gôndolas (Samuel, 24/11/26): proposta em PDF. O arquivo sobe direto do
// navegador pro espaço privado 'propostas-pdf' (o PDF pode passar do limite de
// envio das ações do servidor); aqui só registramos que ele existe, abrimos com
// link temporário e "removemos" (some da lista, o arquivo fica guardado).
export type PropostaPdf = {
  id: string;
  nome_arquivo: string;
  tamanho_bytes: number | null;
  criado_em: string;
};

export async function registrarPropostaPdf(
  leadId: string,
  caminho: string,
  nomeArquivo: string,
  tamanhoBytes: number
): Promise<string | null> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) return erroPermissao;

  if (!funilGondolas(usuario.publico_org_completo)) {
    return "Proposta em PDF ainda não está disponível pra essa empresa.";
  }
  if (!caminho.startsWith(`${usuario.org_id}/${leadId}/`) || !caminho.toLowerCase().endsWith(".pdf")) {
    return "Arquivo inválido.";
  }
  const nome = nomeArquivo.trim().slice(0, 200) || "proposta.pdf";

  const { error } = await supabase.from("lead_propostas_pdf").insert({
    org_id: usuario.org_id,
    usuario_id: usuario.id,
    lead_id: leadId,
    caminho,
    nome_arquivo: nome,
    tamanho_bytes: Number.isFinite(tamanhoBytes) ? Math.round(tamanhoBytes) : null,
  });
  if (error) return traduzirErro(error.message);

  await supabase.from("interacoes").insert({
    org_id: usuario.org_id,
    usuario_id: usuario.id,
    lead_id: leadId,
    tipo: "nota",
    canal: "manual",
    conteudo: `Proposta em PDF anexada: ${nome}`,
    ocorreu_em: new Date().toISOString(),
    origem: "declarado",
  });

  revalidatePath(`/leads/${leadId}`);
  return null;
}

export async function listarPropostasPdf(leadId: string): Promise<PropostaPdf[]> {
  const { supabase } = await contextoUsuario();
  const { data } = await supabase
    .from("lead_propostas_pdf")
    .select("id, nome_arquivo, tamanho_bytes, criado_em")
    .eq("lead_id", leadId)
    .is("excluido_em", null)
    .order("criado_em", { ascending: false });
  return (data ?? []) as PropostaPdf[];
}

export async function urlPropostaPdf(id: string): Promise<{ url: string | null; erro: string | null }> {
  const { supabase } = await contextoUsuario();
  const { data: linha } = await supabase
    .from("lead_propostas_pdf")
    .select("caminho")
    .eq("id", id)
    .is("excluido_em", null)
    .maybeSingle();
  if (!linha) return { url: null, erro: "PDF não encontrado." };
  const { data, error } = await supabase.storage.from("propostas-pdf").createSignedUrl(linha.caminho, 600);
  if (error || !data?.signedUrl) return { url: null, erro: "Não consegui abrir o PDF. Tente de novo." };
  return { url: data.signedUrl, erro: null };
}

export async function removerPropostaPdf(id: string): Promise<string | null> {
  const { supabase, usuario } = await contextoUsuario();
  const { data: linha } = await supabase
    .from("lead_propostas_pdf")
    .select("lead_id, nome_arquivo")
    .eq("id", id)
    .is("excluido_em", null)
    .maybeSingle();
  if (!linha) return "PDF não encontrado.";

  const erroPermissao = await garantirPodeEditar(supabase, usuario, linha.lead_id);
  if (erroPermissao) return erroPermissao;

  const { error } = await supabase
    .from("lead_propostas_pdf")
    .update({ excluido_em: new Date().toISOString() })
    .eq("id", id);
  if (error) return traduzirErro(error.message);

  revalidatePath(`/leads/${linha.lead_id}`);
  return null;
}

export async function marcarProximoContato(leadId: string, formData: FormData) {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    throw new Error(erroPermissao);
  }

  const dataHora = String(formData.get("proximo_follow_em") ?? "").trim();
  if (!dataHora) {
    throw new Error("Escolha data e hora do próximo contato");
  }

  const data = parseDataHoraLocal(dataHora);
  if (Number.isNaN(data.getTime())) {
    throw new Error("Data inválida");
  }

  const { error } = await supabase
    .from("leads")
    .update({ proximo_follow_em: data.toISOString() })
    .eq("id", leadId);

  if (error) {
    throw new Error(traduzirErro(error.message));
  }

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
}

// Marcador manual de "em que dia do follow-up esse lead está" (1 a 5) —
// não tem regra automática nenhuma atrás, é só a SDR anotando em que
// ponto da sequência de follow ela parou. Clicar de novo no mesmo dia já
// selecionado limpa a marcação (dia = null).
export async function definirDiaFollow(leadId: string, dia: number | null) {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    throw new Error(erroPermissao);
  }

  if (dia !== null && (!Number.isInteger(dia) || dia < 1 || dia > 5)) {
    throw new Error("Dia do follow inválido");
  }

  const { error } = await supabase
    .from("leads")
    .update({ dia_follow: dia })
    .eq("id", leadId);

  if (error) {
    throw new Error(traduzirErro(error.message));
  }

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
}

// Corrige se a reunião realizada foi qualificada ou não (o Closer pode ter
// marcado errado na hora). Confere se a linha mudou de verdade — sem isso
// um bloqueio do banco passaria como "salvo" sem ter salvado nada.
export async function definirQualificadaReuniao(
  leadId: string,
  reuniaoId: string,
  qualificada: boolean
) {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    throw new Error(erroPermissao);
  }

  const { data, error } = await supabase
    .from("reunioes")
    .update({ qualificada })
    .eq("id", reuniaoId)
    .eq("lead_id", leadId)
    .eq("status", "realizada")
    .select("id");

  if (error) {
    throw new Error(traduzirErro(error.message));
  }
  if (!data || data.length === 0) {
    throw new Error("Não consegui alterar essa reunião.");
  }

  revalidatePath("/leads");
  revalidatePath("/dashboard");
  revalidatePath(`/leads/${leadId}`);
}

// Reunião/visita marcada POR ENGANO (data errada, lead errado...): desfaz de
// vez — a reunião some das contas (não conta como marcada, nem como no-show)
// e o lead volta pra "Topou reunião, horário a definir" (ou pra "Follow após
// reunião", se esse lead já tinha feito uma reunião antes). Diferente de
// "Cancelar", que manda pra "Precisa reagendar" e mantém a reunião como
// cancelada. Fica registrado no histórico do lead, com os dados da reunião
// desfeita, pra dar pra recuperar se precisar.
export async function desfazerReuniaoMarcada(leadId: string, reuniaoId: string) {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) throw new Error(erroPermissao);

  const { data: reuniaoAtual } = await supabase
    .from("reunioes")
    .select("id, status, agendada_para, marcada_em, closer_id, google_event_id")
    .eq("id", reuniaoId)
    .eq("lead_id", leadId)
    .maybeSingle();
  if (!reuniaoAtual) throw new Error(`${Reuniao(usuario.publico_org)} não encontrada.`);
  if (reuniaoAtual.status !== "marcada") {
    throw new Error(`Só dá pra desfazer uma ${reuniao(usuario.publico_org)} que ainda está marcada.`);
  }

  const { data: lead } = await supabase
    .from("leads")
    .select("nivel_ordem")
    .eq("id", leadId)
    .single();
  if (!lead) throw new Error("Lead não encontrado");

  // Se o lead já fez uma reunião antes dessa, volta pro Follow — não faz
  // sentido voltar pra "Topou reunião" quem já teve uma.
  const { count: jaRealizadas } = await supabase
    .from("reunioes")
    .select("id", { count: "exact", head: true })
    .eq("lead_id", leadId)
    .eq("status", "realizada");
  const nivelDestino = (jaRealizadas ?? 0) > 0 ? NIVEL_FOLLOW_POS_REUNIAO : 3;

  const { data: apagadas, error: erroApagar } = await supabase
    .from("reunioes")
    .delete()
    .eq("id", reuniaoId)
    .eq("lead_id", leadId)
    .eq("status", "marcada")
    .select("id");
  if (erroApagar) throw new Error(erroApagar.message);
  if (!apagadas || apagadas.length === 0) throw new Error("Não consegui desfazer essa reunião.");

  const { error: erroLead } = await supabase
    .from("leads")
    .update({ nivel_ordem: nivelDestino, entrou_nivel_em: new Date().toISOString() })
    .eq("id", leadId);
  if (erroLead) throw new Error(erroLead.message);

  const formatarDataHoraBr = (iso: string) =>
    new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });

  await supabase.from("nivel_historico").insert({
    org_id: usuario.org_id,
    lead_id: leadId,
    usuario_id: usuario.id,
    de_ordem: lead.nivel_ordem,
    para_ordem: nivelDestino,
    automatico: false,
    motivo: `${Reuniao(usuario.publico_org)} marcada por engano, desfeita (era pra ${formatarDataHoraBr(
      reuniaoAtual.agendada_para
    )}, marcada em ${formatarDataHoraBr(reuniaoAtual.marcada_em)}, closer ${reuniaoAtual.closer_id ?? "—"}${
      reuniaoAtual.google_event_id ? `, evento Google ${reuniaoAtual.google_event_id}` : ""
    })`,
  });

  revalidatePath("/leads");
  revalidatePath("/reunioes");
  revalidatePath(`/leads/${leadId}`);
}

// Muda só a data/hora de uma reunião/visita que já está marcada — sem
// isso, uma vez marcada não tinha como corrigir o horário (o campo de
// data só aparecia no formulário na hora de marcar pela primeira vez).
// Atualiza a reunião existente, não cria uma nova nem mexe em métrica.
export async function reagendarReuniao(
  leadId: string,
  reuniaoId: string,
  formData: FormData
) {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    throw new Error(erroPermissao);
  }

  const dataHora = String(formData.get("agendada_para") ?? "").trim();
  if (!dataHora) {
    throw new Error(`Escolha a nova data e hora da ${reuniao(usuario.publico_org)}.`);
  }

  const data = parseDataHoraLocal(dataHora);
  if (Number.isNaN(data.getTime())) {
    throw new Error(`Data da ${reuniao(usuario.publico_org)} inválida.`);
  }

  // Guarda a data antiga antes de sobrescrever — sem isso, reagendar
  // apagava qualquer rastro de que a reunião já tinha sido marcada pra
  // outro dia (Samuel pediu que ficasse registrado).
  const { data: reuniaoAtual } = await supabase
    .from("reunioes")
    .select("agendada_para, google_event_id")
    .eq("id", reuniaoId)
    .single();

  const { error } = await supabase
    .from("reunioes")
    .update({ agendada_para: data.toISOString() })
    .eq("id", reuniaoId)
    .eq("lead_id", leadId)
    .eq("status", "marcada");

  if (error) {
    throw new Error(traduzirErro(error.message));
  }

  if (reuniaoAtual?.agendada_para) {
    const formatarDataHoraBr = (iso: string) =>
      new Date(iso).toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

    await supabase.from("interacoes").insert({
      org_id: usuario.org_id,
      usuario_id: usuario.id,
      lead_id: leadId,
      tipo: "nota",
      canal: "manual",
      conteudo: `${Reuniao(usuario.publico_org)} reagendada: de ${formatarDataHoraBr(
        reuniaoAtual.agendada_para
      )} para ${formatarDataHoraBr(data.toISOString())}.`,
      ocorreu_em: new Date().toISOString(),
      origem: "declarado",
    });
  }

  // Se essa reunião já tinha sido salva na Google Agenda antes, atualiza
  // o mesmo evento com o novo horário — sem isso, reagendar aqui dentro
  // deixava a agenda do Google desatualizada até alguém lembrar de clicar
  // em "Salvar" de novo. Falha aqui não deve travar o reagendamento.
  if (reuniaoAtual?.google_event_id) {
    await supabase.functions
      .invoke("google-calendar-criar-evento", { body: { reuniaoId } })
      .catch(() => null);
  }

  revalidatePath("/leads");
  revalidatePath("/reunioes");
  revalidatePath(`/leads/${leadId}`);
}

export async function cancelarProximoContato(leadId: string) {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    throw new Error(erroPermissao);
  }

  const { error } = await supabase
    .from("leads")
    .update({ proximo_follow_em: null })
    .eq("id", leadId);

  if (error) {
    throw new Error(traduzirErro(error.message));
  }

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
}

export async function registrarNota(
  leadId: string,
  _estadoAnterior: EstadoFormulario,
  formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    return { erro: erroPermissao };
  }

  const conteudo = String(formData.get("conteudo") ?? "").trim();

  if (!conteudo) {
    return { erro: "Escreva algo pra registrar" };
  }

  const { error } = await supabase.from("interacoes").insert({
    org_id: usuario.org_id,
    usuario_id: usuario.id,
    lead_id: leadId,
    tipo: "nota",
    canal: "manual",
    conteudo,
    ocorreu_em: new Date().toISOString(),
    origem: "declarado",
  });

  if (error) {
    return { erro: traduzirErro(error.message) };
  }

  // Registrar contato cumpre o lembrete de "próximo contato" — sem isso,
  // ele continuava marcado como atrasado mesmo depois do contato já feito.
  await supabase.from("leads").update({ proximo_follow_em: null }).eq("id", leadId);

  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

export async function registrarLigacao(leadId: string, atendida: boolean) {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    throw new Error(erroPermissao);
  }

  const { error } = await supabase.from("interacoes").insert({
    org_id: usuario.org_id,
    usuario_id: usuario.id,
    lead_id: leadId,
    tipo: "ligacao",
    canal: "manual",
    conteudo: atendida ? "Ligação atendida" : "Ligação não atendida",
    atendida,
    ocorreu_em: new Date().toISOString(),
    origem: "declarado",
  });

  if (error) {
    throw new Error(traduzirErro(error.message));
  }

  // Mesma ideia da nota: a ligação cumpre o lembrete de "próximo contato".
  await supabase.from("leads").update({ proximo_follow_em: null }).eq("id", leadId);

  revalidatePath(`/leads/${leadId}`);
}

// Pós-venda (Samuel, 18/11/26): registra um contato feito com o CLIENTE (lead
// vendido). Grava uma nota na linha do tempo, guarda a data do último contato e
// o dia do próximo (vazio = sem novo contato marcado).
export async function registrarContatoPosVenda(
  leadId: string,
  texto: string,
  proximoContato: string,
  motivoProximo: string
): Promise<{ erro: string | null }> {
  const { supabase, usuario } = await contextoUsuario();

  // O que foi conversado é opcional (Samuel, 18/11/26) — obrigatórios: motivo e data do próximo contato.
  const conteudo = (texto ?? "").trim();
  if (conteudo.length > 2000) return { erro: "Texto muito longo (máximo 2000 letras)." };

  // Próximo contato e motivo são obrigatórios (Samuel, 18/11/26).
  if (!proximoContato) return { erro: "Informe a data do próximo contato." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(proximoContato)) return { erro: "Data do próximo contato inválida." };
  const proximo: string = proximoContato;
  const motivo = (motivoProximo ?? "").trim().slice(0, 300);
  if (!motivo) return { erro: "Informe o motivo do próximo contato." };

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) return { erro: erroPermissao };

  const { data: lead } = await supabase
    .from("leads")
    .select("status")
    .eq("id", leadId)
    .eq("org_id", usuario.org_id)
    .maybeSingle();
  if (!lead || lead.status !== "vendido") return { erro: "Pós-venda só vale pra cliente (lead já vendido)." };

  const agora = new Date().toISOString();
  const { error: erroNota } = await supabase.from("interacoes").insert({
    org_id: usuario.org_id,
    usuario_id: usuario.id,
    lead_id: leadId,
    tipo: "nota",
    canal: "manual",
    conteudo: `Pós-venda: ${conteudo || "contato registrado"} · Próximo contato: ${proximo.split("-").reverse().join("/")} — ${motivo}`,
    ocorreu_em: agora,
    origem: "declarado",
  });
  if (erroNota) return { erro: erroNota.message };

  if (usuario.publico_org === "imobiliario") {
    // Imobiliário (Samuel, 12/12/26): cada contato registrado é um NOVO agendamento — não
    // substitui os outros. O banco mantém leads.pos_venda_proximo_em = o mais próximo.
    const { error: erroContato } = await supabase.from("pos_venda_contatos").insert({
      org_id: usuario.org_id,
      lead_id: leadId,
      usuario_id: usuario.id,
      dia: proximo,
      motivo,
    });
    if (erroContato) return { erro: traduzirErro(erroContato.message) };
    const { error: erroUltimo } = await supabase
      .from("leads")
      .update({ pos_venda_ultimo_contato_em: agora })
      .eq("id", leadId)
      .eq("org_id", usuario.org_id);
    if (erroUltimo) return { erro: traduzirErro(erroUltimo.message) };
  } else {
    const { error } = await supabase
      .from("leads")
      .update({ pos_venda_ultimo_contato_em: agora, pos_venda_proximo_em: proximo, pos_venda_motivo: motivo })
      .eq("id", leadId)
      .eq("org_id", usuario.org_id);
    if (error) return { erro: traduzirErro(error.message) };
  }

  revalidatePath("/leads/vendas/pos-venda");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

// Imobiliário (Samuel, 12/12/26): marca UM contato agendado de pós-venda como feito ou o
// cancela. Nada é apagado — o contato fica guardado com a data de quando foi feito/cancelado.
export async function resolverContatoPosVenda(
  contatoId: string,
  acao: "feito" | "cancelado"
): Promise<{ erro: string | null }> {
  const { supabase, usuario } = await contextoUsuario();
  if (acao !== "feito" && acao !== "cancelado") return { erro: "Ação inválida." };

  const { data: contato } = await supabase
    .from("pos_venda_contatos")
    .select("id, lead_id, motivo, feito_em, cancelado_em")
    .eq("id", contatoId)
    .eq("org_id", usuario.org_id)
    .maybeSingle();
  if (!contato) return { erro: "Contato não encontrado." };
  if (contato.feito_em || contato.cancelado_em) return { erro: null };

  const erroPermissao = await garantirPodeEditar(supabase, usuario, contato.lead_id);
  if (erroPermissao) return { erro: erroPermissao };

  const agora = new Date().toISOString();
  const { error } = await supabase
    .from("pos_venda_contatos")
    .update(acao === "feito" ? { feito_em: agora } : { cancelado_em: agora })
    .eq("id", contatoId)
    .eq("org_id", usuario.org_id);
  if (error) return { erro: traduzirErro(error.message) };

  if (acao === "feito") {
    await supabase
      .from("leads")
      .update({ pos_venda_ultimo_contato_em: agora })
      .eq("id", contato.lead_id)
      .eq("org_id", usuario.org_id);
    await supabase.from("interacoes").insert({
      org_id: usuario.org_id,
      usuario_id: usuario.id,
      lead_id: contato.lead_id,
      tipo: "nota",
      canal: "manual",
      conteudo: `Pós-venda: contato feito — ${contato.motivo}`,
      ocorreu_em: agora,
      origem: "declarado",
    });
  }

  revalidatePath("/leads/vendas/pos-venda");
  revalidatePath(`/leads/${contato.lead_id}`);
  return { erro: null };
}

export async function excluirInteracao(leadId: string, interacaoId: string) {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    throw new Error(erroPermissao);
  }

  const { error } = await supabase
    .from("interacoes")
    .update({ excluido_em: new Date().toISOString() })
    .eq("id", interacaoId)
    .eq("lead_id", leadId);

  if (error) {
    throw new Error(traduzirErro(error.message));
  }

  revalidatePath(`/leads/${leadId}`);
}

// redirecionar=true (página cheia, link direto) manda de volta pra /leads
// como sempre foi. redirecionar=false (dentro do pop-up) não pode fazer
// isso — a pessoa pode estar em qualquer tela (Reuniões, Atividades...),
// não só em /leads; quem fecha o pop-up nesse caso é o próprio botão no
// cliente (ver components/excluir-lead-button.tsx).
export async function arquivarLead(
  leadId: string,
  redirecionar: boolean,
  _estadoAnterior: EstadoFormulario,
  _formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    return { erro: erroPermissao };
  }

  const { data: leadAtual } = await supabase
    .from("leads")
    .select("status")
    .eq("id", leadId)
    .single();

  // Cliente que já comprou não pode sumir do sistema — excluir ele fazia o
  // faturamento de um mês já fechado encolher sozinho, sem ninguém entender
  // por quê (a conta de métricas sempre ignora lead excluído).
  if (leadAtual?.status === "vendido") {
    return {
      erro: "Esse lead já é cliente (venda registrada) — não dá pra excluir. Se cadastrou errado, corrija os dados em vez de excluir.",
    };
  }

  const { error } = await supabase
    .from("leads")
    .update({ arquivado_em: new Date().toISOString() })
    .eq("id", leadId);

  if (error) {
    return { erro: traduzirErro(error.message) };
  }

  revalidatePath("/leads");
  revalidatePath("/leads/base");
  revalidatePath("/leads/vendas");

  if (!redirecionar) {
    return { erro: null };
  }

  redirect("/leads");
}

// Lead excluído não pode ser excluído de novo — o botão certo ali é
// "Reativar", que manda ele direto pra Novos Leads (sem precisar
// escolher nível, diferente da reativação de Base/Repescagem, porque
// aqui a pessoa já tinha sido tirada do funil inteiro, não só pausada).
// Samuel (dono da plataforma) marca que já pegou indicação dessa pessoa —
// ela sai dos lembretes de indicação do WhatsApp (ver migration
// leads_indicacao_pega). Só ele, porque os lembretes são só dele.
export async function marcarIndicacaoPega(
  leadId: string,
  pega: boolean
): Promise<string | null> {
  const { supabase, usuario } = await contextoUsuario();

  // Dono da plataforma (qualquer lead) e CRMs imobiliários (Samuel, 18/11/26: coluna
  // "Pegou indicação?" do Pós-venda também vale pro imobiliário) — nesses, só quem
  // pode editar o lead (admin ou responsável).
  const ehImobiliarioUsuario = usuario.publico_org === "imobiliario";
  if (usuario.super_admin !== true && !ehImobiliarioUsuario) {
    return "Só o dono da plataforma pode marcar isso.";
  }
  if (usuario.super_admin !== true) {
    const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
    if (erroPermissao) return erroPermissao;
  }

  const { data, error } = await supabase
    .from("leads")
    .update({ indicacao_pega_em: pega ? new Date().toISOString() : null })
    .eq("id", leadId)
    .select("id");

  if (error) return error.message;
  // RLS que bloqueia o update responde sem erro e sem linha — confere.
  if (!data || data.length === 0) return "Não consegui salvar. Tente de novo.";

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  return null;
}

export async function reativarLeadExcluido(leadId: string): Promise<string | null> {
  const { supabase, usuario } = await contextoUsuario();

  const erroPermissao = await garantirPodeEditar(supabase, usuario, leadId);
  if (erroPermissao) {
    return erroPermissao;
  }

  const { data: leadAtual, error: erroAtual } = await supabase
    .from("leads")
    .select("nivel_ordem")
    .eq("id", leadId)
    .single();

  if (erroAtual || !leadAtual) {
    return "Lead não encontrado";
  }

  const { error } = await supabase
    .from("leads")
    .update({
      arquivado_em: null,
      nivel_ordem: 0,
      entrou_nivel_em: new Date().toISOString(),
      // Se o lead foi excluído estando em Base ou Repescagem futura de
      // ICP, esses marcadores ficavam esquecidos e o card continuava
      // mostrando o widget de reativação errado por baixo do botão daqui
      // (Samuel pegou isso ao vivo — lead reativado dos Excluídos foi
      // parar em "Reunião marcada" sem querer). Limpa tudo pra garantir
      // que vira mesmo um Novos Leads "limpo".
      oportunidade_futura: false,
      motivo_base: null,
      motivo_base_detalhe: null,
      motivo_repescagem_futura: null,
      // Mesmo selo já usado pra "Reativado da Base"/"Repescagem de ICP"
      // (ver kanban-board.tsx) — fica marcado pra sempre no card, pra
      // quem for trabalhar o lead saber que ele já tinha sido excluído
      // antes (Samuel pediu essa tag explícita).
      reativado_da_base_em: new Date().toISOString(),
      reativado_origem: "excluidos",
    })
    .eq("id", leadId);

  if (error) {
    return error.message;
  }

  const { error: erroHistorico } = await supabase.from("nivel_historico").insert({
    org_id: usuario.org_id,
    lead_id: leadId,
    de_ordem: leadAtual.nivel_ordem,
    para_ordem: 0,
    motivo: "Reativado de Excluídos",
    automatico: false,
    usuario_id: usuario.id,
  });

  if (erroHistorico) {
    return erroHistorico.message;
  }

  revalidatePath("/leads");
  revalidatePath("/leads/excluidos");
  revalidatePath(`/leads/${leadId}`);
  return null;
}

// Samuel (17/11/26): manda um lead da Base pro funil Farming (só no CRM do
// Samuel). O motivo que ele tinha na Base fica guardado e aparece no card.
export async function mandarParaFarming(leadId: string): Promise<string | null> {
  const { supabase, usuario } = await contextoUsuario();
  if (usuario.org_id !== ORG_ID_SAMUEL) return "Essa opção não está disponível nessa empresa.";

  const { data: lead } = await supabase
    .from("leads")
    .select("nivel_ordem, status, arquivado_em, motivo_base, motivo_base_detalhe")
    .eq("id", leadId)
    .maybeSingle();
  if (!lead || lead.arquivado_em) return "Lead não encontrado.";
  if (lead.nivel_ordem !== 9 || lead.status === "vendido") {
    return "Só dá pra mandar pro Farming um lead que está na Base.";
  }

  const { error } = await supabase
    .from("leads")
    .update({
      funil: "farming",
      farming_origem: true,
      nivel_ordem: 0,
      entrou_nivel_em: new Date().toISOString(),
      farming_motivo_base: lead.motivo_base,
      farming_motivo_detalhe: lead.motivo_base_detalhe,
      motivo_base: null,
      motivo_base_detalhe: null,
      voltar_da_base_em: null,
    })
    .eq("id", leadId);
  if (error) return error.message;

  await supabase.from("nivel_historico").insert({
    org_id: usuario.org_id,
    lead_id: leadId,
    de_ordem: 9,
    para_ordem: 0,
    motivo: "Mandado da Base para o Farming",
    automatico: false,
    usuario_id: usuario.id,
  });

  revalidatePath("/leads/base");
  revalidatePath("/farming");
  revalidatePath(`/leads/${leadId}`);
  return null;
}

// Lead sem responsável (ex.: chegou de uma campanha, sem dono definido)
// pode ser "pego" por qualquer usuário com acesso ao Funil. Também vale
// pro SDR que marcou a reunião original "pegar de volta" um lead que foi
// transferido pro Closer (Follow após reunião / Oportunidades pro fim do
// mês, incluindo Repescagem futura) — Samuel foi explícito: a
// transferência pro Closer não é o problema, o SDR só precisa continuar
// conseguindo agir sobre o lead quando precisar.
export async function reivindicarLead(
  leadId: string,
  _estadoAnterior: EstadoFormulario,
  _formData: FormData
): Promise<EstadoFormulario> {
  const { supabase, usuario } = await contextoUsuario();

  const { data: lead, error: erroAtual } = await supabase
    .from("leads")
    .select("responsavel_id, nivel_ordem")
    .eq("id", leadId)
    .single();

  if (erroAtual || !lead) {
    return { erro: "Lead não encontrado" };
  }

  if (lead.responsavel_id === usuario.id) {
    return { erro: "Esse lead já é seu." };
  }

  if (lead.responsavel_id !== null) {
    const souSdrOriginal =
      NIVEIS_SDR_PEGA_DE_VOLTA.includes(lead.nivel_ordem) &&
      (await (async () => {
        const { data: primeiraReuniao } = await supabase
          .from("reunioes")
          .select("usuario_id")
          .eq("lead_id", leadId)
          .order("marcada_em", { ascending: true })
          .limit(1)
          .maybeSingle();
        return primeiraReuniao?.usuario_id === usuario.id;
      })());

    if (!souSdrOriginal) {
      return { erro: "Esse lead já tem responsável." };
    }
  }

  if (lead.responsavel_id !== null) {
    // Lead que já está com o Closer: a policy de UPDATE de leads barra o
    // SDR (sem dar erro, 0 linhas alteradas — o botão mostrava "Lead pego"
    // mas nada mudava). A troca precisa passar pela função do banco, que
    // confere a regra e é a única autorizada a fazer isso.
    const { error: erroRpc } = await supabase.rpc("reivindicar_lead_sdr_original", {
      p_lead_id: leadId,
    });
    if (erroRpc) {
      return { erro: erroRpc.message };
    }
  } else {
    // .select() de volta: se a policy barrar de novo, vem vazio em vez de
    // fingir que deu certo.
    const { data: atualizado, error } = await supabase
      .from("leads")
      .update({ responsavel_id: usuario.id })
      .eq("id", leadId)
      .is("responsavel_id", null)
      .select("id");

    if (error) {
      return { erro: mensagemAmigavel(error.code, error.message) };
    }
    if (!atualizado || atualizado.length === 0) {
      return { erro: "Não consegui pegar esse lead — alguém pode ter pego antes. Atualize a página." };
    }
  }

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

// Samuel (05/12/26): lead do formulário de tráfego (Veend) tem que ser atendido
// o mais rápido possível. A responsável recebe WhatsApp a cada 2 minutos até
// clicar em "Vou falar com o lead agora" — este é o clique. A regra de quem pode
// clicar (responsável ou admin) fica na função do banco.
export async function confirmarAtendimentoLead(
  leadId: string,
  _estadoAnterior: EstadoFormulario,
  _formData: FormData
): Promise<EstadoFormulario> {
  const { supabase } = await contextoUsuario();
  const { error } = await supabase.rpc("confirmar_atendimento_lead", { p_lead_id: leadId });
  if (error) {
    return { erro: error.message };
  }
  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  return { erro: null };
}

export type VendaExtra = {
  id: string;
  produto: string;
  valor_venda: number;
  vendido_em: string;
  recebimentos: { id: string; valor: number; recebido_em: string }[];
};

export type DetalhesLead = {
  lead: {
    id: string;
    nome: string;
    telefone_e164: string | null;
    telefone2_e164: string | null;
    telefone2_nome: string | null;
    email: string | null;
    documento: string | null;
    instagram: string | null;
    foto_url: string | null;
    origem: string | null;
    quem_indicou: string | null;
    indicacao_pega_em: string | null;
    produto: string | null;
    nivel_ordem: number;
    criterio_problema: string | null;
    criterio_urgencia: string;
    criterio_capacidade: string;
    status: string;
    valor_venda: number | null;
    receita_venda: number | null;
    vendido_em: string | null;
    declarado_em: string;
    responsavel_id: string | null;
    oportunidade_futura: boolean;
    motivo_base: string | null;
    motivo_base_detalhe: string | null;
    motivo_repescagem_futura: string | null;
    proposta_valor: number | null;
    proposta_enviada_em: string | null;
    proposta_observacao: string | null;
    proximo_follow_em: string | null;
    dia_follow: number | null;
    arquivado_em: string | null;
    imovel_id: string | null;
    unidade_id: string | null;
    imovel_captacao: boolean;
    venda_comissao_tipo: string | null;
    venda_comissao_valor: number | null;
    proposta_consorcio: PropostaConsorcio | null;
    sdr_abordagem_id: string | null;
    // Formulário de tráfego (Veend): como o lead foi classificado e o que respondeu.
    qualificacao_formulario: string | null;
    respostas_formulario: RespostasFormulario | null;
    anuncio_info: AnuncioLead | null;
    // Atendimento rápido (lead de tráfego): cobrança no WhatsApp até a responsável confirmar.
    atendimento_rapido: boolean;
    primeiro_contato_em: string | null;
  };
  niveis: NivelResumo[];
  interacoes: {
    id: string;
    tipo: string | null;
    canal: string | null;
    conteudo: string | null;
    ocorreu_em: string;
  }[];
  reunioes: {
    id: string;
    agendada_para: string;
    marcada_em: string;
    status: string;
    resultado: string | null;
    closer_id: string | null;
    usuario_id: string;
    reagendada: boolean;
    qualificada: boolean;
  }[];
  // Pagamentos já recebidos da venda (só CRMs em que a receita é por pagamento).
  recebimentos: { id: string; valor: number; recebido_em: string }[];
  // Novas compras do mesmo cliente (além da 1ª venda), cada uma com seus pagamentos.
  vendasExtras: VendaExtra[];
  nivelHistorico: {
    id: string;
    de_ordem: number;
    para_ordem: number;
    motivo: string | null;
    automatico: boolean;
    usuario_id: string | null;
    ocorreu_em: string;
  }[];
  usuarios: {
    id: string;
    nome: string;
    funcao: string | null;
    papel: string | null;
    foto_url: string | null;
    comissao_percentual: number | null;
    comissao_tipo: string | null;
    comissao_valor_fixo: number | null;
  }[];
  origens: { id: string; nome: string }[];
  produtos: string[];
  // Só relevante no imobiliário — lista pro seletor "Imóvel de interesse".
  imoveis: { id: string; titulo: string; bairro: string | null; cidade: string | null }[];
  souAdmin: boolean;
  // Dono da plataforma (Samuel) — só ele vê o botão "Indicação já pega".
  souDonoPlataforma: boolean;
  // Só pra mostrar o botão de "Script de ligação"/"Pré-qualificação" no
  // card — esses roteiros são coisa de SDR, não de Closer nem admin sem
  // função (ver components/botao-documento-externo.tsx).
  souSdr: boolean;
  publicoOrg: string;
  // Empresa de quem está olhando — usada pra escolher o roteiro de
  // pré-qualificação certo (cada CRM pode ter o seu).
  orgId: string;
  podeEditar: boolean;
  // Botão "Vou falar com o lead agora": só a responsável (ou admin) — igual à regra do banco.
  podeConfirmarAtendimento: boolean;
  podeReivindicar: boolean;
  nomeResponsavel: string | undefined;
  fotoResponsavel: string | null | undefined;
  nomeSdrOriginal: string | undefined;
  // Samuel (09/11/26): lead com dois SDRs — quem abordou e quem qualifica.
  nomeSdrAbordagem: string | undefined;
  // Só no CRM do Samuel: mostra o botão "Passar pra outro SDR" e a lista de quem pode receber.
  podePassarParaSdr: boolean;
  // Gerente da equipe do corretor responsável: pode trabalhar o lead e passar pra outro da equipe.
  souGerente: boolean;
  idsEquipeGerente: string[];
  opcoesSdrParaPassar: { id: string; nome: string }[];
  reuniaoAtiva: { id: string; agendada_para: string; closer_id: string | null } | null;
  reuniaoAnteriorPendente: boolean;
  numerosVisiveis: Record<number, number>;
  iscaResposta: {
    tempo_mercado: string | null;
    maior_desafio: string | null;
    prioridade: boolean | null;
    atuacao: string | null;
    disponibilidade_financeira: string | null;
  } | null;
  // Se a EMPRESA (org) já conectou o Google Calendar — controla se
  // "Salvar alterações" pode também prometer salvar na agenda (ver
  // components/editar-lead-form.tsx).
  googleCalendarConectado: boolean;
};

// Igual aos dados que app/(app)/leads/[id]/page.tsx busca pra montar a
// página cheia — só que devolvidos como dado puro (não JSX), pra dar pra
// chamar do cliente e montar o pop-up sem precisar de rota nova nenhuma
// (ver components/modal-lead.tsx). Rota nova foi o que causou o 404 real
// em produção da vez passada (rota interceptada do Next.js) — esse jeito
// não mexe em rota nenhuma, só busca dado.
export async function buscarDetalhesDoLead(
  leadId: string
): Promise<{ erro: string | null; dados: DetalhesLead | null }> {
  const { supabase, usuario } = await contextoUsuario();

  const [
    { data: lead },
    { data: niveisData },
    { data: interacoesData },
    { data: reunioesData },
    { data: nivelHistoricoData },
    { data: usuariosData },
    { data: origensData },
    { data: produtosData },
    { data: imoveisData },
    { data: iscaRespostaData },
    { data: googleCalendarConectadoData },
    { data: recebimentosData },
    { data: vendasExtrasData },
    { data: recebimentosExtrasData },
  ] = await Promise.all([
    supabase
      .from("leads")
      .select(
        "id, nome, telefone_e164, telefone2_e164, telefone2_nome, email, documento, instagram, foto_url, origem, quem_indicou, indicacao_pega_em, produto, nivel_ordem, criterio_problema, criterio_urgencia, criterio_capacidade, status, valor_venda, receita_venda, vendido_em, declarado_em, responsavel_id, usuario_id, oportunidade_futura, motivo_base, motivo_base_detalhe, motivo_repescagem_futura, proposta_valor, proposta_enviada_em, proposta_observacao, proximo_follow_em, dia_follow, arquivado_em, imovel_id, unidade_id, imovel_captacao, venda_comissao_tipo, venda_comissao_valor, proposta_consorcio, sdr_abordagem_id, funil, qualificacao_formulario, respostas_formulario, anuncio_info, atendimento_rapido, primeiro_contato_em"
      )
      .eq("id", leadId)
      .single(),
    supabase.from("niveis").select("ordem, nome, numerado, destacado").order("ordem"),
    supabase
      .from("interacoes")
      .select("id, tipo, canal, conteudo, ocorreu_em")
      .eq("lead_id", leadId)
      .is("excluido_em", null)
      .order("ocorreu_em", { ascending: false }),
    supabase
      .from("reunioes")
      .select("id, agendada_para, marcada_em, status, resultado, closer_id, usuario_id, reagendada, qualificada")
      .eq("lead_id", leadId)
      .order("agendada_para", { ascending: false }),
    supabase
      .from("nivel_historico")
      .select("id, de_ordem, para_ordem, motivo, automatico, usuario_id, ocorreu_em")
      .eq("lead_id", leadId)
      .order("ocorreu_em", { ascending: false }),
    supabase
      .from("usuarios")
      .select("id, nome, funcao, papel, foto_url, comissao_percentual, comissao_tipo, comissao_valor_fixo")
      .order("nome"),
    supabase.from("origens").select("id, nome").order("nome"),
    supabase.from("produtos").select("nome").order("nome"),
    supabase
      .from("imoveis")
      .select("id, titulo, bairro, cidade")
      .is("arquivado_em", null)
      .order("titulo"),
    supabase
      .from("isca_respostas")
      .select("tempo_mercado, maior_desafio, prioridade, atuacao, disponibilidade_financeira")
      .eq("lead_id", leadId)
      .maybeSingle(),
    supabase.rpc("google_calendar_esta_conectado"),
    supabase
      .from("venda_recebimentos")
      .select("id, valor, recebido_em")
      .eq("lead_id", leadId)
      .is("excluido_em", null)
      .is("venda_extra_id", null)
      .order("recebido_em", { ascending: true }),
    supabase
      .from("lead_vendas_extras")
      .select("id, produto, valor_venda, vendido_em")
      .eq("lead_id", leadId)
      .is("excluido_em", null)
      .order("vendido_em", { ascending: true }),
    supabase
      .from("venda_recebimentos")
      .select("id, valor, recebido_em, venda_extra_id")
      .eq("lead_id", leadId)
      .is("excluido_em", null)
      .not("venda_extra_id", "is", null)
      .order("recebido_em", { ascending: true }),
  ]);

  if (!lead) {
    return { erro: "Lead não encontrado", dados: null };
  }
  const recebimentos = (recebimentosData ?? []).map((r) => ({
    id: r.id as string,
    valor: Number(r.valor),
    recebido_em: r.recebido_em as string,
  }));
  const vendasExtras: VendaExtra[] = (vendasExtrasData ?? []).map((v) => ({
    id: v.id as string,
    produto: v.produto as string,
    valor_venda: Number(v.valor_venda),
    vendido_em: v.vendido_em as string,
    recebimentos: (recebimentosExtrasData ?? [])
      .filter((r) => r.venda_extra_id === v.id)
      .map((r) => ({ id: r.id as string, valor: Number(r.valor), recebido_em: r.recebido_em as string })),
  }));

  const googleCalendarConectado = googleCalendarConectadoData === true;
  const niveisDoBanco = ordenarNiveisDoFunil((niveisData ?? []) as NivelResumo[]);
  // Lead do funil Farming mostra os nomes das etapas do Farming.
  const niveis =
    (lead as { funil?: string | null }).funil === "farming" ? comNomesDoFarming(niveisDoBanco) : niveisDoBanco;
  const interacoes = interacoesData ?? [];
  const reunioes = reunioesData ?? [];
  const nivelHistorico = nivelHistoricoData ?? [];
  const usuarios = usuariosData ?? [];
  const origens = origensData ?? [];
  const produtos = (produtosData ?? []).map((p) => p.nome);
  const souAdmin = usuario.papel === "admin";
  const souSdr = usuario.funcao === "sdr";
  const souCloser = await souCloserAtivo(supabase, leadId, usuario.id);
  const reuniaoAtiva = reunioes.find((r) => r.status === "marcada") ?? null;
  const reuniaoAnteriorPendente = reunioes.some(
    (r) => r.status === "marcada" && new Date(r.agendada_para).getTime() < Date.now()
  );
  const idsEquipeGerente = souAdmin ? [] : await idsDaEquipeDoGerente(supabase, usuario.id);
  const souGerente = !souAdmin && lead.responsavel_id !== usuario.id && idsEquipeGerente.includes(lead.responsavel_id ?? "");
  const podeEditar = souAdmin || lead.responsavel_id === usuario.id || souCloser || souGerente;
  const sdrOriginalId = reunioes.length
    ? [...reunioes].sort(
        (a, b) => new Date(a.marcada_em).getTime() - new Date(b.marcada_em).getTime()
      )[0].usuario_id
    : // Inove Gôndolas não tem reunião: o SDR de origem é quem criou o lead.
      funilGondolas(usuario.publico_org_completo)
      ? ((lead as { usuario_id?: string | null }).usuario_id ?? null)
      : null;
  const nomeSdrOriginal = usuarios.find((u) => u.id === sdrOriginalId)?.nome;
  const nomeSdrAbordagem = usuarios.find(
    (u) => u.id === (lead as { sdr_abordagem_id?: string | null }).sdr_abordagem_id
  )?.nome;
  const podePassarParaSdr =
    empresaPodePassarLeadParaSdr(usuario) &&
    lead.responsavel_id !== null &&
    lead.status !== "vendido" &&
    lead.arquivado_em === null &&
    (souAdmin || lead.responsavel_id === usuario.id);
  const opcoesSdrParaPassar = podePassarParaSdr
    ? usuarios.filter((u) => u.funcao === "sdr" && u.id !== lead.responsavel_id).map((u) => ({ id: u.id, nome: u.nome }))
    : [];
  // Admin também pega o lead pra si quando ele não tem responsável
  // (Samuel pediu — antes só aparecia pra quem não era admin). E o SDR
  // que marcou a reunião original também pode "pegar de volta" um lead
  // que foi transferido pro Closer (Follow após reunião/Oportunidades,
  // incluindo Repescagem futura) — a transferência fica valendo, mas o
  // SDR não fica de mãos atadas se precisar mexer no lead de novo.
  const podeReivindicar =
    lead.responsavel_id === null ||
    (lead.responsavel_id !== usuario.id &&
      sdrOriginalId === usuario.id &&
      NIVEIS_SDR_PEGA_DE_VOLTA.includes(lead.nivel_ordem));
  const usuarioResponsavel = usuarios.find((u) => u.id === lead.responsavel_id);
  const nomeResponsavel = usuarioResponsavel?.nome;
  const fotoResponsavel = usuarioResponsavel?.foto_url;
  const numerosVisiveis = Object.fromEntries(numerarNiveis(niveis));

  return {
    erro: null,
    dados: {
      lead,
      niveis,
      interacoes,
      reunioes,
      recebimentos,
      vendasExtras,
      nivelHistorico,
      usuarios,
      origens,
      produtos,
      imoveis: imoveisData ?? [],
      souAdmin,
      souDonoPlataforma: usuario.super_admin === true,
      souSdr,
      publicoOrg: usuario.publico_org_completo,
      orgId: usuario.org_id,
      podeEditar,
      podeConfirmarAtendimento: souAdmin || lead.responsavel_id === usuario.id,
      podeReivindicar,
      nomeResponsavel,
      fotoResponsavel,
      nomeSdrOriginal,
      nomeSdrAbordagem,
      podePassarParaSdr,
      souGerente,
      idsEquipeGerente,
      opcoesSdrParaPassar,
      reuniaoAtiva,
      reuniaoAnteriorPendente,
      numerosVisiveis,
      iscaResposta: iscaRespostaData ?? null,
      googleCalendarConectado,
    },
  };
}

// Samuel (09/11/26): passa o lead de um SDR pro outro (quem abordou → quem
// qualifica). Quem fez a abordagem fica guardado no lead (ver gatilho
// registrar_sdr_abordagem no banco). Só no CRM do Samuel por enquanto.
export async function passarLeadParaSdr(leadId: string, novoSdrId: string): Promise<string | null> {
  const { supabase, usuario } = await contextoUsuario();
  if (!empresaPodePassarLeadParaSdr(usuario)) return "Essa opção não está disponível nessa empresa.";
  if (!novoSdrId) return "Escolha pra qual SDR passar o lead.";

  const { error } = await supabase.rpc("passar_lead_para_sdr", {
    p_lead_id: leadId,
    p_novo_sdr_id: novoSdrId,
  });
  if (error) return error.message;

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  return null;
}

// Cria (ou atualiza, se já existir) o evento na Google Agenda conectada
// da org — chamado pelo botão "Salvar no Google Agenda" no card do lead.
// A lógica de verdade (trocar/renovar token, chamar a API do Google)
// mora na Edge Function; aqui só repassa com o token de quem está
// logado.
export async function salvarReuniaoNoGoogleAgenda(
  reuniaoId: string
): Promise<{ erro: string | null; eventoUrl?: string }> {
  const { supabase } = await contextoUsuario();

  const { data, error } = await supabase.functions.invoke("google-calendar-criar-evento", {
    body: { reuniaoId },
  });

  if (error) {
    // O SDK do Supabase não devolve o corpo do erro direto — busca a
    // mensagem que a função mandou, se tiver.
    const corpo = await error.context?.json().catch(() => null);
    return { erro: corpo?.erro ?? error.message };
  }

  if (data?.erro) {
    return { erro: data.erro };
  }

  return { erro: null, eventoUrl: data?.eventoUrl };
}

// Busca a foto de perfil pública do Instagram do lead (API paga via
// RapidAPI) e guarda uma cópia no Storage — chamada automaticamente por
// atualizarLead quando o @ é cadastrado ou muda. A lógica de verdade
// mora na Edge Function; aqui só repassa com o token de quem está
// logado.
export async function buscarFotoInstagram(
  leadId: string
): Promise<{ erro: string | null; fotoUrl?: string }> {
  const { supabase } = await contextoUsuario();

  const { data, error } = await supabase.functions.invoke("buscar-foto-instagram", {
    body: { leadId },
  });

  if (error) {
    const corpo = await error.context?.json().catch(() => null);
    return { erro: corpo?.erro ?? error.message };
  }

  if (data?.erro) {
    return { erro: data.erro };
  }

  return { erro: null, fotoUrl: data?.fotoUrl };
}
