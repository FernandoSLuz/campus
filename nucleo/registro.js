// Persistence is optional. Browser hosts share only the in-memory registry.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { criarLivro } from "./livro.js";
export { criarLivro, VERSAO_DO_LIVRO } from "./livro.js";

export function caminhoPadrao(env = process.env) {
  if (env.CAMPUS_ESTADO) return join(env.CAMPUS_ESTADO, "livro.json");
  const base = env.XDG_STATE_HOME || join(homedir(), ".local", "state");
  const current = join(base, "campus", "livro.json");
  const legacy = join(base, "t3-campus", "livro.json");
  // Keep existing room positions without moving or rewriting an old install.
  return !existsSync(current) && existsSync(legacy) ? legacy : current;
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
