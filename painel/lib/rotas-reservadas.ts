// Nomes que já são páginas do sistema (primeiro pedaço do endereço). Usado em dois
// lugares:
//  1) ao criar uma isca/formulário, pra o link dela não "roubar" uma página do sistema;
//  2) no proxy.ts, que deixa o visitante deslogado abrir direto o link público de
//     um formulário (sem checar login nem consultar o banco) — por isso a lista
//     precisa ter TODA pasta de primeiro nível dentro de app/ e app/(app)/.
// >>> Criou uma página nova de primeiro nível (ex.: app/(app)/relatorios)? Coloque o
// nome dela aqui, senão o visitante deslogado não é mandado pro login nela.
export const ROTAS_RESERVADAS = new Set([
  // app/
  "aula",
  "conta-suspensa",
  "jornada",
  "login",
  "privacidade",
  "representante",
  "sem-acesso",
  "whatsapp",
  // app/(app)/
  "atividades",
  "bonus-sdr",
  "cartas-contempladas",
  "configuracoes",
  "dashboard",
  "empresas",
  "farming",
  "imoveis",
  "integracoes",
  "iscas",
  "leads",
  "perfil",
  "representantes",
  "reunioes",
  "rotina",
  "sucesso-do-cliente",
  "usuarios",
  // reservadas por segurança
  "api",
  "manifest",
  "sw",
]);
