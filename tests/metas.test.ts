// Meta de faturamento do mês (lib/metas.ts).
import { describe, expect, it } from "vitest";
import { diasNoMes, metaDoMes, progressoMeta } from "../lib/metas";

describe("qual meta vale no mês", () => {
  const metas = { "2026-12": 8000, "2026-02": 0, padrao: 5000 };

  it("usa a meta do mês quando existe", () => {
    expect(metaDoMes("2026-12", metas)).toEqual({ valor: 8000, origem: "mes" });
  });

  it("sem meta própria (ou zerada) usa a padrão", () => {
    expect(metaDoMes("2026-11", metas)).toEqual({ valor: 5000, origem: "padrao" });
    expect(metaDoMes("2026-02", metas)).toEqual({ valor: 5000, origem: "padrao" });
  });

  it("sem nenhuma meta não há meta", () => {
    expect(metaDoMes("2026-11", {})).toEqual({ valor: null, origem: null });
  });
});

describe("dias do mês", () => {
  it("considera fevereiro e anos bissextos", () => {
    expect(diasNoMes("2026-02")).toBe(28);
    expect(diasNoMes("2028-02")).toBe(29);
    expect(diasNoMes("2026-12")).toBe(31);
  });
});

describe("progresso da meta", () => {
  it("mês atual: falta, venda por dia (contando hoje) e projeção", () => {
    const p = progressoMeta({ mes: "2026-12", meta: 6200, faturamento: 1000, hoje: "2026-12-02" });
    expect(p.situacao).toBe("atual");
    expect(p.falta).toBe(5200);
    expect(p.diasRestantes).toBe(30); // 2 a 31
    expect(p.porDiaNecessario).toBeCloseTo(5200 / 30);
    expect(p.projecao).toBeCloseTo(15500); // 500/dia × 31
    expect(p.percentual).toBeCloseTo(16.13, 1);
  });

  it("meta batida: não pede venda por dia", () => {
    const p = progressoMeta({ mes: "2026-12", meta: 1000, faturamento: 1200, hoje: "2026-12-20" });
    expect(p.atingida).toBe(true);
    expect(p.falta).toBe(0);
    expect(p.porDiaNecessario).toBeNull();
  });

  it("mês passado: sem dias restantes, projeção = resultado", () => {
    const p = progressoMeta({ mes: "2026-11", meta: 5000, faturamento: 4000, hoje: "2026-12-02" });
    expect(p.situacao).toBe("passado");
    expect(p.diasRestantes).toBe(0);
    expect(p.porDiaNecessario).toBeNull();
    expect(p.projecao).toBe(4000);
  });

  it("mês futuro: todos os dias restantes, sem projeção", () => {
    const p = progressoMeta({ mes: "2027-01", meta: 3100, faturamento: 0, hoje: "2026-12-02" });
    expect(p.situacao).toBe("futuro");
    expect(p.diasRestantes).toBe(31);
    expect(p.porDiaNecessario).toBe(100);
    expect(p.projecao).toBeNull();
  });
});
