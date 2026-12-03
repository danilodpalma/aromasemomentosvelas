// Estoque de produtos prontos (lib/estoque.ts) e consumo de insumos (lib/custos.ts).
import { describe, expect, it } from "vitest";
import {
  ajustesDaContagem,
  chaveModelo,
  consumoDaProducao,
  encomendasForaDaFila,
  saidasDaVenda,
  situacaoDoSaldo,
  vendaControlada,
} from "../lib/estoque";
import { consumoInsumos } from "../lib/custos";

const modelos = new Map([
  [chaveModelo("Vela Desacelerar"), 7],
  [chaveModelo("Sabonete Desacelerar"), 9],
]);

describe("saldo", () => {
  it("positivo = disponível; negativo = a produzir (encomenda)", () => {
    expect(situacaoDoSaldo(5)).toEqual({ disponivel: 5, aProduzir: 0 });
    expect(situacaoDoSaldo(-2)).toEqual({ disponivel: 0, aProduzir: 2 });
  });
});

describe("saídas da venda", () => {
  it("uma saída por modelo, juntando itens repetidos (ex.: avulso + dentro de kit)", () => {
    const { saidas } = saidasDaVenda(
      {
        status: "Entregue",
        itens: [
          { modeloVela: "Vela Desacelerar", quantidade: 1 },
          { modeloVela: "vela desacelerar ", quantidade: 2 },
          { modeloVela: "Sabonete Desacelerar", quantidade: 1 },
        ],
      },
      modelos,
    );
    expect(saidas).toEqual([
      { modeloId: 7, quantidade: -3 },
      { modeloId: 9, quantidade: -1 },
    ]);
  });

  it("venda cancelada não tira do estoque", () => {
    expect(saidasDaVenda({ status: "Cancelado", itens: [{ modeloVela: "Vela Desacelerar", quantidade: 1 }] }, modelos).saidas).toEqual([]);
  });

  it("modelo que não existe mais fica de fora e é avisado", () => {
    const r = saidasDaVenda({ status: "Entregue", itens: [{ modeloVela: "Vela Antiga", quantidade: 1 }] }, modelos);
    expect(r.saidas).toEqual([]);
    expect(r.desconhecidos).toEqual(["Vela Antiga"]);
  });

  it("venda antiga sem itens usa o produto da própria venda", () => {
    expect(saidasDaVenda({ status: "Produção", modeloVela: "Vela Desacelerar", quantidade: 2 }, modelos).saidas).toEqual([
      { modeloId: 7, quantidade: -2 },
    ]);
  });
});

describe("início do controle", () => {
  it("só vendas lançadas depois da contagem inicial mexem no estoque", () => {
    const inicio = "2026-12-03T14:00:00.000Z";
    expect(vendaControlada("2026-12-03T15:00:00.000Z", inicio)).toBe(true);
    expect(vendaControlada("2026-12-03T13:59:00.000Z", inicio)).toBe(false);
    expect(vendaControlada("2026-12-03T15:00:00.000Z", null)).toBe(false);
  });
});

describe("contagem", () => {
  it("gera ajuste só onde o contado difere do saldo", () => {
    const saldos = new Map([
      [7, 10],
      [9, -2],
    ]);
    expect(
      ajustesDaContagem(
        [
          { modeloId: 7, contado: 10 },
          { modeloId: 9, contado: 3 },
          { modeloId: 11, contado: 4 },
        ],
        saldos,
      ),
    ).toEqual([
      { modeloId: 9, quantidade: 5 },
      { modeloId: 11, quantidade: 4 },
    ]);
  });
});

describe("consumo de insumos", () => {
  const vela = {
    baseNome: "Cera de Coco",
    base2Nome: "",
    ceraGr: 180,
    cera2Gr: 0,
    esenciaMl: 15,
    essenciaNome: "Essência Desacelerar",
    pavio: "Pavio Natural",
    coranteNome: "Corante Lilás",
    coranteGr: 0.003,
    recipiente: "Recipiente Vidro Grande",
    pedra: "",
    pedraGr: 0,
    extrato: "",
    extratoGr: 0,
    lauril: "",
    laurilGr: 0,
    embalagem: 2,
    maoDeObra: 5,
    margemLucro: 80,
  };

  it("lista só os insumos usados no modelo, com as mesmas quantidades do custo", () => {
    expect(consumoInsumos(vela)).toEqual([
      { insumoNome: "Cera de Coco", quantidade: 180, unidade: "g" },
      { insumoNome: "Essência Desacelerar", quantidade: 15, unidade: "ml" },
      { insumoNome: "Pavio Natural", quantidade: 1, unidade: "und" },
      { insumoNome: "Corante Lilás", quantidade: 0.003, unidade: "g" },
      { insumoNome: "Recipiente Vidro Grande", quantidade: 1, unidade: "und" },
    ]);
  });

  it("multiplica pela quantidade produzida (20 velas)", () => {
    const consumo = consumoDaProducao(consumoInsumos(vela), 20);
    expect(consumo.find((c) => c.insumoNome === "Cera de Coco")?.quantidade).toBe(3600);
    expect(consumo.find((c) => c.insumoNome === "Corante Lilás")?.quantidade).toBe(0.06);
  });
});

describe("encomendas fora da fila", () => {
  it("mostra só o que falta pôr na fila, descontando o que já está nela", () => {
    expect(
      encomendasForaDaFila(
        [
          { id: 7, nome: "Vela Desacelerar", saldo: -3 },
          { id: 9, nome: "Sabonete Desacelerar", saldo: -1 },
          { id: 11, nome: "Vela Silêncio", saldo: 4 },
        ],
        [{ modeloId: 7, quantidade: 1 }, { modeloId: 9, quantidade: 2 }],
      ),
    ).toEqual([{ modeloId: 7, nome: "Vela Desacelerar", aProduzir: 3, naFila: 1, falta: 2 }]);
  });
});
