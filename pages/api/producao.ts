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
import {
  baixarInsumosDaProducao,
  insumosDosMovimentos,
  recalcularEstoqueInsumos,
} from "../../lib/estoqueInsumosDb";
import { exigirMotivo, registrarExclusao } from "../../lib/exclusoesDb";

const dia = (d: Date | string) => new Date(d).toISOString().slice(0, 10).split("-").reverse().join("/");
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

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
      const existente = await tx.producao.findUnique({
        where: { id },
        include: { modelo: { include: { embalagens: { include: { insumo: { select: { name: true, unit: true } } } } } } },
      });
      if (!existente) throw new HttpError(404, "Produção não encontrada.");
      if (existente.status === "concluida") throw new HttpError(409, "Esta produção já foi concluída.");
      // Consumo com as quantidades do modelo no dia da conclusão + as embalagens
      // vinculadas ao modelo (ex.: 1 caixa por vela).
      const consumos = consumoDaProducao(
        [
          ...consumoInsumos(existente.modelo),
          ...existente.modelo.embalagens.map((e) => ({
            insumoNome: e.insumo.name,
            quantidade: e.quantidade,
            unidade: e.insumo.unit || "und",
          })),
        ],
        existente.quantidade,
      );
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
      // Baixa dos insumos (só depois da contagem inicial de insumos).
      const { desconhecidos } = await baixarInsumosDaProducao(tx, { id, consumos }, concluidaEm);
      const concluida = await tx.producao.findUniqueOrThrow({ where: { id }, include: incluir });
      return { ...concluida, insumosSemCadastro: desconhecidos };
    });
    return res.status(200).json(producao);
  }

  if (req.method === "DELETE" && id) {
    const motivo = exigirMotivo(req);
    const existente = await prisma.producao.findUnique({ where: { id }, include: incluir });
    if (!existente) return res.status(404).json({ error: "Produção não encontrada." });
    // Consumos, a entrada no estoque de prontos e a baixa dos insumos saem junto
    // (onDelete: Cascade); o saldo dos insumos é recalculado (devolve).
    const insumosAfetados = await insumosDosMovimentos(prisma, { producaoId: id });
    await prisma.$transaction(async (tx) => {
      await tx.producao.delete({ where: { id } });
      await recalcularEstoqueInsumos(tx, insumosAfetados);
      await registrarExclusao(tx, req, {
        entidade: "producao",
        registroId: id,
        descricao: `${existente.quantidade} × ${existente.modelo.nome} · ${
          existente.status === "concluida" ? "concluída" : "em produção"
        } · ${dia(existente.data)}`,
        motivo,
        dados: existente,
      });
    });
    return res.status(204).end();
  }

  return res.status(405).json({ error: "Método não suportado." });
});
