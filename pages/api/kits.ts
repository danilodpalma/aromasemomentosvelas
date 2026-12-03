// pages/api/kits.ts
// Cadastro de kits (combinação de modelos já cadastrados).
//   GET          { kits, custosModelos } — custosModelos: custo de 1 unidade de cada modelo (insumos de hoje)
//   POST         cria   | PATCH ?id= edita (renomear atualiza o nome nas vendas)
//   DELETE ?id=  exclui (as vendas antigas guardam o nome do kit e não mudam)
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../lib/prisma";
import { withApiErrorHandling } from "../../lib/api";
import { HttpError, requireDataAccess } from "../../lib/auth";
import { calcularCustoModelo } from "../../lib/custos";
import { chaveNome, limparNome, textoOpcional } from "../../lib/clientes";
import { exigirMotivo, registrarExclusao } from "../../lib/exclusoesDb";

type ItemBody = { modeloId: number; quantidade: number };

async function dadosDoBody(body: any) {
  const nome = limparNome(body?.nome);
  if (!nome) throw new HttpError(400, "Informe o nome do kit.");
  const valorVendido = Number(body?.valorVendido ?? 0);
  const custoExtra = Number(body?.custoExtra ?? 0);
  if (!Number.isFinite(valorVendido) || valorVendido < 0) throw new HttpError(400, "Preço de venda inválido.");
  if (!Number.isFinite(custoExtra) || custoExtra < 0) throw new HttpError(400, "Custo extra inválido.");

  // Junta linhas repetidas do mesmo modelo.
  const porModelo = new Map<number, number>();
  for (const item of Array.isArray(body?.itens) ? body.itens : []) {
    const modeloId = Number(item?.modeloId);
    const quantidade = Math.round(Number(item?.quantidade));
    if (!Number.isInteger(modeloId) || modeloId <= 0 || !(quantidade > 0)) continue;
    porModelo.set(modeloId, (porModelo.get(modeloId) ?? 0) + quantidade);
  }
  const itens: ItemBody[] = Array.from(porModelo, ([modeloId, quantidade]) => ({ modeloId, quantidade }));
  if (itens.length === 0) throw new HttpError(400, "Adicione pelo menos um modelo ao kit.");
  if (itens.length === 1 && itens[0].quantidade === 1) {
    throw new HttpError(400, "Um kit precisa ter mais de uma unidade (ex.: 2 modelos, ou 2 do mesmo).");
  }
  const existentes = await prisma.modelo.count({ where: { id: { in: itens.map((i) => i.modeloId) } } });
  if (existentes !== itens.length) throw new HttpError(400, "Algum modelo do kit não existe mais.");

  return {
    dados: {
      nome,
      ativo: body?.ativo === undefined ? true : Boolean(body.ativo),
      valorVendido,
      custoExtra,
      obsCustoExtra: textoOpcional(body?.obsCustoExtra),
    },
    itens,
  };
}

async function garantirNomeUnico(nome: string, ignorarId?: number) {
  const kits = await prisma.kit.findMany({ select: { id: true, nome: true } });
  const igual = kits.find((k) => k.id !== ignorarId && chaveNome(k.nome) === chaveNome(nome));
  if (igual) throw new HttpError(409, `Já existe um kit chamado "${igual.nome}".`);
}

const includeItens = {
  itens: {
    orderBy: { id: "asc" as const },
    include: { modelo: { select: { id: true, nome: true, valorVendido: true, ativo: true } } },
  },
};

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  requireDataAccess(req);
  const idParam = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const id = idParam ? Number(idParam) : null;

  if (req.method === "GET") {
    const [kits, modelos, insumos] = await Promise.all([
      prisma.kit.findMany({ orderBy: { nome: "asc" }, include: includeItens }),
      prisma.modelo.findMany(),
      prisma.insumo.findMany({ select: { name: true, unitCost: true, unit: true } }),
    ]);
    const custosModelos: Record<number, number> = {};
    for (const modelo of modelos) {
      custosModelos[modelo.id] = calcularCustoModelo(modelo, insumos).totalCost;
    }
    return res.status(200).json({ kits, custosModelos });
  }

  if (req.method === "POST") {
    const { dados, itens } = await dadosDoBody(req.body);
    await garantirNomeUnico(dados.nome);
    const kit = await prisma.kit.create({
      data: { ...dados, itens: { create: itens } },
      include: includeItens,
    });
    return res.status(201).json(kit);
  }

  if ((req.method === "PATCH" || req.method === "PUT") && id) {
    const existente = await prisma.kit.findUnique({ where: { id } });
    if (!existente) return res.status(404).json({ error: "Kit não encontrado." });

    // Só o preço (tela de Precificação): não mexe nos modelos do kit.
    const campos = Object.keys(req.body ?? {});
    if (req.method === "PATCH" && campos.length === 1 && campos[0] === "valorVendido") {
      const valorVendido = Number(req.body.valorVendido);
      if (!Number.isFinite(valorVendido) || valorVendido <= 0) {
        throw new HttpError(400, "Informe um preço de venda maior que zero.");
      }
      const kit = await prisma.kit.update({ where: { id }, data: { valorVendido }, include: includeItens });
      return res.status(200).json(kit);
    }

    const { dados, itens } = await dadosDoBody(req.body);
    await garantirNomeUnico(dados.nome, id);
    const kit = await prisma.$transaction(async (tx) => {
      if (existente.nome !== dados.nome) {
        await tx.vendaItem.updateMany({ where: { kitNome: existente.nome }, data: { kitNome: dados.nome } });
      }
      return tx.kit.update({
        where: { id },
        data: { ...dados, itens: { deleteMany: {}, create: itens } },
        include: includeItens,
      });
    });
    return res.status(200).json(kit);
  }

  if (req.method === "DELETE" && id) {
    const motivo = exigirMotivo(req);
    const existente = await prisma.kit.findUnique({ where: { id }, include: includeItens });
    if (!existente) return res.status(404).json({ error: "Kit não encontrado." });
    await prisma.$transaction(async (tx) => {
      await tx.kit.delete({ where: { id } });
      await registrarExclusao(tx, req, {
        entidade: "kit",
        registroId: id,
        descricao: `Kit ${existente.nome} · ${existente.itens
          .map((i) => `${i.quantidade}x ${i.modelo.nome}`)
          .join(" + ")}`,
        motivo,
        dados: existente,
      });
    });
    return res.status(204).end();
  }

  return res.status(405).json({ error: "Método não suportado." });
});
