// pages/api/producao.ts
// Produções (lote para feira ou encomenda). Toda produção começa "em_producao"
// (não mexe no estoque); ao concluir vira "concluida": entra no estoque de
// produtos prontos e registra os insumos consumidos.
//   GET                 últimas produções
//   POST                { data, modeloId, quantidade, observacao } → em produção
//   PATCH ?id=          { acao: "concluir", data } → concluída (entra no estoque)
//   DELETE ?id=         exclui (se concluída, tira do estoque o que entrou)
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../lib/prisma";
import { withApiErrorHandling } from "../../lib/api";
import { HttpError, requireDataAccess } from "../../lib/auth";
import { consumoInsumos } from "../../lib/custos";
import { consumoDaProducao } from "../../lib/estoque";
import { textoOpcional } from "../../lib/clientes";

const incluir = { modelo: { select: { id: true, nome: true } }, consumos: true } as const;

function lerData(valor: unknown) {
  const data = new Date(String(valor || ""));
  if (Number.isNaN(data.getTime())) throw new HttpError(400, "Data inválida.");
  return data;
}

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  requireDataAccess(req);
  const idParam = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const id = idParam ? Number(idParam) : null;

  if (req.method === "GET") {
    const producoes = await prisma.producao.findMany({
      orderBy: [{ data: "desc" }, { id: "desc" }],
      take: 300,
      include: incluir,
    });
    return res.status(200).json(producoes);
  }

  if (req.method === "POST") {
    const modeloId = Number(req.body?.modeloId);
    const quantidade = Number(req.body?.quantidade);
    const data = lerData(req.body?.data);
    if (!Number.isInteger(modeloId) || modeloId <= 0) throw new HttpError(400, "Escolha o modelo.");
    if (!Number.isInteger(quantidade) || quantidade <= 0) {
      throw new HttpError(400, "A quantidade precisa ser um número inteiro maior que zero.");
    }
    if (!(await prisma.modelo.count({ where: { id: modeloId } }))) throw new HttpError(400, "Modelo não encontrado.");
    const producao = await prisma.producao.create({
      data: { data, modeloId, quantidade, status: "em_producao", observacao: textoOpcional(req.body?.observacao) },
      include: incluir,
    });
    return res.status(201).json(producao);
  }

  if (req.method === "PATCH" && id) {
    if (req.body?.acao !== "concluir") throw new HttpError(400, "Ação inválida.");
    const concluidaEm = lerData(req.body?.data);
    const producao = await prisma.$transaction(async (tx) => {
      const existente = await tx.producao.findUnique({ where: { id }, include: { modelo: true } });
      if (!existente) throw new HttpError(404, "Produção não encontrada.");
      if (existente.status === "concluida") throw new HttpError(409, "Esta produção já foi concluída.");
      // Consumo com as quantidades do modelo no dia da conclusão.
      const consumos = consumoDaProducao(consumoInsumos(existente.modelo), existente.quantidade);
      await tx.producao.update({
        where: { id },
        data: {
          status: "concluida",
          concluidaEm,
          consumos: { create: consumos },
          movimentos: {
            create: { data: concluidaEm, modeloId: existente.modeloId, quantidade: existente.quantidade, tipo: "producao" },
          },
        },
      });
      return tx.producao.findUniqueOrThrow({ where: { id }, include: incluir });
    });
    return res.status(200).json(producao);
  }

  if (req.method === "DELETE" && id) {
    const existente = await prisma.producao.findUnique({ where: { id } });
    if (!existente) return res.status(404).json({ error: "Produção não encontrada." });
    // Consumos e a entrada no estoque (se concluída) saem junto (onDelete: Cascade).
    await prisma.producao.delete({ where: { id } });
    return res.status(204).end();
  }

  return res.status(405).json({ error: "Método não suportado." });
});
