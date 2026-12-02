// pages/api/vendas/pagamento.ts
// Confirmar pagamento de uma venda "a receber": altera SOMENTE a forma de
// pagamento e o status. Itens, valores, descontos e custos não são tocados
// (a edição completa em /api/vendas recria os itens, por isso esta rota própria).
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../../lib/prisma";
import { withApiErrorHandling } from "../../../lib/api";
import { requireCanEdit } from "../../../lib/auth";
import {
  getPaymentGroup,
  isCanceledStatus,
  normalizeText,
} from "../../../lib/vendas";

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido" });
  }
  requireCanEdit(req);

  const id = Number(req.body?.id);
  const formaPagamento = String(req.body?.formaPagamento ?? "").trim();
  const status = String(req.body?.status ?? "").trim();

  if (!Number.isInteger(id) || id <= 0 || !formaPagamento || !status) {
    return res
      .status(400)
      .json({ error: "Informe a venda, a forma de pagamento e o status." });
  }

  const [venda, paymentMethods, saleStatuses] = await Promise.all([
    prisma.venda.findUnique({ where: { id } }),
    prisma.productType.findMany({ where: { category: "paymentMethod" } }),
    prisma.productType.findMany({ where: { category: "saleStatus" } }),
  ]);

  if (!venda) {
    return res.status(404).json({ error: "Venda não encontrada." });
  }
  if (getPaymentGroup(venda.formaPagamento, paymentMethods) !== "a_receber") {
    return res
      .status(409)
      .json({ error: "Esta venda não está como a receber (talvez já tenha sido confirmada)." });
  }

  const forma = paymentMethods.find(
    (method) => normalizeText(method.name) === normalizeText(formaPagamento),
  );
  if (!forma || getPaymentGroup(forma.name, paymentMethods) !== "recebido") {
    return res.status(400).json({
      error: "Escolha uma forma de pagamento do tipo Recebido (cadastrada em Parâmetros).",
    });
  }

  if (isCanceledStatus(status)) {
    return res
      .status(400)
      .json({ error: "Para cancelar a venda, use a tela de Vendas." });
  }
  const statusParam = saleStatuses.find(
    (item) => normalizeText(item.name) === normalizeText(status),
  );
  // Aceita o status atual mesmo que não esteja mais cadastrado.
  const statusFinal =
    statusParam?.name ??
    (normalizeText(status) === normalizeText(venda.status) ? venda.status : null);
  if (!statusFinal) {
    return res.status(400).json({ error: "Status inválido." });
  }

  const updated = await prisma.venda.update({
    where: { id },
    data: { formaPagamento: forma.name, status: statusFinal },
    include: { itens: true },
  });

  return res.status(200).json(updated);
});
