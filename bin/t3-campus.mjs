#!/usr/bin/env node
// Ponto de entrada do comando `t3-campus` (campo `bin` de package.json).

import { principal } from "../servidor/campus.mjs";

principal().catch((erro) => {
  console.error(`Campus could not start: ${erro.message}`);
  process.exit(1);
});
