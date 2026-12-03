// pages/api/clientes.ts
// Cadastro de clientes.
//   GET            lista com resumo de compras (vendas ligadas ao cadastro)
//   GET ?id=       cliente + histórico de vendas
//   POST           cria        | PATCH ?id= edita (renomear atualiza o nome nas vendas)
//   DELETE ?id=    exclui (só sem vendas ligadas)
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../lib/prisma";
import { withApiErrorHandling } from "../../lib/api";
import { HttpError, requireDataAccess } from "../../lib/auth";
import { limparNome, textoOpcional } from "../../lib/clientes";
import { findClienteByNome } from "../../lib/clientesDb";
import { exigirMotivo, registrarExclusao } from "../../lib/exclusoesDb";
import { isCanceledStatus } from "../../lib/vendas";

function dadosDoBody(body: any) {
  const nome = limparNome(body?.nome);
  if (!nome) throw new HttpError(400, "Informe o nome da cliente.");
  return {
    nome,
    whatsapp: textoOpcional(body?.whatsapp),
    instagram: textoOpcional(body?.instagram),
    endereco: textoOpcional(body?.endereco),
    origem: textoOpcional(limparNome(body?.origem)),
    observacao: textoOpcional(body?.observacao),
  };
}

async function garantirNomeUnico(nome: string, ignorarId?: number) {
  const existente = await findClienteByNome(prisma, nome, ignorarId);
  if (existente) {
    throw new HttpError(409, `Já existe uma cliente chamada "${existente.nome}".`);
  }
}

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  requireDataAccess(req);
  const idParam = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const id = idParam ? Number(idParam) : null;

  if (req.method === "GET" && id) {
    const cliente = await prisma.cliente.findUnique({
      where: { id },
      include: {
        vendas: {
          include: { itens: true },
          orderBy: [{ dataVenda: "desc" }, { id: "desc" }],
        },
      },
    });
    if (!cliente) return res.status(404).json({ error: "Cliente não encontrada." });
    return res.status(200).json(cliente);
  }

  if (req.method === "GET") {
    const clientes = await prisma.cliente.findMany({
      orderBy: { nome: "asc" },
      include: { vendas: { select: { dataVenda: true, total: true, status: true } } },
    });
    const lista = clientes.map(({ vendas, ...cliente }) => {
      const validas = vendas.filter((venda) => !isCanceledStatus(venda.status));
      const ultima = validas.reduce<string | null>((max, venda) => {
        const dia = venda.dataVenda.toISOString().slice(0, 10);
        return !max || dia > max ? dia : max;
      }, null);
      return {
        ...cliente,
        compras: validas.length,
        totalGasto: validas.reduce((sum, venda) => sum + venda.total, 0),
        ultimaCompra: ultima,
      };
    });
    return res.status(200).json(lista);
  }

  if (req.method === "POST") {
    const dados = dadosDoBody(req.body);
    await garantirNomeUnico(dados.nome);
    const cliente = await prisma.cliente.create({ data: dados });
    return res.status(201).json(cliente);
  }

  if ((req.method === "PATCH" || req.method === "PUT") && id) {
    const existente = await prisma.cliente.findUnique({ where: { id } });
    if (!existente) return res.status(404).json({ error: "Cliente não encontrada." });
    const dados = dadosDoBody(req.body);
    await garantirNomeUnico(dados.nome, id);
    // Renomear: as vendas ligadas passam a mostrar o nome novo.
    const [cliente] = await prisma.$transaction([
      prisma.cliente.update({ where: { id }, data: dados }),
      prisma.venda.updateMany({ where: { clienteId: id }, data: { cliente: dados.nome } }),
    ]);
    return res.status(200).json(cliente);
  }

  if (req.method === "DELETE" && id) {
    const motivo = exigirMotivo(req);
    const existente = await prisma.cliente.findUnique({ where: { id } });
    if (!existente) return res.status(404).json({ error: "Cliente não encontrada." });
    const vendas = await prisma.venda.count({ where: { clienteId: id } });
    if (vendas > 0) {
      return res.status(409).json({
        error: `Esta cliente tem ${vendas} venda(s) ligada(s) e não pode ser excluída.`,
      });
    }
    await prisma.$transaction(async (tx) => {
      await tx.cliente.delete({ where: { id } });
      await registrarExclusao(tx, req, {
        entidade: "cliente",
        registroId: id,
        descricao: `Cliente ${existente.nome}${existente.origem ? ` · ${existente.origem}` : ""}`,
        motivo,
        dados: existente,
      });
    });
    return res.status(204).end();
  }

  return res.status(405).json({ error: "Método não suportado." });
});
