import type { AtividadeRotina } from "@/lib/rotina/atividades";

// Rotina pessoal do dono da plataforma (Samuel, 06/12/26). Só aparece pra
// quem é super_admin, numa aba ao lado da "Rotina SDR" — os SDRs e os outros
// admins não veem nada disso. Ele vai passando as atividades pelo chat e a
// lista cresce aqui. Os ids começam com "dono_" pra nunca se misturar com a
// marcação da rotina do SDR (as duas usam a mesma tabela rotina_diaria_status).
export const PREFIXO_ROTINA_DONO = "dono_";

export const ATIVIDADES_ROTINA_DONO: readonly AtividadeRotina[] = [
  {
    id: "dono_olhar_agenda",
    hora: "08:00",
    titulo: "Olhar a minha agenda",
    desc: "Ver os compromissos e as reuniões do dia.",
    cor: "blue",
  },
  {
    id: "dono_postar_conteudo_anuncio",
    hora: "",
    titulo: "Postar conteúdo e fazer anúncio",
    desc: "Publicar o conteúdo do dia e subir ou ajustar os anúncios.",
    cor: "violet",
  },
];
