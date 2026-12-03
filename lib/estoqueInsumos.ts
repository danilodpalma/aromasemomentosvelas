// lib/estoqueInsumos.ts
// Regras do estoque de insumos (sem dependências de servidor). Saldo de cada
// insumo = soma dos movimentos: compra (+), produção concluída (−), contagem (±).
import { normalizeText } from "./vendas";

export const TIPOS_MOVIMENTO_INSUMO = {
  compra: "Compra",
  producao: "Produção",
  ajuste: "Contagem",
  abertura: "Aberta",
  venda: "Venda (kit)",
} as const;

export type TipoMovimentoInsumo = keyof typeof TIPOS_MOVIMENTO_INSUMO;

/** Compras com estes status já deram entrada no estoque. */
export const STATUS_COMPRA_COM_ENTRADA = ["Aprovado", "Recebido"];

export const compraDaEntrada = (status: string | null | undefined) =>
  STATUS_COMPRA_COM_ENTRADA.includes(String(status ?? "").trim());

/** Chave para achar o insumo pelo nome usado no modelo (sem acento/maiúsculas). */
export const chaveInsumo = (nome: string) => normalizeText(nome ?? "");

const arredondar = (valor: number) => Math.round(valor * 1000) / 1000;

export type SituacaoInsumo = "zerado" | "abaixo" | "ok" | "sem_minimo";

/** Zerado (≤ 0), abaixo do mínimo, ok, ou sem mínimo definido. */
export function situacaoInsumo(saldo: number, minimo: number | null | undefined): SituacaoInsumo {
  if (saldo <= 0) return "zerado";
  if (minimo == null || minimo <= 0) return "sem_minimo";
  return saldo < minimo ? "abaixo" : "ok";
}

/**
 * Baixas de insumo de uma produção concluída (quantidade negativa). Insumo do
 * modelo que não existe no cadastro fica de fora e volta em `desconhecidos`.
 */
export function baixasDaProducao(
  consumos: Array<{ insumoNome: string; quantidade: number }>,
  insumoIdPorChave: Map<string, number>,
) {
  const porInsumo = new Map<number, number>();
  const desconhecidos: string[] = [];
  for (const consumo of consumos) {
    if (!(consumo.quantidade > 0)) continue;
    const id = insumoIdPorChave.get(chaveInsumo(consumo.insumoNome));
    if (id == null) {
      if (!desconhecidos.includes(consumo.insumoNome)) desconhecidos.push(consumo.insumoNome);
      continue;
    }
    porInsumo.set(id, (porInsumo.get(id) ?? 0) + consumo.quantidade);
  }
  return {
    baixas: [...porInsumo].map(([insumoId, quantidade]) => ({ insumoId, quantidade: -arredondar(quantidade) })),
    desconhecidos,
  };
}

/** Entradas de uma compra (uma por insumo, somando linhas repetidas). */
export function entradasDaCompra(itens: Array<{ insumoId: number; quantidade: number }>) {
  const porInsumo = new Map<number, number>();
  for (const item of itens) {
    if (!(item.quantidade > 0) || !item.insumoId) continue;
    porInsumo.set(item.insumoId, (porInsumo.get(item.insumoId) ?? 0) + item.quantidade);
  }
  return [...porInsumo].map(([insumoId, quantidade]) => ({ insumoId, quantidade: arredondar(quantidade) }));
}

/** Ajustes para o saldo ficar igual ao contado (só onde mudou, aceita decimais). */
export function ajustesContagemInsumos(
  contagem: Array<{ insumoId: number; contado: number }>,
  saldos: Map<number, number>,
) {
  return contagem
    .map(({ insumoId, contado }) => ({
      insumoId,
      quantidade: arredondar(contado - (saldos.get(insumoId) ?? 0)),
    }))
    .filter((ajuste) => ajuste.quantidade !== 0);
}

/**
 * Quantas unidades de um modelo dá para produzir com o estoque de insumos:
 * o menor (saldo ÷ consumo por unidade) entre os insumos do modelo.
 * `limitante` é o insumo que acaba primeiro.
 */
export function capacidadeProducao(
  consumoPorUnidade: Array<{ insumoNome: string; quantidade: number }>,
  saldoPorChave: Map<string, number>,
) {
  let unidades: number | null = null;
  let limitante: string | null = null;
  const semCadastro: string[] = [];
  for (const consumo of consumoPorUnidade) {
    if (!(consumo.quantidade > 0)) continue;
    const saldo = saldoPorChave.get(chaveInsumo(consumo.insumoNome));
    if (saldo == null) {
      semCadastro.push(consumo.insumoNome);
      continue;
    }
    const possivel = Math.max(Math.floor(arredondar(saldo / consumo.quantidade)), 0);
    if (unidades == null || possivel < unidades) {
      unidades = possivel;
      limitante = consumo.insumoNome;
    }
  }
  return { unidades: unidades ?? 0, limitante, semCadastro };
}

// ---------------------------------------------------------------------------
// Forma de controle do insumo
// ---------------------------------------------------------------------------

export type ControleInsumo = "exato" | "embalagem" | "sem_controle";
export type CategoriaInsumo = "insumo" | "embalagem";

export const CONTROLES: Record<ControleInsumo, { rotulo: string; ajuda: string }> = {
  exato: {
    rotulo: "Exato",
    ajuda: "Saldo na unidade do insumo; a produção concluída dá baixa pela receita (cera, base, essência, recipiente).",
  },
  embalagem: {
    rotulo: "Por embalagem",
    ajuda: "Saldo em embalagens fechadas; a produção não dá baixa — registre \"Abri 1\" ao abrir (corantes, pós, pedras, pavio, fitas).",
  },
  sem_controle: {
    rotulo: "Sem controle",
    ajuda: "Não controla estoque; entra só no custo.",
  },
};

export const CATEGORIAS_INSUMO: Record<CategoriaInsumo, string> = {
  insumo: "Insumo de produção",
  embalagem: "Embalagem (caixas, sacolas, tags, etiquetas, fitas)",
};

export const ehControlado = (controle: string | null | undefined) => controle === "exato" || controle === "embalagem";

/**
 * Quanto uma quantidade comprada (na unidade do insumo) vale no estoque:
 * exato = a própria quantidade; por embalagem = quantidade ÷ conteúdo da
 * embalagem (ex.: 14 g de corante em potes de 7 g = 2); sem controle = nada.
 */
export function quantidadeNoEstoque(
  quantidade: number,
  controle: string | null | undefined,
  conteudoEmbalagem: number | null | undefined,
): number | null {
  if (controle === "exato") return Math.round(quantidade * 1000) / 1000;
  if (controle === "embalagem") {
    if (!conteudoEmbalagem || conteudoEmbalagem <= 0) return Math.round(quantidade * 1000) / 1000;
    return Math.round((quantidade / conteudoEmbalagem) * 1000) / 1000;
  }
  return null;
}

/** Unidades aceitas na digitação e o fator para a unidade base do insumo. */
const CONVERSOES: Record<string, Record<string, number>> = {
  g: { g: 1, gr: 1, kg: 1000, mg: 0.001 },
  ml: { ml: 1, l: 1000, lt: 1000 },
  mt: { mt: 1, m: 1, cm: 0.01, mm: 0.001 },
  m: { m: 1, mt: 1, cm: 0.01, mm: 0.001 },
  und: { und: 1, un: 1, u: 1, unid: 1 },
};

/**
 * Lê o que foi digitado e converte para a unidade do insumo:
 * "10 kg" → 10000 (g) · "1,5 L" → 1500 (ml) · "30 cm" → 0,3 (mt) · "500" → 500.
 * Devolve null se o texto não for um número ou a unidade não combinar.
 */
export function converterQuantidade(texto: string, unidadeInsumo: string | null | undefined): number | null {
  const limpo = String(texto ?? "").trim().toLowerCase().replace(/\s+/g, "");
  const m = limpo.match(/^(-?[\d.,]+)([a-z]*)$/);
  if (!m) return null;
  let numero = m[1];
  // "1.500,5" (pt-BR) ou "1500.5"
  if (numero.includes(",")) numero = numero.replace(/\./g, "").replace(",", ".");
  const valor = Number(numero);
  if (!Number.isFinite(valor)) return null;
  const sufixo = m[2];
  if (!sufixo) return valor;
  const tabela = CONVERSOES[String(unidadeInsumo ?? "").toLowerCase()];
  const fator = tabela?.[sufixo];
  return fator == null ? null : Math.round(valor * fator * 1000) / 1000;
}

/** Sugestão inicial de controle/categoria pelo nome (o usuário ajusta no cadastro). */
export function sugerirControle(nome: string): { controle: ControleInsumo; categoria: CategoriaInsumo } {
  const n = normalizeText(nome);
  if (/^sem\b/.test(n)) return { controle: "sem_controle", categoria: "insumo" };
  if (/\b(caixa|caixinha|sacola|saquinho|saco|tag|etiqueta|fita|laco|papel seda|adesivo)/.test(n)) {
    return { controle: "exato", categoria: "embalagem" };
  }
  if (/\b(corante|po |pó|pedra|strass|glitter|mica|pigmento|pavio|dioxido)/.test(n) || /\bpo\b/.test(n)) {
    return { controle: "embalagem", categoria: "insumo" };
  }
  if (/\b(cera|parafina|base|essencia|recipiente|vidro|latinha|lata|pote|extrato|lauril|oleo|argila|manteiga|gesso)/.test(n)) {
    return { controle: "exato", categoria: "insumo" };
  }
  return { controle: "sem_controle", categoria: "insumo" };
}
