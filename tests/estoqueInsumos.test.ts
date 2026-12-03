// Estoque de insumos (lib/estoqueInsumos.ts).
import { describe, expect, it } from "vitest";
import {
  ajustesContagemInsumos,
  baixasDaProducao,
  capacidadeProducao,
  chaveInsumo,
  compraDaEntrada,
  entradasDaCompra,
  situacaoInsumo,
} from "../lib/estoqueInsumos";

describe("situação do insumo", () => {
  it("zerado, abaixo do mínimo, ok e sem mínimo", () => {
    expect(situacaoInsumo(0, 100)).toBe("zerado");
    expect(situacaoInsumo(-5, null)).toBe("zerado");
    expect(situacaoInsumo(80, 100)).toBe("abaixo");
    expect(situacaoInsumo(100, 100)).toBe("ok");
    expect(situacaoInsumo(50, null)).toBe("sem_minimo");
  });
});

describe("compras", () => {
  it("só Aprovado/Recebido dão entrada", () => {
    expect(compraDaEntrada("Aprovado")).toBe(true);
    expect(compraDaEntrada(" Recebido ")).toBe(true);
    expect(compraDaEntrada("Pendente")).toBe(false);
  });

  it("entrada por insumo, somando linhas repetidas", () => {
    expect(
      entradasDaCompra([
        { insumoId: 1, quantidade: 1000 },
        { insumoId: 1, quantidade: 500 },
        { insumoId: 2, quantidade: 0 },
      ]),
    ).toEqual([{ insumoId: 1, quantidade: 1500 }]);
  });
});

describe("baixa da produção", () => {
  const ids = new Map([
    [chaveInsumo("Cera de Coco"), 1],
    [chaveInsumo("Essência Desacelerar"), 2],
  ]);

  it("tira cada insumo consumido (nome sem acento/maiúscula também casa)", () => {
    const r = baixasDaProducao(
      [
        { insumoNome: "cera de coco", quantidade: 3600 },
        { insumoNome: "Essencia Desacelerar", quantidade: 300 },
      ],
      ids,
    );
    expect(r.baixas).toEqual([
      { insumoId: 1, quantidade: -3600 },
      { insumoId: 2, quantidade: -300 },
    ]);
  });

  it("insumo sem cadastro fica de fora e é avisado", () => {
    const r = baixasDaProducao([{ insumoNome: "Pavio Inexistente", quantidade: 20 }], ids);
    expect(r.baixas).toEqual([]);
    expect(r.desconhecidos).toEqual(["Pavio Inexistente"]);
  });
});

describe("contagem de insumos", () => {
  it("ajusta só o que mudou, com decimais", () => {
    expect(
      ajustesContagemInsumos(
        [
          { insumoId: 1, contado: 2500 },
          { insumoId: 2, contado: 0.06 },
          { insumoId: 3, contado: 10 },
        ],
        new Map([
          [1, 2500],
          [2, 0.003],
        ]),
      ),
    ).toEqual([
      { insumoId: 2, quantidade: 0.057 },
      { insumoId: 3, quantidade: 10 },
    ]);
  });
});

describe("dá para produzir", () => {
  const vela = [
    { insumoNome: "Cera de Coco", quantidade: 180 },
    { insumoNome: "Essência Desacelerar", quantidade: 15 },
    { insumoNome: "Recipiente Vidro Grande", quantidade: 1 },
  ];

  it("o insumo que acaba primeiro limita", () => {
    const saldos = new Map([
      [chaveInsumo("Cera de Coco"), 2000], // 11
      [chaveInsumo("Essência Desacelerar"), 300], // 20
      [chaveInsumo("Recipiente Vidro Grande"), 8], // 8
    ]);
    expect(capacidadeProducao(vela, saldos)).toEqual({ unidades: 8, limitante: "Recipiente Vidro Grande", semCadastro: [] });
  });

  it("saldo negativo conta como zero", () => {
    const saldos = new Map([
      [chaveInsumo("Cera de Coco"), -10],
      [chaveInsumo("Essência Desacelerar"), 300],
      [chaveInsumo("Recipiente Vidro Grande"), 8],
    ]);
    expect(capacidadeProducao(vela, saldos).unidades).toBe(0);
  });

  it("insumo sem cadastro não limita, mas é avisado", () => {
    const saldos = new Map([
      [chaveInsumo("Cera de Coco"), 1800],
      [chaveInsumo("Essência Desacelerar"), 300],
    ]);
    expect(capacidadeProducao(vela, saldos)).toEqual({
      unidades: 10,
      limitante: "Cera de Coco",
      semCadastro: ["Recipiente Vidro Grande"],
    });
  });
});

describe("forma de controle", () => {
  it("compra vira estoque conforme o controle", async () => {
    const { quantidadeNoEstoque } = await import("../lib/estoqueInsumos");
    expect(quantidadeNoEstoque(10000, "exato", null)).toBe(10000);
    expect(quantidadeNoEstoque(14, "embalagem", 7)).toBe(2); // 14 g em potes de 7 g
    expect(quantidadeNoEstoque(3, "embalagem", null)).toBe(3); // sem conteúdo: já em embalagens
    expect(quantidadeNoEstoque(500, "sem_controle", null)).toBeNull();
  });

  it("converte o que foi digitado para a unidade do insumo", async () => {
    const { converterQuantidade } = await import("../lib/estoqueInsumos");
    expect(converterQuantidade("10 kg", "g")).toBe(10000);
    expect(converterQuantidade("1,5 L", "ml")).toBe(1500);
    expect(converterQuantidade("30 cm", "mt")).toBe(0.3);
    expect(converterQuantidade("500", "g")).toBe(500);
    expect(converterQuantidade("1.500,5", "g")).toBe(1500.5);
    expect(converterQuantidade("2 kg", "ml")).toBeNull(); // unidade não combina
    expect(converterQuantidade("abc", "g")).toBeNull();
  });

  it("sugere o controle pelo nome", async () => {
    const { sugerirControle } = await import("../lib/estoqueInsumos");
    expect(sugerirControle("Cera de Coco")).toEqual({ controle: "exato", categoria: "insumo" });
    expect(sugerirControle("Essência Desacelerar")).toEqual({ controle: "exato", categoria: "insumo" });
    expect(sugerirControle("Corante Pó Para Velas Branco")).toEqual({ controle: "embalagem", categoria: "insumo" });
    expect(sugerirControle("Pavio Natural - SEM PARAFINA (C2010)")).toEqual({ controle: "embalagem", categoria: "insumo" });
    expect(sugerirControle("Caixinha")).toEqual({ controle: "exato", categoria: "embalagem" });
    expect(sugerirControle("Tag Personalizada")).toEqual({ controle: "exato", categoria: "embalagem" });
    expect(sugerirControle("Dióxido de Titânio")).toEqual({ controle: "embalagem", categoria: "insumo" });
    expect(sugerirControle("Sem Corante")).toEqual({ controle: "sem_controle", categoria: "insumo" });
  });
});
