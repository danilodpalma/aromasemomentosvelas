import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../lib/prisma";
import { withApiErrorHandling } from "../../lib/api";
import { requireDataAccess } from "../../lib/auth";
import { exigirMotivo, registrarExclusao } from "../../lib/exclusoesDb";
import { compraDaEntrada } from "../../lib/estoqueInsumos";
import {
  insumosDosMovimentos,
  recalcularEstoqueInsumos,
  sincronizarEstoqueDaCompra,
} from "../../lib/estoqueInsumosDb";

const dia = (d: Date | string) => new Date(d).toISOString().slice(0, 10).split("-").reverse().join("/");
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function toNumber(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function mapCompra(compra: any) {
  return {
    ...compra,
    valor: Number(compra.valor || 0),
    itens: (compra.itens || []).map((item: any) => ({
      ...item,
      insumoId: item.insumoId ?? item.insumo?.id ?? null,
      quantidade: Number(item.quantidade || 0),
      custoUnitario: Number(item.custoUnitario || 0),
      custoTotal: Number(item.custoTotal || 0),
      insumo: item.insumo
        ? {
            ...item.insumo,
            purchaseCost: Number(item.insumo.purchaseCost || 0),
            purchasedQuantity: Number(item.insumo.purchasedQuantity || 0),
            unitCost: Number(item.insumo.unitCost || 0),
            stock: Number(item.insumo.stock || 0),
          }
        : null,
    })),
  };
}

/**
 * Custo médio do insumo (total comprado ÷ quantidade comprada). O saldo do
 * estoque NÃO é mexido aqui: vem dos movimentos (sincronizarEstoqueDaCompra).
 */
async function applyInventoryEffect(
  insumoId: number,
  quantityDelta: number,
  costDelta: number,
) {
  const insumo = await prisma.insumo.findUnique({ where: { id: insumoId } });
  if (!insumo) return;

  const newQuantity = Math.max(
    0,
    Number(insumo.purchasedQuantity || 0) + quantityDelta,
  );
  const newCost = Math.max(0, Number(insumo.purchaseCost || 0) + costDelta);

  const newUnitCost =
    newQuantity > 0 ? newCost / newQuantity : Number(insumo.unitCost || 0);

  await prisma.insumo.update({
    where: { id: insumoId },
    data: {
      purchasedQuantity: newQuantity,
      purchaseCost: newCost,
      unitCost: newUnitCost,
    },
  });
}

/** Fornecedor e avaliação da compra (nota 1 a 5 + comentário). */
function camposFornecedor(body: any) {
  const dados: { fornecedorId?: number | null; avaliacao?: number | null; avaliacaoComentario?: string | null } = {};
  if (body?.fornecedorId !== undefined) {
    const id = Number(body.fornecedorId);
    dados.fornecedorId = Number.isInteger(id) && id > 0 ? id : null;
  }
  if (body?.avaliacao !== undefined) {
    const nota = Number(body.avaliacao);
    dados.avaliacao = Number.isInteger(nota) && nota >= 1 && nota <= 5 ? nota : null;
  }
  if (body?.avaliacaoComentario !== undefined) {
    const texto = String(body.avaliacaoComentario ?? "").trim();
    dados.avaliacaoComentario = texto ? texto.slice(0, 500) : null;
  }
  return dados;
}

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  requireDataAccess(req);

  if (req.method === "GET") {
    const compras = await prisma.compra.findMany({
      orderBy: { data: "desc" },
      include: { itens: { include: { insumo: true } }, fornecedor: { select: { id: true, nome: true } } },
    });

    return res.status(200).json(compras.map(mapCompra));
  }

  if (req.method === "POST") {
    const { data, tipoLancamento, categoria, descricao, valor, status, itens } =
      req.body ?? {};

    if (!data || !tipoLancamento) {
      return res
        .status(400)
        .json({ error: "Data e tipo de lançamento são obrigatórios." });
    }

    const parsedStatus = String(status || "Pendente").trim();
    const compra = await prisma.compra.create({
      data: {
        data: new Date(data),
        tipoLancamento: String(tipoLancamento),
        categoria: categoria ? String(categoria) : null,
        descricao: descricao ? String(descricao) : null,
        valor: toNumber(valor, 0),
        status: parsedStatus,
        ...camposFornecedor(req.body),
      },
    });

    if (String(tipoLancamento) === "Compra de Insumo") {
      const rows = Array.isArray(itens) ? itens : [];

      for (const row of rows) {
        const insumoId = Number(row?.insumoId);
        if (!insumoId) continue;

        const insumo = await prisma.insumo.findUnique({
          where: { id: insumoId },
        });
        if (!insumo) continue;

        const quantidade = toNumber(row?.quantidade, 0);
        const custoUnitario = toNumber(row?.custoUnitario, 0);
        const custoTotal = toNumber(
          row?.custoTotal,
          quantidade * custoUnitario,
        );

        await prisma.compraItem.create({
          data: {
            compraId: compra.id,
            insumoId,
            quantidade,
            unidade: row?.unidade ? String(row.unidade) : (insumo.unit ?? null),
            custoUnitario,
            custoTotal,
          },
        });

        if (compraDaEntrada(parsedStatus)) {
          await applyInventoryEffect(insumoId, quantidade, custoTotal);
        }
      }
    }

    const created = await prisma.compra.findUnique({
      where: { id: compra.id },
      include: { itens: { include: { insumo: true } }, fornecedor: { select: { id: true, nome: true } } },
    });
    if (created) await sincronizarEstoqueDaCompra(prisma, created);

    return res.status(201).json(mapCompra(created));
  }

  if (req.method === "PATCH") {
    const idParam = Array.isArray(req.query.id)
      ? req.query.id[0]
      : req.query.id;
    const id = idParam ? Number(idParam) : null;

    if (!id) {
      return res.status(400).json({ error: "ID da compra é obrigatório." });
    }

    const { data, tipoLancamento, categoria, descricao, valor, status, itens } =
      req.body ?? {};

    const existing = await prisma.compra.findUnique({
      where: { id },
      include: { itens: true },
    });

    if (!existing) {
      return res.status(404).json({ error: "Compra não encontrada." });
    }

    const parsedStatus = String(status || existing.status || "Pendente").trim();
    const shouldAffectInventory = compraDaEntrada(parsedStatus);

    // Desfaz o custo médio da versão anterior só se ela tinha dado entrada
    // (antes dependia do status NOVO e deixava o custo inflado).
    if (existing.itens.length > 0 && compraDaEntrada(existing.status)) {
      for (const item of existing.itens) {
        await applyInventoryEffect(
          item.insumoId,
          -Number(item.quantidade || 0),
          -Number(item.custoTotal || 0),
        );
      }
    }

    await prisma.compraItem.deleteMany({ where: { compraId: id } });

    await prisma.compra.update({
      where: { id },
      data: {
        data: data ? new Date(data) : existing.data,
        tipoLancamento: tipoLancamento
          ? String(tipoLancamento)
          : existing.tipoLancamento,
        categoria: categoria != null ? String(categoria) : existing.categoria,
        descricao: descricao != null ? String(descricao) : existing.descricao,
        valor: toNumber(valor, existing.valor),
        status: parsedStatus,
        ...camposFornecedor(req.body),
      },
    });

    if (
      String(tipoLancamento || existing.tipoLancamento) === "Compra de Insumo"
    ) {
      const rows = Array.isArray(itens) ? itens : [];
      for (const row of rows) {
        const insumoId = Number(row?.insumoId);
        if (!insumoId) continue;

        const quantidade = toNumber(row?.quantidade, 0);
        const custoUnitario = toNumber(row?.custoUnitario, 0);
        const custoTotal = toNumber(
          row?.custoTotal,
          quantidade * custoUnitario,
        );

        await prisma.compraItem.create({
          data: {
            compraId: id,
            insumoId,
            quantidade,
            unidade: row?.unidade ? String(row.unidade) : null,
            custoUnitario,
            custoTotal,
          },
        });

        if (shouldAffectInventory) {
          await applyInventoryEffect(insumoId, quantidade, custoTotal);
        }
      }
    }

    const updated = await prisma.compra.findUnique({
      where: { id },
      include: { itens: { include: { insumo: true } }, fornecedor: { select: { id: true, nome: true } } },
    });
    if (updated) await sincronizarEstoqueDaCompra(prisma, updated);

    return res.status(200).json(mapCompra(updated));
  }

  if (req.method === "DELETE") {
    const idParam = Array.isArray(req.query.id)
      ? req.query.id[0]
      : req.query.id;
    const id = idParam ? Number(idParam) : null;

    if (!id) {
      return res.status(400).json({ error: "ID da compra é obrigatório." });
    }

    const motivo = exigirMotivo(req);
    const compra = await prisma.compra.findUnique({
      where: { id },
      include: { itens: true },
    });
    if (!compra) {
      return res.status(404).json({ error: "Compra não encontrada." });
    }

    // Desfaz o custo médio (antes a exclusão não desfazia nada).
    if (compraDaEntrada(compra.status)) {
      for (const item of compra.itens) {
        await applyInventoryEffect(item.insumoId, -Number(item.quantidade || 0), -Number(item.custoTotal || 0));
      }
    }
    const insumosAfetados = await insumosDosMovimentos(prisma, { compraId: id });

    await prisma.$transaction(async (tx) => {
      await tx.compraItem.deleteMany({ where: { compraId: id } });
      // As entradas no estoque saem junto (onDelete: Cascade).
      await tx.compra.delete({ where: { id } });
      await recalcularEstoqueInsumos(tx, insumosAfetados);
      await registrarExclusao(tx, req, {
        entidade: "compra",
        registroId: id,
        descricao: `${compra.tipoLancamento}${
          compra.descricao || compra.categoria ? ` · ${compra.descricao || compra.categoria}` : ""
        } · ${reais(compra.valor)} · ${dia(compra.data)}`,
        motivo,
        dados: compra,
      });
    });
    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
});
