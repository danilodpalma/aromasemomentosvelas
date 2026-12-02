// scripts/copiar-producao-para-dev.js
// Copia os dados do banco de PRODUÇÃO (.env.producao) para o banco de
// DESENVOLVIMENTO (.env). Produção é só LIDA; o banco de dev é APAGADO e
// recarregado. Uso: npm run db:copiar-producao
//
// Travas: os dois bancos precisam ser diferentes, e o destino nunca pode ser
// o banco configurado em .env.producao.
const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("@prisma/client");

const raiz = path.join(__dirname, "..");

function lerEnv(arquivo) {
  const caminho = path.join(raiz, arquivo);
  if (!fs.existsSync(caminho)) throw new Error(`Arquivo ${arquivo} não encontrado.`);
  return Object.fromEntries(
    fs
      .readFileSync(caminho, "utf8")
      .split(/\r?\n/)
      .filter((linha) => /^[A-Z_]+\s*=/.test(linha))
      .map((linha) => {
        const i = linha.indexOf("=");
        return [linha.slice(0, i).trim(), linha.slice(i + 1).trim().replace(/^"|"$/g, "")];
      }),
  );
}

const projeto = (url) => new URL(url).username; // "postgres.<ref do projeto>"

// Ordem respeita as ligações entre tabelas (pais antes dos filhos).
// LoginCode fica de fora: são códigos de login temporários.
const TABELAS = [
  "user",
  "productType",
  "insumo",
  "modelo",
  "cliente",
  "kit",
  "kitItem",
  "venda",
  "vendaItem",
  "compra",
  "compraItem",
  "sale",
];

async function main() {
  const prod = lerEnv(".env.producao");
  const dev = lerEnv(".env");
  const urlProd = prod.DIRECT_URL || prod.DATABASE_URL;
  const urlDev = dev.DIRECT_URL || dev.DATABASE_URL;
  if (!urlProd || !urlDev) throw new Error("DATABASE_URL/DIRECT_URL ausente em .env ou .env.producao.");
  if (projeto(urlProd) === projeto(urlDev)) {
    throw new Error("O .env aponta para o MESMO banco de produção. Nada foi feito.");
  }

  const origem = new PrismaClient({ datasources: { db: { url: urlProd } } });
  const destino = new PrismaClient({ datasources: { db: { url: urlDev } } });

  try {
    const dados = {};
    for (const tabela of TABELAS) dados[tabela] = await origem[tabela].findMany();

    await destino.$transaction(
      async (tx) => {
        for (const tabela of [...TABELAS].reverse()) await tx[tabela].deleteMany();
        for (const tabela of TABELAS) {
          if (dados[tabela].length) await tx[tabela].createMany({ data: dados[tabela] });
        }
      },
      { timeout: 120000, maxWait: 20000 },
    );

    // Os ids foram copiados: ajusta os contadores para os próximos cadastros.
    const modelos = {
      user: "User", productType: "ProductType", insumo: "Insumo", modelo: "Modelo",
      cliente: "Cliente", kit: "Kit", kitItem: "KitItem", venda: "Venda",
      vendaItem: "VendaItem", compra: "Compra", compraItem: "CompraItem", sale: "Sale",
    };
    for (const tabela of TABELAS) {
      const nome = modelos[tabela];
      await destino.$executeRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('"${nome}"', 'id'), COALESCE((SELECT MAX(id) FROM "${nome}"), 0) + 1, false)`,
      );
    }

    console.log("Tabela        produção   dev");
    let ok = true;
    for (const tabela of TABELAS) {
      const [a, b] = await Promise.all([origem[tabela].count(), destino[tabela].count()]);
      if (a !== b) ok = false;
      console.log(`${tabela.padEnd(12)} ${String(a).padStart(9)} ${String(b).padStart(5)}${a === b ? "" : "  ← diferente"}`);
    }
    console.log(ok ? "\nCópia concluída: contagens iguais." : "\nATENÇÃO: há contagens diferentes.");
  } finally {
    await Promise.all([origem.$disconnect(), destino.$disconnect()]);
  }
}

main().catch((error) => {
  console.error("ERRO:", error.message);
  process.exit(1);
});
