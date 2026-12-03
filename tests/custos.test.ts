// Custo do modelo (lib/custos.ts): pavio comprado por metro cobrado pelo comprimento.
import { describe, expect, it } from "vitest";
import { calcularCustoModelo, consumoInsumos } from "../lib/custos";

const insumos = [
  { name: "Cera de Coco", unitCost: 0.04, unit: "g" },
  { name: "Pavio Natural A2040", unitCost: 0.76, unit: "mt" }, // R$ 0,76 o metro
  { name: "Pavio de Algodão", unitCost: 0.3, unit: "und" }, // já cortado
];

const vela = (pavio: string, pavioCm: number | null = null) => ({
  baseNome: "Cera de Coco",
  ceraGr: 100,
  esenciaMl: 0,
  pavio,
  pavioCm,
  coranteGr: 0,
  extratoGr: 0,
  laurilGr: 0,
  embalagem: 0,
  maoDeObra: 0,
  margemLucro: 0,
});

const custoPavio = (modelo: ReturnType<typeof vela>) =>
  calcularCustoModelo(modelo, insumos).breakdown.find((b) => b.label.startsWith("Pavio"))?.value ?? 0;

describe("custo do pavio", () => {
  it("pavio por metro sem comprimento usa 10 cm (mesmo custo de antes)", () => {
    expect(custoPavio(vela("Pavio Natural A2040"))).toBeCloseTo(0.076);
  });

  it("pavio por metro usa o comprimento do modelo", () => {
    expect(custoPavio(vela("Pavio Natural A2040", 15))).toBeCloseTo(0.114);
  });

  it("pavio por unidade custa 1 unidade, independente do comprimento", () => {
    expect(custoPavio(vela("Pavio de Algodão", 15))).toBeCloseTo(0.3);
  });

  it("o resto do custo não muda", () => {
    expect(calcularCustoModelo(vela("Pavio Natural A2040", 15), insumos).insumoCost).toBeCloseTo(4 + 0.114);
  });
});

describe("consumo do pavio", () => {
  it("com comprimento registra em metros; sem comprimento, 1 unidade", () => {
    expect(consumoInsumos(vela("Pavio Natural A2040", 15)).find((c) => c.insumoNome.startsWith("Pavio"))).toEqual({
      insumoNome: "Pavio Natural A2040",
      quantidade: 0.15,
      unidade: "mt",
    });
    expect(consumoInsumos(vela("Pavio Natural A2040")).find((c) => c.insumoNome.startsWith("Pavio"))?.unidade).toBe("und");
  });
});
