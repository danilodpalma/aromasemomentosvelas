// lib/estoqueInsumosDb.ts
// Estoque de insumos no banco (somente nas rotas de API). O saldo de cada
// insumo (Insumo.stock) é sempre recalculado a partir dos movimentos.
import type { Prisma, PrismaClient } from "@prisma/client";
import { baixasDaProducao, chaveInsumo, compraDaEntrada, entradasDaCompra } from "./estoqueInsumos";

type Db = PrismaClient | Prisma.TransactionClient;

/** Parâmetro com o momento da contagem inicial de insumos (liga a baixa na produção). */
export const CATEGORIA_INICIO_INSUMOS = "estoqueInsumosInicio";

export async function inicioControleInsumos(db: Db): Promise<Date | null> {
  const param = await db.productType.findFirst({ where: { category: CATEGORIA_INICIO_INSUMOS } });
  const data = param ? new Date(param.name) : null;
  return data && !Number.isNaN(data.getTime()) ? data : null;
}

/** Recalcula Insumo.stock = soma dos movimentos (dos insumos informados). */
export async function recalcularEstoqueInsumos(db: Db, insumoIds: number[]) {
  const ids = [...new Set(insumoIds)];
  if (ids.length === 0) return;
  const somas = await db.movimentoInsumo.groupBy({
    by: ["insumoId"],
    where: { insumoId: { in: ids } },
    _sum: { quantidade: true },
  });
  const porId = new Map(somas.map((s) => [s.insumoId, Math.round((s._sum.quantidade ?? 0) * 1000) / 1000]));
  for (const id of ids) {
    await db.insumo.update({ where: { id }, data: { stock: porId.get(id) ?? 0 } });
  }
}

export async function saldosInsumos(db: Db): Promise<Map<number, number>> {
  const somas = await db.movimentoInsumo.groupBy({ by: ["insumoId"], _sum: { quantidade: true } });
  return new Map(somas.map((s) => [s.insumoId, s._sum.quantidade ?? 0]));
}

/**
 * Refaz as entradas de estoque de uma compra: só compras Aprovadas/Recebidas
 * dão entrada. Chamar depois de criar/editar a compra.
 */
export async function sincronizarEstoqueDaCompra(
  db: Db,
  compra: { id: number; data: Date; status: string; itens: Array<{ insumoId: number; quantidade: number }> },
) {
  const anteriores = await db.movimentoInsumo.findMany({ where: { compraId: compra.id }, select: { insumoId: true } });
  await db.movimentoInsumo.deleteMany({ where: { compraId: compra.id } });
  const entradas = compraDaEntrada(compra.status) ? entradasDaCompra(compra.itens) : [];
  if (entradas.length) {
    await db.movimentoInsumo.createMany({
      data: entradas.map((e) => ({ data: compra.data, insumoId: e.insumoId, quantidade: e.quantidade, tipo: "compra", compraId: compra.id })),
    });
  }
  await recalcularEstoqueInsumos(db, [...anteriores.map((a) => a.insumoId), ...entradas.map((e) => e.insumoId)]);
}

/**
 * Baixa os insumos de uma produção concluída — só depois da contagem inicial
 * de insumos. Devolve os insumos do modelo que não existem no cadastro.
 */
export async function baixarInsumosDaProducao(
  db: Db,
  producao: { id: number; consumos: Array<{ insumoNome: string; quantidade: number }> },
  data: Date,
) {
  if (!(await inicioControleInsumos(db))) return { desconhecidos: [] as string[] };
  const insumos = await db.insumo.findMany({ select: { id: true, name: true } });
  const idPorChave = new Map(insumos.map((i) => [chaveInsumo(i.name), i.id]));
  const { baixas, desconhecidos } = baixasDaProducao(producao.consumos, idPorChave);
  if (baixas.length) {
    await db.movimentoInsumo.createMany({
      data: baixas.map((b) => ({ data, insumoId: b.insumoId, quantidade: b.quantidade, tipo: "producao", producaoId: producao.id })),
    });
    await recalcularEstoqueInsumos(db, baixas.map((b) => b.insumoId));
  }
  return { desconhecidos };
}

/** Insumos com movimento ligado a uma compra/produção (para recalcular depois de excluir). */
export async function insumosDosMovimentos(db: Db, where: { compraId?: number; producaoId?: number }) {
  const movimentos = await db.movimentoInsumo.findMany({ where, select: { insumoId: true } });
  return movimentos.map((m) => m.insumoId);
}
