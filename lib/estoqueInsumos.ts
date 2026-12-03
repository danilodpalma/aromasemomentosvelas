// lib/estoqueInsumos.ts
// Regras do estoque de insumos (sem dependências de servidor). Saldo de cada
// insumo = soma dos movimentos: compra (+), produção concluída (−), contagem (±).
import { normalizeText } from "./vendas";

export const TIPOS_MOVIMENTO_INSUMO = {
  compra: "Compra",
  producao: "Produção",
  ajuste: "Contagem",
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
