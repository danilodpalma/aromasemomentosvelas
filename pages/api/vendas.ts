import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../lib/prisma";
import { withApiErrorHandling } from "../../lib/api";
import { requireDataAccess } from "../../lib/auth";
import { calcularCustoModelo } from "../../lib/custos";
import { chaveNome } from "../../lib/clientes";
import { resolverClienteDaVenda } from "../../lib/clientesDb";
import { assinaturaVenda, JANELA_VENDA_REPETIDA_MS } from "../../lib/vendas";
import { removerEstoqueDaVenda, sincronizarEstoqueDaVenda } from "../../lib/estoqueDb";
import { removerEmbalagensDaVenda, sincronizarEmbalagensDaVenda } from "../../lib/estoqueInsumosDb";
import { exigirMotivo, registrarExclusao } from "../../lib/exclusoesDb";

const dia = (d: Date | string) => new Date(d).toISOString().slice(0, 10).split("-").reverse().join("/");
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Custo total de fabricação de 1 unidade de cada modelo, com os preços de
 * insumo de hoje. Modelos não encontrados ficam fora do mapa (custo desconhecido).
 */
async function custosAtuaisPorModelo(nomes: string[]) {
  const unicos = Array.from(new Set(nomes));
  const custos = new Map<string, number>();
  if (unicos.length === 0) return custos;

  const [modelos, insumos] = await Promise.all([
    prisma.modelo.findMany({ where: { nome: { in: unicos } } }),
    prisma.insumo.findMany({ select: { name: true, unitCost: true, unit: true } }),
  ]);
  for (const modelo of modelos) {
    if (!custos.has(modelo.nome)) {
      custos.set(modelo.nome, calcularCustoModelo(modelo, insumos).totalCost);
    }
  }
  return custos;
}

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const idParam = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const id = idParam ? Number(idParam) : null;

  requireDataAccess(req);

  if (req.method === "GET") {
    const vendas = await prisma.venda.findMany({
      orderBy: [{ dataVenda: "desc" }, { id: "desc" }],
      include: { itens: true },
    });
    return res.status(200).json(vendas);
  }

  if (req.method === "POST") {
    const {
      dataVenda,
      cliente,
      modeloVela,
      quantidade,
      precoUnitario,
      desconto,
      obsDesconto,
      frete,
      obsCliente,
      formaPagamento,
      status,
      observacao,
      itens,
    } = req.body;

    const itemRows =
      Array.isArray(itens) && itens.length > 0
        ? itens
        : [{ modeloVela, quantidade, precoUnitario, observacao }];

    if (!cliente || !formaPagamento || !status || !itemRows.length) {
      return res.status(400).json({
        error:
          "Campos obrigatórios: cliente, formaPagamento, status e ao menos um item.",
      });
    }

    const normalizedItems = itemRows
      .filter(
        (item: any) =>
          item && item.modeloVela && Number(item.quantidade || 0) > 0,
      )
      .map((item: any) => ({
        modeloVela: item.modeloVela,
        quantidade: Number(item.quantidade || 0),
        precoUnitario: Number(item.precoUnitario || 0),
        observacao: item.observacao ?? "",
        kitNome: item.kitNome ? String(item.kitNome) : null,
        // Custo extra do kit (caixa, fita...) somado ao custo deste item.
        custoExtraUnitario: Math.max(Number(item.custoExtraUnitario || 0), 0),
      }));

    if (normalizedItems.length === 0) {
      return res.status(400).json({
        error: "Adicione pelo menos um item com quantidade e valor válidos.",
      });
    }

    const subtotal = normalizedItems.reduce(
      (sum, item) => sum + item.quantidade * item.precoUnitario,
      0,
    );
    const descontoValor = Number(desconto || 0);
    const freteValor = Number(frete || 0);
    const total = Math.max(subtotal - descontoValor, 0) + freteValor;
    const firstItem = normalizedItems[0];
    const custos = await custosAtuaisPorModelo(
      normalizedItems.map((item) => item.modeloVela),
    );
    // Liga ao cadastro (cria a cliente se o nome ainda não existir).
    const clienteCadastro = await resolverClienteDaVenda(prisma, {
      clienteId: req.body.clienteId,
      nome: cliente,
    });

    // Envio repetido (clique duplo enquanto o servidor responde): se uma venda
    // idêntica foi gravada há instantes, devolve ela em vez de duplicar.
    const assinatura = assinaturaVenda({
      cliente: clienteCadastro.nome,
      dataVenda: new Date(dataVenda || new Date()),
      formaPagamento,
      total,
      itens: normalizedItems,
    });
    const recentes = await prisma.venda.findMany({
      where: {
        clienteId: clienteCadastro.id,
        createdAt: { gte: new Date(Date.now() - JANELA_VENDA_REPETIDA_MS) },
      },
      include: { itens: true },
    });
    const repetida = recentes.find((v) => assinaturaVenda(v) === assinatura);
    if (repetida) {
      return res.status(200).json({ ...repetida, duplicadaEvitada: true });
    }

    const venda = await prisma.venda.create({
      data: {
        dataVenda: new Date(dataVenda || new Date()),
        cliente: clienteCadastro.nome,
        clienteId: clienteCadastro.id,
        modeloVela: firstItem.modeloVela,
        quantidade: normalizedItems.reduce(
          (sum, item) => sum + item.quantidade,
          0,
        ),
        precoUnitario: firstItem.precoUnitario,
        total,
        desconto: descontoValor,
        obsDesconto: obsDesconto ?? "",
        frete: freteValor,
        obsCliente: obsCliente ?? "",
        formaPagamento,
        status,
        observacao: observacao ?? firstItem.observacao ?? "",
        itens: {
          create: normalizedItems.map((item) => ({
            modeloVela: item.modeloVela,
            quantidade: item.quantidade,
            precoUnitario: item.precoUnitario,
            total: item.quantidade * item.precoUnitario,
            custoUnitario: (() => {
              const custo = custos.get(item.modeloVela);
              return custo == null ? null : custo + item.custoExtraUnitario;
            })(),
            kitNome: item.kitNome,
            observacao: item.observacao ?? "",
          })),
        },
      },
      include: { itens: true },
    });

    // Saída do estoque de produtos prontos (se o controle já começou).
    await sincronizarEstoqueDaVenda(prisma, venda);
    // Caixa dos kits vendidos sai do estoque de embalagens.
    await sincronizarEmbalagensDaVenda(prisma, venda);
    return res.status(201).json(venda);
  }

  if ((req.method === "PUT" || req.method === "PATCH") && id) {
    const {
      dataVenda,
      cliente,
      modeloVela,
      quantidade,
      precoUnitario,
      desconto,
      obsDesconto,
      frete,
      obsCliente,
      formaPagamento,
      status,
      observacao,
      itens,
    } = req.body;

    const existing = await prisma.venda.findUnique({
      where: { id },
      include: { itens: true },
    });
    if (!existing) {
      return res.status(404).json({ error: "Venda não encontrada." });
    }

    const itemRows =
      Array.isArray(itens) && itens.length > 0
        ? itens
        : [{ modeloVela, quantidade, precoUnitario, observacao }];
    const normalizedItems = itemRows
      .filter(
        (item: any) =>
          item && item.modeloVela && Number(item.quantidade || 0) > 0,
      )
      .map((item: any) => ({
        modeloVela: item.modeloVela,
        quantidade: Number(item.quantidade || 0),
        precoUnitario: Number(item.precoUnitario || 0),
        observacao: item.observacao ?? "",
        kitNome: item.kitNome ? String(item.kitNome) : null,
        // Custo extra do kit (caixa, fita...) somado ao custo deste item.
        custoExtraUnitario: Math.max(Number(item.custoExtraUnitario || 0), 0),
      }));

    const subtotal =
      normalizedItems.length > 0
        ? normalizedItems.reduce(
            (sum, item) => sum + item.quantidade * item.precoUnitario,
            0,
          )
        : Number(existing.total || 0);
    const descontoValor = Number(desconto ?? existing.desconto ?? 0);
    const freteValor = Number(frete ?? existing.frete ?? 0);
    const total = Math.max(subtotal - descontoValor, 0) + freteValor;

    const firstItem = normalizedItems[0] ?? {
      modeloVela: existing.modeloVela,
      quantidade: existing.quantidade,
      precoUnitario: existing.precoUnitario,
      observacao: existing.observacao ?? "",
    };

    // Itens que já existiam mantêm o custo congelado na venda original; só
    // produtos novos/trocados recebem o custo de hoje.
    // Chave por modelo + kit: o mesmo modelo avulso e dentro de um kit tem
    // custos diferentes (o do kit inclui o custo extra).
    const custoKey = (modelo: string, kit: string | null) => `${modelo}|${kit ?? ""}`;
    const custoAnterior = new Map<string, number>();
    for (const item of existing.itens) {
      const key = custoKey(item.modeloVela, item.kitNome);
      if (item.custoUnitario != null && !custoAnterior.has(key)) {
        custoAnterior.set(key, item.custoUnitario);
      }
    }
    const custosHoje = await custosAtuaisPorModelo(
      normalizedItems
        .filter((item) => !custoAnterior.has(custoKey(item.modeloVela, item.kitNome)))
        .map((item) => item.modeloVela),
    );

    // Escrita aninhada: apagar e recriar os itens roda numa única transação.
    // Só mexe no cadastro se a cliente foi escolhida na lista ou o nome mudou;
    // editar uma venda antiga sem trocar o nome não cria cliente.
    const trocouCliente =
      (req.body.clienteId != null &&
        Number(req.body.clienteId) !== existing.clienteId) ||
      (cliente != null && chaveNome(cliente) !== chaveNome(existing.cliente));
    const clienteCadastro = trocouCliente
      ? await resolverClienteDaVenda(prisma, {
          clienteId: req.body.clienteId,
          nome: cliente ?? existing.cliente,
        })
      : null;

    const updated = await prisma.venda.update({
      where: { id },
      data: {
        dataVenda: dataVenda ? new Date(dataVenda) : existing.dataVenda,
        cliente: clienteCadastro?.nome ?? cliente ?? existing.cliente,
        clienteId: clienteCadastro ? clienteCadastro.id : existing.clienteId,
        modeloVela: firstItem.modeloVela,
        quantidade:
          normalizedItems.reduce((sum, item) => sum + item.quantidade, 0) ||
          existing.quantidade,
        precoUnitario: firstItem.precoUnitario || existing.precoUnitario,
        total,
        desconto: descontoValor,
        obsDesconto: obsDesconto ?? existing.obsDesconto ?? "",
        frete: freteValor,
        obsCliente: obsCliente ?? existing.obsCliente ?? "",
        formaPagamento: formaPagamento ?? existing.formaPagamento,
        status: status ?? existing.status,
        observacao: observacao ?? firstItem.observacao ?? existing.observacao,
        itens: {
          deleteMany: {},
          create: normalizedItems.map((item) => ({
            modeloVela: item.modeloVela,
            quantidade: item.quantidade,
            precoUnitario: item.precoUnitario,
            total: item.quantidade * item.precoUnitario,
            custoUnitario: (() => {
              const anterior = custoAnterior.get(custoKey(item.modeloVela, item.kitNome));
              if (anterior != null) return anterior;
              const hoje = custosHoje.get(item.modeloVela);
              return hoje == null ? null : hoje + item.custoExtraUnitario;
            })(),
            kitNome: item.kitNome,
            observacao: item.observacao ?? "",
          })),
        },
      },
      include: { itens: true },
    });

    await sincronizarEstoqueDaVenda(prisma, updated);
    await sincronizarEmbalagensDaVenda(prisma, updated);
    return res.status(200).json(updated);
  }

  if (req.method === "DELETE" && id) {
    const motivo = exigirMotivo(req);
    const existing = await prisma.venda.findUnique({ where: { id }, include: { itens: true } });
    if (!existing) {
      return res.status(404).json({ error: "Venda não encontrada." });
    }

    await prisma.$transaction(async (transaction) => {
      await transaction.vendaItem.deleteMany({ where: { vendaId: id } });
      await removerEstoqueDaVenda(transaction, id);
      await removerEmbalagensDaVenda(transaction, id);
      await transaction.venda.delete({ where: { id } });
      await registrarExclusao(transaction, req, {
        entidade: "venda",
        registroId: id,
        descricao: `Venda nº ${id} · ${existing.cliente} · ${dia(existing.dataVenda)} · ${reais(existing.total)} · ${(
          existing.itens.length ? existing.itens : [{ quantidade: existing.quantidade, modeloVela: existing.modeloVela }]
        )
          .map((item) => `${item.quantidade}x ${item.modeloVela}`)
          .join(", ")}`,
        motivo,
        dados: existing,
      });
    });
    return res.status(200).json({ message: "Venda excluída com sucesso." });
  }

  return res.status(405).json({ error: "Method not allowed" });
});
