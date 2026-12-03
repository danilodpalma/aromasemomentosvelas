// pages/api/exclusoes.ts
// Registro de exclusões (só leitura, só administradores).
//   GET ?entidade=&dias=  → últimas 500 exclusões (com a cópia dos dados)
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../lib/prisma";
import { withApiErrorHandling } from "../../lib/api";
import { requireAdmin } from "../../lib/auth";

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  requireAdmin(req);
  if (req.method !== "GET") return res.status(405).json({ error: "Método não suportado." });

  const entidade = typeof req.query.entidade === "string" && req.query.entidade ? req.query.entidade : undefined;
  const dias = Number(req.query.dias);
  const desde = Number.isFinite(dias) && dias > 0 ? new Date(Date.now() - dias * 86400000) : undefined;

  const exclusoes = await prisma.exclusao.findMany({
    where: { entidade, createdAt: desde ? { gte: desde } : undefined },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  return res.status(200).json(exclusoes);
});
