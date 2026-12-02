// Regras de Vendas → Relatórios (lib/relatorios.ts): períodos, faturamento,
// rankings, clientes, a receber e produtos parados.
import { describe, expect, it } from "vitest";
import {
  addMonths,
  aReceberEmAberto,
  buildBase,
  campeoesDoMes,
  clientesSemComprar,
  comparisonPeriod,
  filterBase,
  matrizMensal,
  monthsBetween,
  produtosParados,
  rankingProdutos,
  resolvePeriod,
  resumoClientes,
  totais,
  variacao,
  type VendaRelatorio,
} from "../lib/relatorios";

const semFiltro = { month: 1, year: 2026, from: "", to: "" };

describe("períodos", () => {
  it("soma meses respeitando o fim do mês e a virada de ano", () => {
    expect(addMonths("2026-11-30", -1)).toBe("2026-10-31");
    expect(addMonths("2024-02-29", -12)).toBe("2023-02-28");
    expect(addMonths("2026-01-15", -2)).toBe("2025-11-15");
  });

  it("resolve os modos de período", () => {
    expect(resolvePeriod("ultimos3", semFiltro, "2026-12-02").from).toBe("2026-10-01");
    const mes = resolvePeriod("mes", { ...semFiltro, month: 3 });
    expect([mes.from, mes.to]).toEqual(["2026-03-01", "2026-03-31"]);
  });

  it("calcula o período de comparação", () => {
    const mes = resolvePeriod("mes", { ...semFiltro, month: 3 });
    expect(comparisonPeriod("mes", mes, "anterior")?.to).toBe("2026-02-28");
    expect(comparisonPeriod("mes", mes, "anoAnterior")?.from).toBe("2025-03-01");

    const personalizado = resolvePeriod("personalizado", { ...semFiltro, from: "2026-03-10", to: "2026-03-19" });
    const anterior = comparisonPeriod("personalizado", personalizado, "anterior");
    expect([anterior?.from, anterior?.to]).toEqual(["2026-02-28", "2026-03-09"]);

    expect(comparisonPeriod("tudo", resolvePeriod("tudo", semFiltro), "anterior")).toBeNull();
  });

  it("lista os meses entre duas datas", () => {
    expect(monthsBetween("2025-11-20", "2026-02-01")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });
});

// ---------------------------------------------------------------------------
const formas = [
  { name: "Pix", paymentGroup: "recebido" },
  { name: "A receber", paymentGroup: "a_receber" },
  { name: "Presente", paymentGroup: "doacao" },
];

type Item = [modelo: string, quantidade: number, preco: number, custo?: number];

function venda(
  id: number,
  dia: string,
  cliente: string,
  forma: string,
  itens: Item[],
  desconto = 0,
  status = "Entregue",
  frete = 0,
): VendaRelatorio {
  return {
    id,
    dataVenda: `${dia}T00:00:00.000Z`,
    cliente,
    modeloVela: itens[0][0],
    quantidade: 0,
    desconto,
    frete,
    formaPagamento: forma,
    status,
    total: itens.reduce((s, i) => s + i[1] * i[2], 0) - desconto + frete,
    itens: itens.map((i) => ({ modeloVela: i[0], quantidade: i[1], precoUnitario: i[2], custoUnitario: i[3] ?? null })),
  };
}

const vendas = [
  venda(1, "2026-01-05", "Maria", "Pix", [["Lavanda", 2, 50, 20], ["Canela", 1, 100, 30]], 20, "Entregue", 15),
  venda(2, "2026-01-20", "maria ", "A receber", [["Lavanda", 1, 50, 20]]),
  venda(3, "2026-02-03", "Joao", "Pix", [["Canela", 3, 100, 30]]),
  venda(4, "2026-02-04", "Ana", "Presente", [["Lavanda", 5, 50, 20]]),
  venda(5, "2026-02-05", "Ana", "Pix", [["Lavanda", 9, 50, 20]], 0, "Cancelado"),
  venda(6, "2026-02-06", "Bia", "Boleto estranho", [["Lavanda", 1, 50, 20]]),
];
const base = buildBase(vendas, formas);
const ano = filterBase(base, { from: "2026-01-01", to: "2026-12-31" }, "vendas");

describe("base dos relatórios", () => {
  it("separa vendas com forma de pagamento sem tipo", () => {
    expect(base.semTipo).toEqual({ pedidos: 1, formas: ["Boleto estranho"] });
  });

  it("ranking com desconto rateado, sem doação nem cancelada", () => {
    const ranking = rankingProdutos(ano.itens).sort((a, b) => b.faturamento - a.faturamento);
    expect(ranking.map((x) => [x.produto, x.unidades, Math.round(x.faturamento * 100) / 100])).toEqual([
      ["Canela", 4, 390],
      ["Lavanda", 3, 140],
    ]);
    expect(Math.round(ranking[0].margem)).toBe(270);
  });

  it("faturamento não inclui o frete", () => {
    expect(totais(ano).faturamento).toBe(530);
  });

  it("campeões do mês", () => {
    const matriz = matrizMensal(ano.itens);
    expect(campeoesDoMes(matriz, "2026-01", "unidades").produtos).toEqual(["Lavanda"]);
    expect(campeoesDoMes(matriz, "2026-01", "faturamento").produtos).toEqual(["Lavanda"]);
    expect(campeoesDoMes(matriz, "2026-02", "unidades").produtos).toEqual(["Canela"]);
  });

  it("doações contam unidades mas não faturamento", () => {
    const comDoacoes = filterBase(base, { from: null, to: null }, "com_doacoes");
    expect(campeoesDoMes(matrizMensal(comDoacoes.itens), "2026-02", "unidades").produtos).toEqual(["Lavanda"]);
    expect(rankingProdutos(comDoacoes.itens).find((x) => x.produto === "Lavanda")?.faturamento).toBe(140);
  });
});

describe("clientes e pagamentos", () => {
  it("junta nomes iguais com maiúsculas/espaços diferentes", () => {
    expect(resumoClientes(ano.vendas).find((c) => c.cliente.trim() === "maria")?.pedidos).toBe(2);
  });

  it("lista clientes sem comprar há mais de N dias", () => {
    expect(clientesSemComprar(base.vendas, 60, "2026-12-02").map((c) => c.cliente.trim())).toEqual(["Joao", "maria"]);
  });

  it("lista vendas a receber com os dias em aberto", () => {
    expect(aReceberEmAberto(base.vendas, "2026-12-02").map((x) => [x.id, x.diasEmAberto])).toEqual([[2, 316]]);
  });
});

describe("produtos parados e variação", () => {
  it("lista modelos ativos sem venda no período", () => {
    const parados = produtosParados(
      [
        { id: 1, nome: "Lavanda", ativo: true },
        { id: 2, nome: "Alecrim", ativo: true },
        { id: 3, nome: "Velha", ativo: false },
      ],
      filterBase(base, { from: "2026-02-01", to: "2026-02-28" }, "vendas").itens,
      ano.itens,
    );
    expect(parados.map((x) => [x.nome, x.ultimaVenda])).toEqual([
      ["Alecrim", null],
      ["Lavanda", "2026-01-20"],
    ]);
  });

  it("variação percentual (sem base = null)", () => {
    expect(variacao(150, 100)).toBe(50);
    expect(variacao(5, 0)).toBeNull();
  });
});
