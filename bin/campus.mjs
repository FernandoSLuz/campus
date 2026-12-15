#!/usr/bin/env node
// Campus command-line entry point.

import { principal } from "../servidor/campus.mjs";

principal().catch((erro) => {
  console.error(`Campus could not start: ${erro.message}`);
  process.exit(1);
});
