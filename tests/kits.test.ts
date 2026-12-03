// Kits (lib/kits.ts) e o relatório de kits vendidos (rankingKits).
import { describe, expect, it } from "vitest";
import { custoDoKit, dividirPrecoKit, explodirKit, precoAvulso, type KitComponente } from "../lib/kits";
import { buildBase, rankingKits, type VendaRelatorio } from "../lib/relatorios";

const totalDe = (componentes: { quantidade: number }[], precos: number[]) =>
  Math.round(componentes.reduce((acc, c, i) => acc + c.quantidade * precos[i], 0) * 100) / 100;

const comp = (nome: string, quantidade: number, precoReferencia: number, modeloId = 1): KitComponente => ({
  modeloId,
  modeloNome: nome,
  quantidade,
  precoReferencia,
});

describe("divisão do preço do kit entre os modelos", () => {
  it("fecha exatamente o preço e é proporcional ao preço avulso", () => {
    const c = [comp("Vela MM (Patê)", 1, 39.9, 1), comp("Sab MM", 1, 16.9, 2)];
    const precos = dividirPrecoKit(c, 49.9);
    expect(totalDe(c, precos)).toBe(49.9);
    expect(precos[0]).toBeGreaterThan(precos[1]);
  });

  it("arredondamento vai para um item de quantidade 1 (3 x R$ 3,33… = R$ 10,00)", () => {
    const c = [1, 2, 3].map((i) => comp(`S${i}`, 1, 16.9, i));
    expect(totalDe(c, dividirPrecoKit(c, 10))).toBe(10);
  });

  it("fecha o total mesmo sem nenhum item de quantidade 1", () => {
    const c = [comp("Sab Paz", 2, 10.9, 1), comp("Sab Amor", 3, 10.9, 2)];
    const precos = dividirPrecoKit(c, 50);
    expect(Math.abs(c.reduce((a, x, i) => a + x.quantidade * precos[i], 0) - 50)).toBeLessThan(0.001);
  });

  it("sem preço de referência divide pela quantidade", () => {
    const c = [comp("A", 1, 0, 1), comp("B", 1, 0, 2)];
    expect(dividirPrecoKit(c, 21.9)).toEqual([10.95, 10.95]);
  });
});

describe("kit na venda", () => {
  const kit = {
    nome: "Kit MM",
    custoExtra: 4,
    componentes: [comp("Vela MM (Patê)", 1, 39.9, 1), comp("Sab MM", 1, 16.9, 2)],
  };

  it("separa N kits nos modelos, marcados com o kit", () => {
    const itens = explodirKit(kit, 2, 49.9);
    expect(itens.map((i) => i.quantidade)).toEqual([2, 2]);
    expect(totalDe(itens, itens.map((i) => i.precoUnitario))).toBe(99.8);
    expect(itens.every((i) => i.kitNome === "Kit MM")).toBe(true);
  });

  it("custo extra (embalagem) vai só no primeiro item", () => {
    const itens = explodirKit(kit, 2, 49.9);
    expect(itens.map((i) => i.custoExtraUnitario)).toEqual([4, 0]);
  });

  it("custo do kit = modelos × quantidade + custo extra", () => {
    expect(custoDoKit({ custoExtra: 4, componentes: [{ modeloId: 1, quantidade: 1 }, { modeloId: 2, quantidade: 2 }] }, { 1: 10, 2: 3 })).toBe(20);
    expect(custoDoKit({ custoExtra: 0, componentes: [{ modeloId: 9, quantidade: 1 }] }, {})).toBeNull();
  });

  it("preço avulso soma os modelos", () => {
    expect(precoAvulso(kit.componentes)).toBeCloseTo(56.8);
  });
});

describe("relatório de kits vendidos", () => {
  const formas = [{ name: "PIX", paymentGroup: "recebido" }];
  type ItemVenda = NonNullable<VendaRelatorio["itens"]>[number];
  const venda = (id: number, dia: string, itens: ItemVenda[]): VendaRelatorio => ({
    id,
    dataVenda: dia,
    cliente: `C${id}`,
    modeloVela: itens[0].modeloVela,
    quantidade: 1,
    total: itens.reduce((s, i) => s + i.quantidade * (i.precoUnitario ?? 0), 0),
    desconto: 0,
    formaPagamento: "PIX",
    status: "Entregue",
    itens,
  });
  const base = buildBase(
    [
      venda(1, "2026-12-01", [
        { modeloVela: "Vela MM", quantidade: 2, precoUnitario: 35.05, custoUnitario: 12, kitNome: "Kit MM" },
        { modeloVela: "Sab MM", quantidade: 2, precoUnitario: 14.85, custoUnitario: 5, kitNome: "Kit MM" },
      ]),
      venda(2, "2026-12-02", [
        { modeloVela: "Sab Paz", quantidade: 2, precoUnitario: 10.95, custoUnitario: 3, kitNome: "Kit Sab" },
        { modeloVela: "Sab Amor", quantidade: 2, precoUnitario: 10.95, custoUnitario: 3, kitNome: "Kit Sab" },
        { modeloVela: "Vela X", quantidade: 1, precoUnitario: 59.9, custoUnitario: 20 },
      ]),
      venda(3, "2026-12-03", [
        { modeloVela: "A", quantidade: 3, precoUnitario: 10, custoUnitario: null, kitNome: "Kit Antigo" },
        { modeloVela: "B", quantidade: 3, precoUnitario: 10, custoUnitario: 2, kitNome: "Kit Antigo" },
      ]),
    ],
    formas,
  );
  const composicoes = [
    { kit: "Kit MM", itens: [{ produto: "Vela MM", quantidade: 1 }, { produto: "Sab MM", quantidade: 1 }] },
    { kit: "Kit Sab", itens: [{ produto: "Sab Paz", quantidade: 2 }, { produto: "Sab Amor", quantidade: 2 }] },
  ];
  const porKit = Object.fromEntries(rankingKits(base.itens, composicoes).map((k) => [k.kit, k]));

  it("marca os itens que vieram de kit", () => {
    expect(base.itens.filter((i) => i.kit).length).toBe(6);
    expect(base.itens.find((i) => i.produto === "Vela X")?.kit).toBeNull();
  });

  it("conta kits, não itens (2+2 sabonetes = 1 kit)", () => {
    expect(porKit["Kit MM"].kits).toBe(2);
    expect(porKit["Kit Sab"].kits).toBe(1);
  });

  it("faturamento e custo do kit", () => {
    expect(porKit["Kit MM"].faturamento).toBeCloseTo(99.8);
    expect(porKit["Kit MM"].custo).toBeCloseTo(34);
  });

  it("kit sem composição cadastrada usa a própria venda", () => {
    expect(porKit["Kit Antigo"].kits).toBe(3);
    expect(porKit["Kit Antigo"].composicao).toBe("1x A + 1x B");
    expect(porKit["Kit Antigo"].unidadesSemCusto).toBe(3);
  });

  it("mostra a composição atual do cadastro e deixa avulsos de fora", () => {
    expect(porKit["Kit Sab"].composicao).toBe("2x Sab Paz + 2x Sab Amor");
    expect(porKit["Vela X"]).toBeUndefined();
  });
});

describe("kits numa venda (para a caixa do kit)", () => {
  it("conta kits pela composição, não itens", async () => {
    const { contarKitsNaVenda } = await import("../lib/kits");
    const composicoes = [
      { nome: "Kit MM", itens: [{ modeloNome: "Vela MM", quantidade: 1 }, { modeloNome: "Sab MM", quantidade: 1 }] },
      { nome: "Kit Sab", itens: [{ modeloNome: "Sab Paz", quantidade: 2 }, { modeloNome: "Sab Amor", quantidade: 2 }] },
    ];
    const r = contarKitsNaVenda(
      [
        { modeloVela: "Vela MM", quantidade: 3, kitNome: "Kit MM" },
        { modeloVela: "Sab MM", quantidade: 3, kitNome: "Kit MM" },
        { modeloVela: "Sab Paz", quantidade: 2, kitNome: "kit sab" },
        { modeloVela: "Sab Amor", quantidade: 2, kitNome: "kit sab" },
        { modeloVela: "Vela X", quantidade: 1, kitNome: null },
      ],
      composicoes,
    );
    expect(r.get("Kit MM")).toBe(3);
    expect(r.get("kit sab")).toBe(1);
    expect(r.size).toBe(2);
  });

  it("kit sem composição conhecida usa a menor quantidade", async () => {
    const { contarKitsNaVenda } = await import("../lib/kits");
    expect(contarKitsNaVenda([{ modeloVela: "A", quantidade: 2, kitNome: "Kit Antigo" }], []).get("Kit Antigo")).toBe(2);
  });
});
