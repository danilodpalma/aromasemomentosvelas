// scripts/migrar-pavio-metro.js
// Pavio comprado por metro passa a guardar o custo DO METRO (antes era o metro
// ÷ 10, um pedaço de 10 cm). O modelo informa o comprimento (padrão 10 cm), então
// o custo dos modelos não muda. Só corrige quem ainda está no formato antigo:
// rodar de novo não altera nada.
//   node scripts/migrar-pavio-metro.js            → banco do .env (dev)
//   node scripts/migrar-pavio-metro.js --producao → banco do .env.producao
//   (sem --aplicar só mostra o que mudaria)
const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("@prisma/client");

const raiz = path.join(__dirname, "..");
const producao = process.argv.includes("--producao");
const aplicar = process.argv.includes("--aplicar");

function lerEnv(arquivo) {
  return Object.fromEntries(
    fs
      .readFileSync(path.join(raiz, arquivo), "utf8")
      .split(/\r?\n/)
      .filter((l) => /^[A-Z_]+\s*=/.test(l))
      .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]),
  );
}

const env = lerEnv(producao ? ".env.producao" : ".env");
const prisma = new PrismaClient({ datasources: { db: { url: env.DIRECT_URL || env.DATABASE_URL } } });

(async () => {
  console.log(`Banco: ${producao ? "PRODUÇÃO" : "desenvolvimento"} · ${aplicar ? "APLICANDO" : "só simulação"}`);
  const pavios = await prisma.insumo.findMany({
    where: { name: { contains: "pavio", mode: "insensitive" } },
    select: { id: true, name: true, unit: true, unitCost: true, purchaseCost: true, purchasedQuantity: true },
  });
  const corrigir = pavios.filter((p) => {
    const porMetro = ["mt", "m"].includes(String(p.unit ?? "").toLowerCase());
    if (!porMetro || !(p.purchasedQuantity > 0)) return false;
    const metro = p.purchaseCost / p.purchasedQuantity;
    return Math.abs(p.unitCost * 10 - metro) < 1e-6; // ainda no formato "÷ 10"
  });
  if (corrigir.length === 0) {
    console.log("Nada a corrigir.");
  }
  for (const p of corrigir) {
    const metro = p.purchaseCost / p.purchasedQuantity;
    console.log(`  ${p.name}: R$ ${p.unitCost.toFixed(4)} (10 cm) → R$ ${metro.toFixed(4)} por metro`);
    if (aplicar) await prisma.insumo.update({ where: { id: p.id }, data: { unitCost: metro } });
  }
  if (!aplicar && corrigir.length) console.log("\nPara aplicar: acrescente --aplicar");
  await prisma.$disconnect();
})().catch(async (e) => {
  console.error("ERRO:", e.message);
  await prisma.$disconnect();
  process.exit(1);
});
