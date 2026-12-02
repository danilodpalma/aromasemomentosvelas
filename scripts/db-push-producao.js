// scripts/db-push-producao.js
// Aplica o schema do Prisma no banco de PRODUÇÃO (.env.producao).
// O `npx prisma db push` comum usa o .env (banco de desenvolvimento).
// Uso: npm run db:push:prod            → mostra o que mudaria (não altera nada)
//      npm run db:push:prod -- --aplicar → aplica em produção
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const raiz = path.join(__dirname, "..");
const arquivo = path.join(raiz, ".env.producao");
if (!fs.existsSync(arquivo)) {
  console.error("Arquivo .env.producao não encontrado.");
  process.exit(1);
}
const prod = Object.fromEntries(
  fs
    .readFileSync(arquivo, "utf8")
    .split(/\r?\n/)
    .filter((linha) => /^[A-Z_]+\s*=/.test(linha))
    .map((linha) => {
      const i = linha.indexOf("=");
      return [linha.slice(0, i).trim(), linha.slice(i + 1).trim().replace(/^"|"$/g, "")];
    }),
);

// Variáveis do processo têm prioridade sobre o .env no Prisma.
const env = { ...process.env, DATABASE_URL: prod.DATABASE_URL, DIRECT_URL: prod.DIRECT_URL };
const aplicar = process.argv.includes("--aplicar");
const destino = new URL(prod.DIRECT_URL || prod.DATABASE_URL);
console.log(`Banco de PRODUÇÃO: ${destino.hostname} (${destino.username.replace(/\..*/, ".***")})\n`);

if (!aplicar) {
  console.log("Diferenças entre o schema e a produção (nada será alterado):\n");
  const diff = spawnSync(
    "npx",
    ["prisma", "migrate", "diff", "--from-schema-datasource", "prisma/schema.prisma", "--to-schema-datamodel", "prisma/schema.prisma", "--script"],
    { cwd: raiz, env, stdio: "inherit", shell: true },
  );
  console.log("\nPara aplicar: npm run db:push:prod -- --aplicar");
  process.exit(diff.status ?? 1);
}

const push = spawnSync("npx", ["prisma", "db", "push", "--skip-generate"], {
  cwd: raiz,
  env,
  stdio: "inherit",
  shell: true,
});
process.exit(push.status ?? 1);
