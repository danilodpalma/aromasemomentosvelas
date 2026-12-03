// Lista de compras (lib/listaCompras.ts).
import { describe, expect, it } from "vitest";
import {
  diasDesde,
  montarListaCompras,
  precisaComprar,
  quantidadeLegivel,
  quantidadeSugerida,
  textoPedido,
  type InsumoParaCompra,
} from "../lib/listaCompras";

const base: InsumoParaCompra = {
  id: 1,
  name: "Cera de Coco",
  unit: "g",
  active: true,
  stock: 2000,
  estoqueMinimo: 3000,
  unitCost: 0.04,
  controle: "exato",
  conteudoEmbalagem: null,
  quantidadeCompra: 10000,
  fornecedor: { id: 7, nome: "Fornecedor Cera" },
};

describe("o que entra na lista", () => {
  it("só controlado, ativo, com mínimo e abaixo dele", () => {
    expect(precisaComprar(base)).toBe(true);
    expect(precisaComprar({ ...base, stock: 3000 })).toBe(false);
    expect(precisaComprar({ ...base, estoqueMinimo: null })).toBe(false);
    expect(precisaComprar({ ...base, controle: "sem_controle" })).toBe(false);
    expect(precisaComprar({ ...base, active: false })).toBe(false);
  });
});

describe("quantidade sugerida", () => {
  it("usa a quantidade padrão de compra", () => {
    expect(quantidadeSugerida(base)).toEqual({ sugerido: 10000, embalagens: null });
  });

  it("sem quantidade padrão: o que falta para o mínimo", () => {
    expect(quantidadeSugerida({ ...base, quantidadeCompra: null })).toEqual({ sugerido: 1000, embalagens: null });
  });

  it("por embalagem arredonda para embalagens inteiras", () => {
    const corante = { ...base, name: "Corante", controle: "embalagem", conteudoEmbalagem: 7, stock: 0, estoqueMinimo: 2 };
    expect(quantidadeSugerida({ ...corante, quantidadeCompra: null })).toEqual({ sugerido: 14, embalagens: 2 });
    expect(quantidadeSugerida({ ...corante, quantidadeCompra: 10 })).toEqual({ sugerido: 14, embalagens: 2 }); // 10 g = 2 potes de 7 g
  });
});

describe("agrupamento por fornecedor", () => {
  it("agrupa, soma o custo e deixa 'sem fornecedor' por último", () => {
    const grupos = montarListaCompras([
      base,
      { ...base, id: 2, name: "Essência", unit: "ml", stock: 50, estoqueMinimo: 100, quantidadeCompra: 1000, unitCost: 0.3, fornecedor: null },
      { ...base, id: 3, name: "Base", stock: 500, estoqueMinimo: 1000, quantidadeCompra: 2000 },
      { ...base, id: 4, name: "Ok", stock: 9999 },
    ]);
    expect(grupos.map((g) => g.fornecedor)).toEqual(["Fornecedor Cera", "Sem fornecedor definido"]);
    expect(grupos[0].itens.map((i) => i.nome)).toEqual(["Base", "Cera de Coco"]);
    expect(grupos[0].total).toBeCloseTo(480); // 10000×0,04 + 2000×0,04
  });
});

describe("texto do pedido", () => {
  it("lista com quantidades legíveis", () => {
    const texto = textoPedido({
      fornecedor: "X",
      itens: [
        { insumoId: 1, nome: "Cera de Coco", unidade: "g", saldo: 0, minimo: 0, sugerido: 10000, embalagens: null, custoEstimado: 0 },
        { insumoId: 2, nome: "Corante", unidade: "g", saldo: 0, minimo: 0, sugerido: 14, embalagens: 2, custoEstimado: 0 },
      ],
    });
    expect(texto).toContain("• Cera de Coco: 10 kg");
    expect(texto).toContain("• Corante: 14 g (2 emb.)");
  });

  it("quantidades legíveis", () => {
    expect(quantidadeLegivel(1500, "ml")).toBe("1,5 L");
    expect(quantidadeLegivel(50, "mt")).toBe("50 m");
  });
});

describe("lembrete de contagem", () => {
  it("dias desde a última contagem", () => {
    expect(diasDesde("2026-11-13T10:00:00Z", new Date("2026-12-03T12:00:00Z"))).toBe(20);
    expect(diasDesde(null)).toBeNull();
  });
});
