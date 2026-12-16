// Saúde do cliente SUGERIDA pelo sistema (Samuel, 16/12/26). Não troca o status que o Samuel
// marcou: só mostra uma sugestão com os motivos, e ele aceita com um clique. Conta simples e
// explicável, sem inteligência artificial: começa em 100 e desconta pelos sinais de abandono.
export type EntradaSaude = {
  diasSemContato: number | null;
  encontrosAtrasados: number;
  engajamento: string | null;
  proximoContatoAtrasadoDias: number | null;
  ultimaNota: number | null;
  diasParaPrazo: number | null;
  renovacao: string | null;
  diasDeCasa: number | null;
};

export type SaudeSugerida = {
  nivel: "ok" | "atencao" | "risco";
  pontos: number;
  motivos: string[];
};

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

export function sugerirSaude(e: EntradaSaude): SaudeSugerida {
  let pontos = 100;
  const motivos: string[] = [];

  if (e.diasSemContato !== null) {
    if (e.diasSemContato >= 15) {
      pontos -= 35;
      motivos.push(`${e.diasSemContato} dias sem nenhum contato`);
    } else if (e.diasSemContato >= 10) {
      pontos -= 25;
      motivos.push(`${e.diasSemContato} dias sem contato`);
    } else if (e.diasSemContato >= 5) {
      pontos -= 10;
      motivos.push(`${e.diasSemContato} dias sem contato`);
    }
  }

  if (e.encontrosAtrasados >= 3) {
    pontos -= 25;
    motivos.push(`${plural(e.encontrosAtrasados, "encontro atrasado", "encontros atrasados")}`);
  } else if (e.encontrosAtrasados >= 1) {
    pontos -= 10;
    motivos.push(`${plural(e.encontrosAtrasados, "encontro atrasado", "encontros atrasados")}`);
  }

  if (e.engajamento === "baixo") {
    pontos -= 25;
    motivos.push("engajamento baixo");
  } else if (e.engajamento === "medio") {
    pontos -= 8;
    motivos.push("engajamento médio");
  }

  if (e.proximoContatoAtrasadoDias !== null && e.proximoContatoAtrasadoDias > 3) {
    pontos -= 10;
    motivos.push(`próximo contato atrasado há ${plural(e.proximoContatoAtrasadoDias, "dia", "dias")}`);
  }

  if (e.ultimaNota !== null) {
    if (e.ultimaNota <= 6) {
      pontos -= 25;
      motivos.push(`deu nota ${e.ultimaNota} na pesquisa`);
    } else if (e.ultimaNota <= 8) {
      pontos -= 5;
    } else {
      pontos += 5;
    }
  }

  if (e.diasParaPrazo !== null && e.diasParaPrazo < 0 && e.renovacao !== "renovou" && e.renovacao !== "nao_renovou") {
    pontos -= 20;
    motivos.push("prazo vencido sem renovação");
  }

  pontos = Math.max(0, Math.min(100, pontos));
  const nivel = pontos >= 75 ? "ok" : pontos >= 50 ? "atencao" : "risco";
  return { nivel, pontos, motivos };
}
