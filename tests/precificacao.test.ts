// Avaliação do preço praticado na Precificação (lib/precificacao.ts).
import { describe, expect, it } from "vitest";
import { avaliarPreco, faixaDaMargem, normalizarFaixas } from "../lib/precificacao";

const faixas = { verde: 50, amarela: 35 };

describe("faixa da margem", () => {
  it("usa os limites como mínimos de cada faixa", () => {
    expect(faixaDaMargem(50, faixas)).toBe("verde");
    expect(faixaDaMargem(49.9, faixas)).toBe("amarela");
    expect(faixaDaMargem(35, faixas)).toBe("amarela");
    expect(faixaDaMargem(34.9, faixas)).toBe("vermelha");
  });

  it("faixas invertidas nos parâmetros: a maior vira o verde", () => {
    expect(normalizarFaixas(30, 50)).toEqual({ verde: 50, amarela: 30 });
    expect(normalizarFaixas(null, null)).toEqual({ verde: 50, amarela: 30 });
  });
});

describe("avaliação do preço praticado", () => {
  it("Vela na Latinha: R$ 12 com custo R$ 10,30 e sugerido R$ 18,54", () => {
    const a = avaliarPreco({ custo: 10.3, sugerido: 18.54, praticado: 12, faixas });
    expect(a.margemReal).toBeCloseTo(14.17, 1);
    expect(a.faixa).toBe("vermelha");
    expect(a.abaixoDoSugerido).toBe(6.54);
    expect(a.precisaAtencao).toBe(true);
  });

  it("preço acima do sugerido e margem verde não pede atenção", () => {
    const a = avaliarPreco({ custo: 20, sugerido: 36, praticado: 59.9, faixas });
    expect(a.faixa).toBe("verde");
    expect(a.abaixoDoSugerido).toBeNull();
    expect(a.precisaAtencao).toBe(false);
  });

  it("abaixo do sugerido mesmo com margem boa pede atenção", () => {
    const a = avaliarPreco({ custo: 10, sugerido: 40, praticado: 30, faixas });
    expect(a.faixa).toBe("verde");
    expect(a.abaixoDoSugerido).toBe(10);
    expect(a.precisaAtencao).toBe(true);
  });

  it("diferença de arredondamento (< 1 centavo) não conta", () => {
    expect(avaliarPreco({ custo: 10, sugerido: 17.294, praticado: 17.29, faixas }).abaixoDoSugerido).toBeNull();
  });

  it("sem preço praticado não avalia", () => {
    expect(avaliarPreco({ custo: 10, sugerido: 18, praticado: 0, faixas })).toEqual({
      margemReal: null,
      faixa: null,
      abaixoDoSugerido: null,
      precisaAtencao: false,
    });
  });
});
