// pages/api/metas.ts
// Metas de faturamento por mês.
//   GET  → { "AAAA-MM": valor, padrao: valor }
//   PUT  { metas: { "AAAA-MM" | "padrao": valor | null } } → grava (null/0 apaga)
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../lib/prisma";
import { withApiErrorHandling } from "../../lib/api";
import { HttpError, requireDataAccess } from "../../lib/auth";
import { META_PADRAO, type Metas } from "../../lib/metas";

const CHAVE_VALIDA = /^(\d{4}-(0[1-9]|1[0-2])|padrao)$/;

async function lerMetas(): Promise<Metas> {
  const linhas = await prisma.metaMensal.findMany();
  return Object.fromEntries(linhas.map((linha) => [linha.mes, linha.valor]));
}

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  requireDataAccess(req);

  if (req.method === "GET") {
    return res.status(200).json(await lerMetas());
  }

  if (req.method === "PUT") {
    const entrada = req.body?.metas;
    if (!entrada || typeof entrada !== "object") throw new HttpError(400, "Envie as metas.");
    const operacoes = Object.entries(entrada as Record<string, unknown>).map(([mes, bruto]) => {
      if (!CHAVE_VALIDA.test(mes)) throw new HttpError(400, `Mês inválido: ${mes}`);
      const valor = bruto === null || bruto === "" ? 0 : Number(bruto);
      if (!Number.isFinite(valor) || valor < 0) {
        throw new HttpError(400, `Meta inválida em ${mes === META_PADRAO ? "meta padrão" : mes}.`);
      }
      return valor > 0
        ? prisma.metaMensal.upsert({ where: { mes }, create: { mes, valor }, update: { valor } })
        : prisma.metaMensal.deleteMany({ where: { mes } });
    });
    await prisma.$transaction(operacoes);
    return res.status(200).json(await lerMetas());
  }

  return res.status(405).json({ error: "Método não suportado." });
});
