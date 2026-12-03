// scripts/classificar-insumos.js
// Aplica a sugestão de controle/categoria pelo nome (mesma regra da tela de
// insumos: lib/estoqueInsumos.ts → sugerirControle) nos insumos que ainda estão
// no padrão "Sem controle / Insumo" — não sobrescreve o que já foi ajustado.
// "Por embalagem" recebe o conteúdo da embalagem = quantidade comprada do cadastro.
//   node scripts/classificar-insumos.js            → banco do .env (dev), simulação
//   node scripts/classificar-insumos.js --producao → banco do .env.producao, simulação
//   acrescente --aplicar para gravar
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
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

// Compila a regra do sistema (TypeScript) para usar a mesma lógica da tela.
const saida = fs.mkdtempSync(path.join(os.tmpdir(), "classificar-"));
const tsc = spawnSync(
  `npx tsc lib/estoqueInsumos.ts --outDir "${saida}" --module commonjs --target es2019 --skipLibCheck`,
  { cwd: raiz, shell: true, encoding: "utf8" },
);
if (tsc.status !== 0) {
  console.error("Falha ao compilar a regra:", tsc.stdout || tsc.stderr);
  process.exit(1);
}
const { sugerirControle } = require(path.join(saida, "estoqueInsumos.js"));

const env = lerEnv(producao ? ".env.producao" : ".env");
const prisma = new PrismaClient({ datasources: { db: { url: env.DIRECT_URL || env.DATABASE_URL } } });

(async () => {
  console.log(`Banco: ${producao ? "PRODUÇÃO" : "desenvolvimento"} · ${aplicar ? "APLICANDO" : "só simulação"}`);
  const insumos = await prisma.insumo.findMany({
    where: { controle: "sem_controle", categoria: "insumo" },
    select: { id: true, name: true, purchasedQuantity: true, conteudoEmbalagem: true },
    orderBy: { name: "asc" },
  });
  const mudancas = insumos
    .map((i) => ({ insumo: i, sugestao: sugerirControle(i.name) }))
    .filter(({ sugestao }) => sugestao.controle !== "sem_controle" || sugestao.categoria !== "insumo");

  const resumo = {};
  for (const { insumo, sugestao } of mudancas) {
    const chave = `${sugestao.categoria} / ${sugestao.controle}`;
    (resumo[chave] = resumo[chave] || []).push(insumo.name.trim());
    if (aplicar) {
      const conteudo =
        sugestao.controle === "embalagem" && insumo.conteudoEmbalagem == null && insumo.purchasedQuantity > 0
          ? insumo.purchasedQuantity
          : insumo.conteudoEmbalagem;
      await prisma.insumo.update({
        where: { id: insumo.id },
        data: { controle: sugestao.controle, categoria: sugestao.categoria, conteudoEmbalagem: conteudo },
      });
    }
  }
  for (const [chave, nomes] of Object.entries(resumo)) {
    console.log(`\n${chave} (${nomes.length}): ${nomes.join(" | ")}`);
  }
  console.log(`\nTotal: ${mudancas.length} insumo(s)${aplicar ? " atualizados" : " seriam atualizados"}.`);
  if (!aplicar && mudancas.length) console.log("Para aplicar: acrescente --aplicar");
  await prisma.$disconnect();
  fs.rmSync(saida, { recursive: true, force: true });
})().catch(async (e) => {
  console.error("ERRO:", e.message);
  await prisma.$disconnect();
  process.exit(1);
});
