// pages/api/fornecedores.ts
// Fornecedores de insumos e embalagens.
//   GET           lista com resumo (compras, total comprado, nota média, insumos)
//   GET ?id=      fornecedor + compras (com notas e comentários) + insumos
//   POST          cria   | PATCH ?id= edita
//   DELETE ?id=   exclui com motivo (só sem compras: senão, desative)
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../lib/prisma";
import { withApiErrorHandling } from "../../lib/api";
import { HttpError, requireDataAccess } from "../../lib/auth";
import { chaveNome, limparNome, textoOpcional } from "../../lib/clientes";
import { exigirMotivo, registrarExclusao } from "../../lib/exclusoesDb";

function dadosDoBody(body: any) {
  const nome = limparNome(body?.nome);
  if (!nome) throw new HttpError(400, "Informe o nome do fornecedor.");
  return {
    nome,
    contato: textoOpcional(body?.contato),
    observacao: textoOpcional(body?.observacao),
    ativo: body?.ativo === undefined ? true : Boolean(body.ativo),
  };
}

async function garantirNomeUnico(nome: string, ignorarId?: number) {
  const todos = await prisma.fornecedor.findMany({ select: { id: true, nome: true } });
  const igual = todos.find((f) => f.id !== ignorarId && chaveNome(f.nome) === chaveNome(nome));
  if (igual) throw new HttpError(409, `Já existe um fornecedor chamado "${igual.nome}".`);
}

function resumoCompras(compras: Array<{ valor: number; avaliacao: number | null }>) {
  const avaliadas = compras.filter((c) => c.avaliacao != null);
  return {
    compras: compras.length,
    totalComprado: compras.reduce((soma, c) => soma + c.valor, 0),
    notaMedia: avaliadas.length ? avaliadas.reduce((soma, c) => soma + (c.avaliacao ?? 0), 0) / avaliadas.length : null,
    avaliacoes: avaliadas.length,
  };
}

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  requireDataAccess(req);
  const idParam = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const id = idParam ? Number(idParam) : null;

  if (req.method === "GET" && id) {
    const fornecedor = await prisma.fornecedor.findUnique({
      where: { id },
      include: {
        compras: {
          orderBy: { data: "desc" },
          select: {
            id: true,
            data: true,
            descricao: true,
            valor: true,
            status: true,
            avaliacao: true,
            avaliacaoComentario: true,
            itens: { select: { quantidade: true, insumo: { select: { name: true, unit: true } } } },
          },
        },
        insumos: { select: { id: true, name: true }, orderBy: { name: "asc" } },
      },
    });
    if (!fornecedor) return res.status(404).json({ error: "Fornecedor não encontrado." });
    return res.status(200).json({ ...fornecedor, ...resumoCompras(fornecedor.compras) });
  }

  if (req.method === "GET") {
    const fornecedores = await prisma.fornecedor.findMany({
      orderBy: { nome: "asc" },
      include: {
        compras: { select: { valor: true, avaliacao: true } },
        _count: { select: { insumos: true } },
      },
    });
    return res.status(200).json(
      fornecedores.map(({ compras, _count, ...f }) => ({ ...f, ...resumoCompras(compras), insumos: _count.insumos })),
    );
  }

  if (req.method === "POST") {
    const dados = dadosDoBody(req.body);
    await garantirNomeUnico(dados.nome);
    return res.status(201).json(await prisma.fornecedor.create({ data: dados }));
  }

  if ((req.method === "PATCH" || req.method === "PUT") && id) {
    const dados = dadosDoBody(req.body);
    await garantirNomeUnico(dados.nome, id);
    return res.status(200).json(await prisma.fornecedor.update({ where: { id }, data: dados }));
  }

  if (req.method === "DELETE" && id) {
    const motivo = exigirMotivo(req);
    const existente = await prisma.fornecedor.findUnique({ where: { id } });
    if (!existente) return res.status(404).json({ error: "Fornecedor não encontrado." });
    const compras = await prisma.compra.count({ where: { fornecedorId: id } });
    if (compras > 0) {
      return res.status(409).json({
        error: `Este fornecedor tem ${compras} compra(s) registrada(s). Desative-o em vez de excluir (mantém o histórico).`,
      });
    }
    await prisma.$transaction(async (tx) => {
      await tx.insumo.updateMany({ where: { fornecedorId: id }, data: { fornecedorId: null } });
      await tx.fornecedor.delete({ where: { id } });
      await registrarExclusao(tx, req, {
        entidade: "fornecedor",
        registroId: id,
        descricao: `Fornecedor ${existente.nome}`,
        motivo,
        dados: existente,
      });
    });
    return res.status(204).end();
  }

  return res.status(405).json({ error: "Método não suportado." });
});
