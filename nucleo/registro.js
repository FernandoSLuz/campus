// O livro de vagas: a memória que faz nada mudar de lugar. Guarda, por grupo, duas coisas:
//  - ordinal: um número dado na primeira vez que o id aparece e nunca mais alterado nem reaproveitado
//    (é dele que sai o tom de cada ambiente, projeto e modelo);
//  - vaga: a posição de uma sala no andar (e de um prédio no campus). Enquanto a sala existe, a vaga é dela;
//    quando vai para o arquivo a vaga fica livre mas lembrada, e quem chega não a toma enquanto houver outra
//    livre abaixo do teto: a thread que acorda volta para a mesma.
// Nada aqui sai da ordem de uma lista: o resultado depende só do que já estava escrito no livro.
// O arquivo mora fora do repositório, na pasta de estado do usuário.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export const VERSAO_DO_LIVRO = 1;

export function caminhoPadrao(env = process.env) {
  if (env.CAMPUS_ESTADO) return join(env.CAMPUS_ESTADO, "livro.json");
  const base = env.XDG_STATE_HOME || join(homedir(), ".local", "state");
  const current = join(base, "campus", "livro.json");
  const legacy = join(base, "t3-campus", "livro.json");
  // Keep existing room positions without moving or rewriting an old install.
  return !existsSync(current) && existsSync(legacy) ? legacy : current;
}

/** Livro em memória. `salvo` é o que `exportar` devolveu numa execução anterior. */
export function criarLivro(salvo = null) {
  const grupos = new Map();
  let sujo = false;
  if (salvo) {
    if (salvo.versao !== VERSAO_DO_LIVRO) throw new Error(`unsupported registry version ${salvo.versao}, expected ${VERSAO_DO_LIVRO}`);
    for (const [nome, g] of Object.entries(salvo.grupos ?? {})) {
      grupos.set(nome, { ordinais: new Map(Object.entries(g.ordinais ?? {})), vagas: new Map(Object.entries(g.vagas ?? {})), ultimas: new Map(Object.entries(g.ultimas ?? {})) });
    }
  }
  const grupo = (nome) => {
    if (!grupos.has(nome)) grupos.set(nome, { ordinais: new Map(), vagas: new Map(), ultimas: new Map() });
    return grupos.get(nome);
  };
  return {
    ordinal(nome, id) {
      const g = grupo(nome);
      if (!g.ordinais.has(id)) {
        g.ordinais.set(id, g.ordinais.size);
        sujo = true;
      }
      return g.ordinais.get(id);
    },
    /**
     * A vaga de `id`: a que já tem; senão a última que teve, se está livre; senão a menor livre. Com `teto`, quem
     * chega pula as vagas lembradas de quem saiu (a sala arquivada que acorda volta para a dela), enquanto houver
     * vaga livre e não lembrada abaixo do teto; passado o teto, toma a menor livre e a lembrança dela se apaga.
     */
    vaga(nome, id, { teto = 0 } = {}) {
      const g = grupo(nome);
      if (g.vagas.has(id)) return g.vagas.get(id);
      const ocupadas = new Set(g.vagas.values());
      let v = g.ultimas.get(id);
      if (v === undefined || ocupadas.has(v)) {
        const lembradas = new Set([...g.ultimas].filter(([outro]) => outro !== id).map(([, u]) => u));
        for (v = 0; v < teto && (ocupadas.has(v) || lembradas.has(v)); v++);
        if (v >= teto) for (v = 0; ocupadas.has(v); v++);
        for (const [outro, u] of g.ultimas) if (u === v && outro !== id) g.ultimas.delete(outro);
      }
      g.vagas.set(id, v);
      g.ultimas.delete(id);
      sujo = true;
      return v;
    },
    /** Solta a vaga de `id`. Com `esquecer`, não guarda a última (para quem não volta, como um subagente). */
    soltar(nome, id, { esquecer = false } = {}) {
      const g = grupo(nome);
      if (!g.vagas.has(id)) return;
      if (!esquecer) g.ultimas.set(id, g.vagas.get(id));
      g.vagas.delete(id);
      sujo = true;
    },
    /** Esvazia um grupo inteiro (vagas e últimas) e o tira do livro. */
    esvaziar(nome) {
      if (!grupos.has(nome)) return;
      grupos.delete(nome);
      sujo = true;
    },
    /** Quem tem vaga num grupo agora. */
    ocupantes(nome) {
      return [...grupo(nome).vagas.keys()];
    },
    get sujo() {
      return sujo;
    },
    exportar({ markSaved = true } = {}) {
      const saida = {};
      for (const [nome, g] of [...grupos].sort(([a], [b]) => (a < b ? -1 : 1))) {
        saida[nome] = { ordinais: Object.fromEntries(g.ordinais), vagas: Object.fromEntries(g.vagas), ultimas: Object.fromEntries(g.ultimas) };
      }
      if (markSaved) sujo = false;
      return { versao: VERSAO_DO_LIVRO, grupos: saida };
    },
  };
}

/** Livro guardado em disco. Arquivo ausente começa vazio; arquivo estragado é erro, não recomeço. */
export function abrirLivro(caminho = caminhoPadrao()) {
  let salvo = null;
  try {
    salvo = JSON.parse(readFileSync(caminho, "utf8"));
  } catch (erro) {
    if (erro.code !== "ENOENT") throw new Error(`could not read the room registry at ${caminho}: ${erro.message}`);
  }
  const livro = criarLivro(salvo);
  return Object.assign(livro, {
    caminho,
    /** Grava só se algo mudou, por arquivo temporário e troca de nome, para nunca deixar meio livro. */
    gravar() {
      if (!livro.sujo) return false;
      mkdirSync(dirname(caminho), { recursive: true });
      const temporario = `${caminho}.${process.pid}.tmp`;
      writeFileSync(temporario, JSON.stringify(livro.exportar()), { mode: 0o600 });
      renameSync(temporario, caminho);
      return true;
    },
  });
}
