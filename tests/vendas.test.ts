// Proteção contra venda duplicada no clique repetido (lib/vendas.ts).
import { describe, expect, it } from "vitest";
import { assinaturaVenda } from "../lib/vendas";

const venda = {
  cliente: "Jessica",
  dataVenda: "2026-12-04",
  formaPagamento: "PIX",
  total: 79.8,
  itens: [
    { modeloVela: "Vela Cookies de Natal", quantidade: 1, precoUnitario: 39.9 },
    { modeloVela: "Vela Café com Chocolate e Trufa Belga", quantidade: 1, precoUnitario: 39.9 },
  ],
};

describe("assinatura da venda", () => {
  it("mesma venda (maiúsculas, espaços, ordem dos itens) = mesma assinatura", () => {
    expect(
      assinaturaVenda({
        ...venda,
        cliente: " jessica ",
        dataVenda: new Date("2026-12-04T00:00:00.000Z"),
        itens: [...venda.itens].reverse(),
      }),
    ).toBe(assinaturaVenda(venda));
  });

  it("qualquer diferença real muda a assinatura", () => {
    const base = assinaturaVenda(venda);
    expect(assinaturaVenda({ ...venda, total: 39.9 })).not.toBe(base);
    expect(assinaturaVenda({ ...venda, dataVenda: "2026-12-05" })).not.toBe(base);
    expect(assinaturaVenda({ ...venda, formaPagamento: "Crédito" })).not.toBe(base);
    expect(assinaturaVenda({ ...venda, itens: [{ ...venda.itens[0], quantidade: 2 }, venda.itens[1]] })).not.toBe(base);
  });
});
