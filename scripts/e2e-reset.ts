import { rmSync } from "node:fs";
import path from "node:path";

/**
 * Apaga o banco do E2E antes de subir o servidor (specs/user-auth — cada
 * execução parte de um banco vazio e a conta do E2E é recriada pelo
 * `globalSetup`).
 *
 * Caminho cruzado por plataforma: nada de `rm -f` no script npm.
 */
const REPO_ROOT = path.resolve(import.meta.dir, "..");
const dbPath = path.resolve(REPO_ROOT, process.env.DATABASE_PATH ?? "data/e2e.db");

for (const suffix of ["", "-shm", "-wal"]) {
  rmSync(`${dbPath}${suffix}`, { force: true });
}

console.log(`[e2e] banco removido: ${dbPath}`);
