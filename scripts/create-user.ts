import { randomBytes } from "node:crypto";
import {
  AccountsError,
  createUser,
  normalizeEmail,
  type UserRole,
} from "../apps/server/src/services/accounts";
import { createDb } from "../apps/server/src/db/index";

/**
 * Cria uma conta direto no SQLite local (specs/user-auth — sem autocadastro:
 * contas nascem por convite do administrador ou por esta ferramenta).
 *
 *   bun run auth:create <e-mail> <nome> [senha] [--member]
 *
 * Sem senha, gera e imprime uma temporária. Papel padrão: `admin` (use
 * `--member` para conta comum). O caminho do banco vem de `DATABASE_PATH`
 * (padrão: data/ontarget.db).
 */

const args = process.argv.slice(2);
const member = args.includes("--member");
const [emailArg, nameArg, passwordArg] = args.filter((arg) => arg !== "--member");

if (!emailArg || !nameArg) {
  console.log("Use: bun run auth:create <e-mail> <nome> [senha] [--member]");
  process.exit(1);
}

const db = createDb();
const email = normalizeEmail(emailArg);
const password = passwordArg ?? `convite-${randomBytes(9).toString("base64url")}`;
const role: UserRole = member ? "member" : "admin";

try {
  const user = await createUser(db, { email, name: nameArg, password, role });
  console.log(`Conta criada: ${user.email} (${user.name}) — papel ${user.role}.`);
} catch (error) {
  if (error instanceof AccountsError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}

console.log(`Senha: ${password}`);
console.log("Guarde-a: ela não é exibida de novo.");
