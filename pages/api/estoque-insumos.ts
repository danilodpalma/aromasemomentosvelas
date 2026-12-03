// pages/api/estoque-insumos.ts
// Estoque de insumos.
//   GET                 { inicio, insumos: [{ id, name, unit, active, stock, estoqueMinimo, unitCost }] }
//   GET ?insumoId=      { movimentos } (histórico, mais novo primeiro)
//   POST                { contagem: [{ insumoId, contado }] } → ajustes; a 1ª contagem
//                       liga a baixa de insumos ao concluir produções
//   PATCH               { minimos: [{ insumoId, minimo | null }] } → estoque mínimo
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../lib/prisma";
import { withApiErrorHandling } from "../../lib/api";
import { HttpError, requireDataAccess } from "../../lib/auth";
import { ajustesContagemInsumos } from "../../lib/estoqueInsumos";
import {
  abrirEmbalagens,
  CATEGORIA_INICIO_INSUMOS,
  inicioControleInsumos,
  recalcularEstoqueInsumos,
  saldosInsumos,
} from "../../lib/estoqueInsumosDb";

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  requireDataAccess(req);

  if (req.method === "GET" && req.query.insumoId) {
    const insumoId = Number(req.query.insumoId);
    const movimentos = await prisma.movimentoInsumo.findMany({
      where: { insumoId },
      orderBy: [{ data: "desc" }, { id: "desc" }],
      take: 200,
      include: {
        compra: { select: { descricao: true, categoria: true } },
        producao: { select: { quantidade: true, observacao: true, modelo: { select: { nome: true } } } },
      },
    });
    return res.status(200).json({
      movimentos: movimentos.map(({ compra, producao, ...m }) => ({
        ...m,
        referencia: producao
          ? `${producao.quantidade} × ${producao.modelo.nome}${producao.observacao ? ` · ${producao.observacao}` : ""}`
          : compra
            ? compra.descricao || compra.categoria || "Compra"
            : m.observacao,
      })),
    });
  }

  if (req.method === "GET") {
    const [inicio, insumos] = await Promise.all([
      inicioControleInsumos(prisma),
      prisma.insumo.findMany({
        select: {
          id: true,
          name: true,
          unit: true,
          active: true,
          stock: true,
          estoqueMinimo: true,
          unitCost: true,
          controle: true,
          categoria: true,
          conteudoEmbalagem: true,
          quantidadeCompra: true,
          fornecedor: { select: { id: true, nome: true, contato: true } },
        },
        orderBy: { name: "asc" },
      }),
    ]);
    // Última contagem (para o lembrete de contar a cada 20–30 dias).
    const ultima = await prisma.movimentoInsumo.findFirst({
      where: { tipo: "ajuste" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    return res.status(200).json({ inicio, insumos, ultimaContagem: ultima?.createdAt ?? inicio });
  }

  // "Abri N embalagens" (só insumos controlados por embalagem).
  if (req.method === "POST" && req.body?.acao === "abrir") {
    const insumoId = Number(req.body?.insumoId);
    const quantidade = Number(req.body?.quantidade ?? 1);
    if (!Number.isInteger(insumoId) || !Number.isInteger(quantidade) || quantidade <= 0) {
      throw new HttpError(400, "Informe quantas embalagens foram abertas.");
    }
    const insumo = await prisma.insumo.findUnique({ where: { id: insumoId } });
    if (!insumo) throw new HttpError(404, "Insumo não encontrado.");
    if (insumo.controle !== "embalagem") throw new HttpError(409, "Este insumo não é controlado por embalagem.");
    await prisma.$transaction((tx) => abrirEmbalagens(tx, insumoId, quantidade));
    return res.status(200).json({ ok: true });
  }

  if (req.method === "POST") {
    const entrada = Array.isArray(req.body?.contagem) ? req.body.contagem : null;
    if (!entrada) throw new HttpError(400, "Envie a contagem.");
    const contagem = entrada.map((linha: any) => {
      const insumoId = Number(linha?.insumoId);
      const contado = Number(linha?.contado);
      if (!Number.isInteger(insumoId) || !Number.isFinite(contado) || contado < 0) {
        throw new HttpError(400, "Contagem inválida: use números maiores ou iguais a zero.");
      }
      return { insumoId, contado };
    });
    const agora = new Date();

    const resultado = await prisma.$transaction(async (tx) => {
      const ajustes = ajustesContagemInsumos(contagem, await saldosInsumos(tx));
      if (ajustes.length) {
        await tx.movimentoInsumo.createMany({
          data: ajustes.map((a) => ({
            data: agora,
            insumoId: a.insumoId,
            quantidade: a.quantidade,
            tipo: "ajuste",
            observacao: "Contagem de estoque",
          })),
        });
        await recalcularEstoqueInsumos(tx, ajustes.map((a) => a.insumoId));
      }
      let iniciou = false;
      if (!(await inicioControleInsumos(tx))) {
        await tx.productType.create({ data: { category: CATEGORIA_INICIO_INSUMOS, name: agora.toISOString() } });
        iniciou = true;
      }
      return { ajustes: ajustes.length, iniciou };
    });
    return res.status(200).json(resultado);
  }

  if (req.method === "PATCH") {
    const entrada = Array.isArray(req.body?.minimos) ? req.body.minimos : null;
    if (!entrada) throw new HttpError(400, "Envie os estoques mínimos.");
    const minimos = entrada.map((linha: any) => {
      const insumoId = Number(linha?.insumoId);
      const bruto = linha?.minimo;
      const minimo = bruto === null || bruto === "" ? null : Number(bruto);
      if (!Number.isInteger(insumoId) || (minimo != null && (!Number.isFinite(minimo) || minimo < 0))) {
        throw new HttpError(400, "Estoque mínimo inválido.");
      }
      return { insumoId, minimo: minimo === 0 ? null : minimo };
    });
    await prisma.$transaction(
      minimos.map((m: { insumoId: number; minimo: number | null }) =>
        prisma.insumo.update({ where: { id: m.insumoId }, data: { estoqueMinimo: m.minimo } }),
      ),
    );
    return res.status(200).json({ atualizados: minimos.length });
  }

  return res.status(405).json({ error: "Método não suportado." });
});
