// lib/kits.ts
// Regras dos kits (sem dependências de servidor: usado pelas telas e pela API).
// Kit = modelos já cadastrados + custo extra (caixa, fita, cartão...). Na venda,
// o kit é gravado SEPARADO nos modelos, com o preço dividido entre eles, para os
// relatórios por vela continuarem certos; cada item guarda o nome do kit.

export type KitComponente = {
  modeloId: number;
  modeloNome: string;
  /** Quantas unidades deste modelo vão em 1 kit. */
  quantidade: number;
  /** Preço de venda avulso do modelo (peso para dividir o preço do kit). */
  precoReferencia: number;
};

export type KitParaVenda = {
  nome: string;
  custoExtra: number;
  componentes: KitComponente[];
};

export type ItemDeKit = {
  modeloVela: string;
  quantidade: number;
  precoUnitario: number;
  kitNome: string;
  /** Custo extra do kit por unidade deste item (só no primeiro componente). */
  custoExtraUnitario: number;
};

const round = (value: number, casas = 2) => {
  const f = 10 ** casas;
  return Math.round((value + Number.EPSILON) * f) / f;
};

/**
 * Divide 1 kit vendido por `precoKit` entre os componentes, na proporção do
 * preço avulso de cada um. A soma (quantidade × preço) dá exatamente o preço do
 * kit: a diferença de arredondamento vai para um componente de quantidade 1.
 */
export function dividirPrecoKit(componentes: KitComponente[], precoKit: number): number[] {
  if (componentes.length === 0) return [];
  const pesos = componentes.map((c) => Math.max(c.precoReferencia, 0) * c.quantidade);
  const somaPesos = pesos.reduce((a, b) => a + b, 0);
  const pesosFinais = somaPesos > 0 ? pesos : componentes.map((c) => c.quantidade);
  const total = pesosFinais.reduce((a, b) => a + b, 0);

  const precos = componentes.map((c, i) => round((precoKit * pesosFinais[i]) / total / c.quantidade));
  const soma = componentes.reduce((acc, c, i) => acc + c.quantidade * precos[i], 0);
  const resto = round(precoKit - soma);
  if (resto !== 0) {
    const alvo = componentes.findIndex((c) => c.quantidade === 1);
    if (alvo >= 0) {
      precos[alvo] = round(precos[alvo] + resto);
    } else {
      // Nenhum componente unitário: guarda mais casas para fechar o total.
      precos[0] = round(precos[0] + resto / componentes[0].quantidade, 4);
    }
  }
  return precos;
}

/** Transforma "N kits a R$ X" nos itens de modelo que vão para a venda. */
export function explodirKit(kit: KitParaVenda, quantidadeKits: number, precoKit: number): ItemDeKit[] {
  const precos = dividirPrecoKit(kit.componentes, precoKit);
  return kit.componentes.map((c, i) => ({
    modeloVela: c.modeloNome,
    quantidade: c.quantidade * quantidadeKits,
    precoUnitario: precos[i],
    kitNome: kit.nome,
    custoExtraUnitario: i === 0 ? round(kit.custoExtra / c.quantidade, 4) : 0,
  }));
}

/** Custo de 1 kit: soma dos custos dos modelos + custo extra. Null se faltar custo de algum modelo. */
export function custoDoKit(
  kit: { custoExtra: number; componentes: Array<{ modeloId: number; quantidade: number }> },
  custosPorModelo: Record<number, number>,
): number | null {
  let soma = kit.custoExtra || 0;
  for (const c of kit.componentes) {
    const custo = custosPorModelo[c.modeloId];
    if (custo == null) return null;
    soma += custo * c.quantidade;
  }
  return soma;
}

/** Quanto sairia comprando os itens avulsos (para comparar com o preço do kit). */
export function precoAvulso(componentes: Array<{ quantidade: number; precoReferencia: number }>) {
  return componentes.reduce((acc, c) => acc + c.quantidade * c.precoReferencia, 0);
}

const chave = (texto: string) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

/**
 * Quantos kits saíram numa venda. Os itens guardam o nome do kit; divide as
 * unidades de cada modelo pelas unidades dele em 1 kit (composição atual) e
 * usa o menor resultado. Kit sem composição conhecida: menor quantidade.
 */
export function contarKitsNaVenda(
  itens: Array<{ modeloVela: string; quantidade: number; kitNome?: string | null }>,
  composicoes: Array<{ nome: string; itens: Array<{ modeloNome: string; quantidade: number }> }>,
) {
  const porKit = new Map<string, { nome: string; unidades: Map<string, number> }>();
  for (const item of itens) {
    if (!item.kitNome || !(item.quantidade > 0)) continue;
    const k = chave(item.kitNome);
    const grupo = porKit.get(k) ?? { nome: item.kitNome, unidades: new Map<string, number>() };
    grupo.unidades.set(chave(item.modeloVela), (grupo.unidades.get(chave(item.modeloVela)) ?? 0) + item.quantidade);
    porKit.set(k, grupo);
  }
  const resultado = new Map<string, number>();
  for (const [k, grupo] of porKit) {
    const composicao = composicoes.find((c) => chave(c.nome) === k);
    const divisoes = composicao
      ? composicao.itens
          .filter((c) => c.quantidade > 0 && grupo.unidades.has(chave(c.modeloNome)))
          .map((c) => (grupo.unidades.get(chave(c.modeloNome)) ?? 0) / c.quantidade)
      : [];
    const kits = divisoes.length ? Math.round(Math.min(...divisoes)) : Math.min(...grupo.unidades.values());
    resultado.set(grupo.nome, Math.max(kits, 1));
  }
  return resultado;
}
