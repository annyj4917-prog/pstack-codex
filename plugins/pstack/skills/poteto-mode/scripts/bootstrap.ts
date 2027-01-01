import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
export function ensureDependenciesInstalled() {
  return require("./commander.cjs");
}
export async function loadCommander() {
  return ensureDependenciesInstalled();
}
