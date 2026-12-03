// lib/estoqueDb.ts
// Estoque de produtos prontos no banco (somente nas rotas de API).
import type { Prisma, PrismaClient } from "@prisma/client";
import { chaveModelo, saidasDaVenda, vendaControlada } from "./estoque";

type Db = PrismaClient | Prisma.TransactionClient;

/** Parâmetro com o momento da contagem inicial (início do controle). */
export const CATEGORIA_INICIO = "estoqueProntosInicio";

export async function inicioDoControle(db: Db): Promise<Date | null> {
  const param = await db.productType.findFirst({ where: { category: CATEGORIA_INICIO } });
  const data = param ? new Date(param.name) : null;
  return data && !Number.isNaN(data.getTime()) ? data : null;
}

export async function saldosPorModelo(db: Db): Promise<Map<number, number>> {
  const grupos = await db.movimentoEstoque.groupBy({ by: ["modeloId"], _sum: { quantidade: true } });
  return new Map(grupos.map((g) => [g.modeloId, g._sum.quantidade ?? 0]));
}

async function modeloIdPorChave(db: Db) {
  const modelos = await db.modelo.findMany({ select: { id: true, nome: true } });
  return new Map(modelos.map((m) => [chaveModelo(m.nome), m.id]));
}

/**
 * Refaz as saídas de estoque de uma venda (criar/editar). Vendas lançadas
 * antes da contagem inicial e canceladas não mexem no estoque.
 */
export async function sincronizarEstoqueDaVenda(
  db: Db,
  venda: {
    id: number;
    createdAt: Date;
    dataVenda: Date;
    status: string;
    modeloVela: string;
    quantidade: number;
    itens: Array<{ modeloVela: string; quantidade: number }>;
  },
) {
  await db.movimentoEstoque.deleteMany({ where: { vendaId: venda.id } });
  const inicio = await inicioDoControle(db);
  if (!vendaControlada(venda.createdAt, inicio)) return;
  const { saidas } = saidasDaVenda(venda, await modeloIdPorChave(db));
  if (saidas.length === 0) return;
  await db.movimentoEstoque.createMany({
    data: saidas.map((saida) => ({
      data: venda.dataVenda,
      modeloId: saida.modeloId,
      quantidade: saida.quantidade,
      tipo: "venda",
      vendaId: venda.id,
    })),
  });
}

export async function removerEstoqueDaVenda(db: Db, vendaId: number) {
  await db.movimentoEstoque.deleteMany({ where: { vendaId } });
}
