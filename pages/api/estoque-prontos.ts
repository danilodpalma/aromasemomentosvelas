// pages/api/estoque-prontos.ts
// Estoque de produtos prontos.
//   GET                 { inicio, modelos: [{ id, nome, ativo, tipoProduto, saldo }] }
//   GET ?modeloId=      { movimentos } (histórico do modelo, mais novo primeiro)
//   POST                { contagem: [{ modeloId, contado }] } → ajustes; a 1ª contagem
//                       marca o início do controle (vendas lançadas depois tiram do estoque)
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../lib/prisma";
import { withApiErrorHandling } from "../../lib/api";
import { HttpError, requireDataAccess } from "../../lib/auth";
import { ajustesDaContagem } from "../../lib/estoque";
import { CATEGORIA_INICIO, inicioDoControle, saldosPorModelo } from "../../lib/estoqueDb";
import { textoOpcional } from "../../lib/clientes";
import { consumoInsumos } from "../../lib/custos";
import { capacidadeProducao, chaveInsumo } from "../../lib/estoqueInsumos";
import { inicioControleInsumos } from "../../lib/estoqueInsumosDb";

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  requireDataAccess(req);

  if (req.method === "GET" && req.query.modeloId) {
    const modeloId = Number(req.query.modeloId);
    const movimentos = await prisma.movimentoEstoque.findMany({
      where: { modeloId },
      orderBy: [{ data: "desc" }, { id: "desc" }],
      take: 200,
    });
    const vendaIds = movimentos.map((m) => m.vendaId).filter((v): v is number => v != null);
    const vendas = vendaIds.length
      ? await prisma.venda.findMany({ where: { id: { in: vendaIds } }, select: { id: true, cliente: true, status: true } })
      : [];
    const vendaPorId = new Map(vendas.map((v) => [v.id, v]));
    return res.status(200).json({
      movimentos: movimentos.map((m) => ({
        ...m,
        cliente: m.vendaId ? vendaPorId.get(m.vendaId)?.cliente ?? null : null,
        statusVenda: m.vendaId ? vendaPorId.get(m.vendaId)?.status ?? null : null,
      })),
    });
  }

  if (req.method === "GET") {
    const [inicio, inicioInsumos, saldos, modelos, insumos] = await Promise.all([
      inicioDoControle(prisma),
      inicioControleInsumos(prisma),
      saldosPorModelo(prisma),
      prisma.modelo.findMany({
        orderBy: { nome: "asc" },
        include: { embalagens: { include: { insumo: { select: { name: true } } } } },
      }),
      // "Dá para produzir" considera só os insumos de controle exato.
      prisma.insumo.findMany({ where: { controle: "exato" }, select: { name: true, stock: true } }),
    ]);
    // "Dá para produzir" só faz sentido depois da contagem inicial de insumos.
    const saldoInsumo = new Map(insumos.map((i) => [chaveInsumo(i.name), i.stock]));
    const ultima = await prisma.movimentoEstoque.findFirst({
      where: { tipo: "ajuste" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    return res.status(200).json({
      inicio,
      ultimaContagem: ultima?.createdAt ?? inicio,
      controleInsumos: Boolean(inicioInsumos),
      modelos: modelos.map((m) => {
        const consumo = [
          ...consumoInsumos(m),
          ...m.embalagens.map((e) => ({ insumoNome: e.insumo.name, quantidade: e.quantidade })),
        ];
        const capacidade = inicioInsumos ? capacidadeProducao(consumo, saldoInsumo) : null;
        return {
          id: m.id,
          nome: m.nome,
          ativo: m.ativo,
          tipoProduto: m.tipoProduto,
          saldo: saldos.get(m.id) ?? 0,
          podeProduzir: capacidade?.unidades ?? null,
          limitante: capacidade?.limitante ?? null,
        };
      }),
    });
  }

  if (req.method === "POST") {
    const entrada = Array.isArray(req.body?.contagem) ? req.body.contagem : null;
    if (!entrada) throw new HttpError(400, "Envie a contagem.");
    const contagem = entrada.map((linha: any) => {
      const modeloId = Number(linha?.modeloId);
      const contado = Number(linha?.contado);
      if (!Number.isInteger(modeloId) || !Number.isInteger(contado)) {
        throw new HttpError(400, "Contagem inválida: use números inteiros.");
      }
      return { modeloId, contado };
    });
    const observacao = textoOpcional(req.body?.observacao) ?? "Contagem de estoque";
    const agora = new Date();

    const resultado = await prisma.$transaction(async (tx) => {
      const ajustes = ajustesDaContagem(contagem, await saldosPorModelo(tx));
      if (ajustes.length) {
        await tx.movimentoEstoque.createMany({
          data: ajustes.map((a) => ({ data: agora, modeloId: a.modeloId, quantidade: a.quantidade, tipo: "ajuste", observacao })),
        });
      }
      let iniciou = false;
      if (!(await inicioDoControle(tx))) {
        await tx.productType.create({ data: { category: CATEGORIA_INICIO, name: agora.toISOString() } });
        iniciou = true;
      }
      return { ajustes: ajustes.length, iniciou };
    });
    return res.status(200).json(resultado);
  }

  return res.status(405).json({ error: "Método não suportado." });
});
