import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../lib/prisma";
import { withApiErrorHandling } from "../../lib/api";
import { HttpError, requireDataAccess } from "../../lib/auth";
import { exigirMotivo, registrarExclusao } from "../../lib/exclusoesDb";
import {
  describeInsumoUsage,
  renameInsumoReferences,
} from "../../lib/references";

const CONTROLES_VALIDOS = ["exato", "embalagem", "sem_controle"];
const CATEGORIAS_VALIDAS = ["insumo", "embalagem"];

/** Campos de estoque/compra do insumo (só os enviados; vazio = limpa). */
function camposDeControle(body: any) {
  const numeroOpcional = (valor: unknown) => {
    if (valor === null || valor === "") return null;
    const n = Number(valor);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const dados: Record<string, unknown> = {};
  if (body?.controle !== undefined) {
    if (!CONTROLES_VALIDOS.includes(body.controle)) throw new HttpError(400, "Forma de controle inválida.");
    dados.controle = body.controle;
  }
  if (body?.categoria !== undefined) {
    if (!CATEGORIAS_VALIDAS.includes(body.categoria)) throw new HttpError(400, "Categoria inválida.");
    dados.categoria = body.categoria;
  }
  if (body?.conteudoEmbalagem !== undefined) dados.conteudoEmbalagem = numeroOpcional(body.conteudoEmbalagem);
  if (body?.quantidadeCompra !== undefined) dados.quantidadeCompra = numeroOpcional(body.quantidadeCompra);
  if (body?.estoqueMinimo !== undefined) dados.estoqueMinimo = numeroOpcional(body.estoqueMinimo);
  if (body?.pavioSugeridoCm !== undefined) dados.pavioSugeridoCm = numeroOpcional(body.pavioSugeridoCm);
  if (body?.fornecedorId !== undefined) {
    const id = Number(body.fornecedorId);
    dados.fornecedorId = Number.isInteger(id) && id > 0 ? id : null;
  }
  return dados;
}

/**
 * Produtos que usam esta embalagem: [{ modeloId | kitId, quantidade }]. Só quando
 * enviado (undefined = não mexe); a lista substitui a anterior.
 */
async function salvarProdutosDaEmbalagem(insumoId: number, body: any) {
  if (!Array.isArray(body?.produtos)) return;
  const linhas = body.produtos
    .map((p: any) => ({
      modeloId: Number(p?.modeloId) > 0 ? Number(p.modeloId) : null,
      kitId: Number(p?.kitId) > 0 ? Number(p.kitId) : null,
      quantidade: Number(p?.quantidade) > 0 ? Number(p.quantidade) : 1,
    }))
    .filter((p: { modeloId: number | null; kitId: number | null }) => (p.modeloId == null) !== (p.kitId == null));
  await prisma.$transaction([
    prisma.embalagemProduto.deleteMany({ where: { insumoId } }),
    prisma.embalagemProduto.createMany({ data: linhas.map((l: object) => ({ ...l, insumoId })) }),
  ]);
}

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const idParam = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const id = idParam ? Number(idParam) : null;

  requireDataAccess(req);

  if (req.method === "GET") {
    const insumos = await prisma.insumo.findMany({
      orderBy: [{ name: "asc" }, { createdAt: "desc" }],
      include: {
        fornecedor: { select: { id: true, nome: true } },
        embalagemProdutos: { select: { modeloId: true, kitId: true, quantidade: true } },
      },
    });
    const parsed = insumos.map((item) => ({
      ...item,
      productTypes: item.productTypes ? JSON.parse(item.productTypes) : [],
    }));
    return res.status(200).json(parsed);
  }

  if (req.method === "POST") {
    const {
      name,
      unit,
      purchaseCost,
      purchasedQuantity,
      unitCost,
      description,
      active,
      productTypes,
      isBase,
    } = req.body;
    if (!name || purchaseCost == null || purchasedQuantity == null) {
      return res.status(400).json({
        error: "Nome, custo da compra e quantidade comprada são obrigatórios.",
      });
    }

    const parsedPurchaseCost = Number(purchaseCost);
    const parsedPurchasedQuantity = Number(purchasedQuantity);
    const baseUnitCost =
      parsedPurchasedQuantity > 0
        ? parsedPurchaseCost / parsedPurchasedQuantity
        : 0;
    const normalizedName = String(name).trim().toLowerCase();
    // Pavio por metro: custo do metro (o comprimento vem do modelo).
    void normalizedName;
    const computedUnitCost = baseUnitCost;

    const insumo = await prisma.insumo.create({
      data: {
        name,
        unit: unit ?? "",
        purchaseCost: parsedPurchaseCost,
        purchasedQuantity: parsedPurchasedQuantity,
        unitCost: unitCost != null ? Number(unitCost) : computedUnitCost,
        description: description ?? "",
        productTypes: Array.isArray(productTypes)
          ? JSON.stringify(productTypes)
          : null,
        isBase: isBase != null ? Boolean(isBase) : false,
        active: active != null ? Boolean(active) : true,
        ...camposDeControle(req.body),
      } as any,
    });

    await salvarProdutosDaEmbalagem(insumo.id, req.body);
    return res.status(201).json({
      ...insumo,
      productTypes: insumo.productTypes ? JSON.parse(insumo.productTypes) : [],
    });
  }

  if ((req.method === "PUT" || req.method === "PATCH") && id) {
    const {
      name,
      unit,
      purchaseCost,
      purchasedQuantity,
      unitCost,
      description,
      active,
      productTypes,
      isBase,
    } = req.body;

    const existing = await prisma.insumo.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: "Insumo não encontrado." });
    }

    const parsedPurchaseCost =
      purchaseCost != null ? Number(purchaseCost) : existing.purchaseCost;
    const parsedPurchasedQuantity =
      purchasedQuantity != null
        ? Number(purchasedQuantity)
        : existing.purchasedQuantity;
    const baseUnitCost =
      parsedPurchasedQuantity > 0
        ? parsedPurchaseCost / parsedPurchasedQuantity
        : 0;
    const normalizedName = String(name ?? existing.name)
      .trim()
      .toLowerCase();
    // Pavio por metro: custo do metro (o comprimento vem do modelo).
    void normalizedName;
    const computedUnitCost = baseUnitCost;

    // O saldo do estoque não é editado aqui: vem dos movimentos (compras,
    // produções e contagens em Estoque › Saldo de insumos).

    const novoNome = name ?? existing.name;
    // Atualiza o insumo e, se o nome mudou, os modelos que o citam, tudo junto.
    const updated = await prisma.$transaction(async (tx) => {
      await renameInsumoReferences(tx, existing.name, novoNome);
      return tx.insumo.update({
        where: { id },
        data: {
          name: novoNome,
          unit: unit ?? existing.unit,
          purchaseCost: parsedPurchaseCost,
          purchasedQuantity: parsedPurchasedQuantity,
          unitCost: unitCost != null ? Number(unitCost) : computedUnitCost,
          description: description ?? existing.description,
          productTypes: Array.isArray(productTypes)
            ? JSON.stringify(productTypes)
            : existing.productTypes,
          isBase: isBase != null ? Boolean(isBase) : false,
          active: active != null ? Boolean(active) : existing.active,
          ...camposDeControle(req.body),
        } as any,
      });
    });

    await salvarProdutosDaEmbalagem(id, req.body);
    return res.status(200).json({
      ...updated,
      productTypes: updated.productTypes
        ? JSON.parse(updated.productTypes)
        : [],
    });
  }

  if (req.method === "DELETE" && id) {
    const motivo = exigirMotivo(req);
    const existing = await prisma.insumo.findUnique({ where: { id } });
    if (!existing)
      return res.status(404).json({ error: "Insumo não encontrado." });

    const usage = await describeInsumoUsage(existing);
    if (usage) {
      return res.status(409).json({
        error: `Este insumo é usado em ${usage}. Desative-o em vez de excluir.`,
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.insumo.delete({ where: { id } });
      await registrarExclusao(tx, req, {
        entidade: "insumo",
        registroId: id,
        descricao: `Insumo ${existing.name}`,
        motivo,
        dados: existing,
      });
    });
    return res.status(204).end();
  }

  return res.status(405).json({ error: "Method not allowed" });
});
