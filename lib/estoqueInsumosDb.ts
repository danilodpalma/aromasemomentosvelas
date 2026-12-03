// lib/estoqueInsumosDb.ts
// Estoque de insumos no banco (somente nas rotas de API). O saldo de cada
// insumo (Insumo.stock) é sempre recalculado a partir dos movimentos.
import type { Prisma, PrismaClient } from "@prisma/client";
import { contarKitsNaVenda } from "./kits";
import { isCanceledStatus } from "./vendas";
import { baixasDaProducao, chaveInsumo, compraDaEntrada, entradasDaCompra, quantidadeNoEstoque } from "./estoqueInsumos";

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
  // Cada insumo entra conforme o seu controle: exato na unidade; por embalagem
  // em embalagens (quantidade ÷ conteúdo); sem controle não entra.
  const insumos = await db.insumo.findMany({
    where: { id: { in: compra.itens.map((i) => i.insumoId) } },
    select: { id: true, controle: true, conteudoEmbalagem: true },
  });
  const porId = new Map(insumos.map((i) => [i.id, i]));
  const convertidos = compra.itens.flatMap((item) => {
    const insumo = porId.get(item.insumoId);
    const quantidade = insumo ? quantidadeNoEstoque(item.quantidade, insumo.controle, insumo.conteudoEmbalagem) : null;
    return quantidade == null ? [] : [{ insumoId: item.insumoId, quantidade }];
  });
  const entradas = compraDaEntrada(compra.status) ? entradasDaCompra(convertidos) : [];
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
  const insumos = await db.insumo.findMany({ select: { id: true, name: true, controle: true } });
  // Só os de controle exato saem pela receita; por embalagem/sem controle ficam de fora.
  const idPorChave = new Map(insumos.filter((i) => i.controle === "exato").map((i) => [chaveInsumo(i.name), i.id]));
  const naoExatos = new Set(insumos.filter((i) => i.controle !== "exato").map((i) => chaveInsumo(i.name)));
  const { baixas, desconhecidos: semIdExato } = baixasDaProducao(producao.consumos, idPorChave);
  const desconhecidos = semIdExato.filter((nome) => !naoExatos.has(chaveInsumo(nome)));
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

/** "Abri N embalagens" de um insumo controlado por embalagem (sai do saldo). */
export async function abrirEmbalagens(db: Db, insumoId: number, quantidade: number, data = new Date()) {
  await db.movimentoInsumo.create({
    data: { data, insumoId, quantidade: -Math.abs(quantidade), tipo: "abertura", observacao: "Embalagem aberta" },
  });
  await recalcularEstoqueInsumos(db, [insumoId]);
}

/**
 * Caixas dos kits vendidos: refaz as saídas de embalagem de uma venda (criar,
 * editar). Só depois da contagem inicial de insumos, para vendas lançadas
 * depois dela e não canceladas; só embalagens de controle exato.
 */
export async function sincronizarEmbalagensDaVenda(
  db: Db,
  venda: {
    id: number;
    createdAt: Date;
    dataVenda: Date;
    status: string;
    itens: Array<{ modeloVela: string; quantidade: number; kitNome?: string | null }>;
  },
) {
  const anteriores = await db.movimentoInsumo.findMany({ where: { vendaId: venda.id }, select: { insumoId: true } });
  await db.movimentoInsumo.deleteMany({ where: { vendaId: venda.id } });
  const afetados = anteriores.map((a) => a.insumoId);

  const inicio = await inicioControleInsumos(db);
  const temKit = venda.itens.some((i) => i.kitNome);
  if (inicio && temKit && !isCanceledStatus(venda.status) && venda.createdAt.getTime() >= inicio.getTime()) {
    const kits = await db.kit.findMany({
      include: {
        itens: { include: { modelo: { select: { nome: true } } } },
        embalagens: { include: { insumo: { select: { id: true, controle: true } } } },
      },
    });
    const vendidos = contarKitsNaVenda(
      venda.itens,
      kits.map((k) => ({ nome: k.nome, itens: k.itens.map((i) => ({ modeloNome: i.modelo.nome, quantidade: i.quantidade })) })),
    );
    const saidas = new Map<number, number>();
    for (const [nomeKit, quantidade] of vendidos) {
      const kit = kits.find((k) => k.nome.trim().toLowerCase() === nomeKit.trim().toLowerCase());
      for (const embalagem of kit?.embalagens ?? []) {
        if (embalagem.insumo.controle !== "exato") continue;
        saidas.set(embalagem.insumoId, (saidas.get(embalagem.insumoId) ?? 0) + embalagem.quantidade * quantidade);
      }
    }
    if (saidas.size) {
      await db.movimentoInsumo.createMany({
        data: [...saidas].map(([insumoId, quantidade]) => ({
          data: venda.dataVenda,
          insumoId,
          quantidade: -quantidade,
          tipo: "venda",
          vendaId: venda.id,
          observacao: "Embalagem de kit vendido",
        })),
      });
      afetados.push(...saidas.keys());
    }
  }
  await recalcularEstoqueInsumos(db, afetados);
}

export async function removerEmbalagensDaVenda(db: Db, vendaId: number) {
  const anteriores = await db.movimentoInsumo.findMany({ where: { vendaId }, select: { insumoId: true } });
  await db.movimentoInsumo.deleteMany({ where: { vendaId } });
  await recalcularEstoqueInsumos(db, anteriores.map((a) => a.insumoId));
}
