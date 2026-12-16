// Sucesso do Cliente (Samuel, 15/12/26): as 4 etapas do quadro, na ordem. Cliente sem etapa
// gravada (null) conta como Onboarding.
export const ETAPAS_SUCESSO = [
  { valor: "onboarding", nome: "Onboarding", descricao: "Cliente acabou de entrar" },
  { valor: "acompanhamento", nome: "Acompanhamento", descricao: "Em andamento, sendo acompanhado" },
  { valor: "renovacao", nome: "Renovação", descricao: "Perto de renovar" },
  { valor: "fidelizacao", nome: "Fidelização", descricao: "Cliente fiel, mantendo o vínculo" },
] as const;

export type EtapaSucesso = (typeof ETAPAS_SUCESSO)[number]["valor"];

export function etapaValida(valor: string): valor is EtapaSucesso {
  return ETAPAS_SUCESSO.some((e) => e.valor === valor);
}
