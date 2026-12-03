// lib/estoque.ts
// Regras do estoque de produtos prontos (sem dependências de servidor).
// O saldo de cada modelo é a soma dos movimentos: produção (+), venda (−) e
// ajuste de contagem (±). Saldo negativo = vendido por encomenda, "a produzir".
import { isCanceledStatus, normalizeText } from "./vendas";

export const TIPOS_MOVIMENTO = {
  producao: "Produção",
  venda: "Venda",
  ajuste: "Contagem",
} as const;

export type TipoMovimento = keyof typeof TIPOS_MOVIMENTO;

/** Disponível para vender (feira) e o que falta produzir (encomendas). */
export function situacaoDoSaldo(saldo: number) {
  return { disponivel: Math.max(saldo, 0), aProduzir: Math.max(-saldo, 0) };
}

/** Chave para achar o modelo pelo nome gravado na venda. */
export const chaveModelo = (nome: string) => normalizeText(nome ?? "");

type ItemVenda = { modeloVela: string; quantidade: number };

/**
 * Saídas do estoque causadas por uma venda (uma por modelo, quantidade
 * negativa). Venda cancelada não tira nada. Itens de modelos que não existem
 * mais ficam de fora e voltam em `desconhecidos`.
 */
export function saidasDaVenda(
  venda: { status: string; modeloVela?: string; quantidade?: number; itens?: ItemVenda[] },
  modeloIdPorChave: Map<string, number>,
) {
  if (isCanceledStatus(venda.status)) return { saidas: [], desconhecidos: [] as string[] };
  const itens =
    venda.itens && venda.itens.length > 0
      ? venda.itens
      : venda.modeloVela
        ? [{ modeloVela: venda.modeloVela, quantidade: venda.quantidade ?? 0 }]
        : [];
  const porModelo = new Map<number, number>();
  const desconhecidos: string[] = [];
  for (const item of itens) {
    const quantidade = Math.round(Number(item.quantidade) || 0);
    if (quantidade <= 0) continue;
    const modeloId = modeloIdPorChave.get(chaveModelo(item.modeloVela));
    if (modeloId == null) {
      if (!desconhecidos.includes(item.modeloVela)) desconhecidos.push(item.modeloVela);
      continue;
    }
    porModelo.set(modeloId, (porModelo.get(modeloId) ?? 0) + quantidade);
  }
  return {
    saidas: [...porModelo].map(([modeloId, quantidade]) => ({ modeloId, quantidade: -quantidade })),
    desconhecidos,
  };
}

/**
 * Só vendas lançadas depois do início do controle mexem no estoque: as
 * antigas já saíram antes da contagem inicial.
 */
export function vendaControlada(vendaCriadaEm: Date | string, inicio: Date | string | null) {
  if (!inicio) return false;
  return new Date(vendaCriadaEm).getTime() >= new Date(inicio).getTime();
}

/** Ajustes para o saldo ficar igual ao que foi contado (só onde mudou). */
export function ajustesDaContagem(
  contagem: Array<{ modeloId: number; contado: number }>,
  saldos: Map<number, number>,
) {
  return contagem
    .map(({ modeloId, contado }) => ({
      modeloId,
      quantidade: Math.round(contado) - (saldos.get(modeloId) ?? 0),
    }))
    .filter((ajuste) => ajuste.quantidade !== 0);
}

/** Consumo de insumos de uma produção: quantidade de 1 unidade × quantidade produzida. */
export function consumoDaProducao(
  porUnidade: Array<{ insumoNome: string; quantidade: number; unidade: string }>,
  quantidadeProduzida: number,
) {
  return porUnidade.map((item) => ({
    ...item,
    quantidade: Math.round(item.quantidade * quantidadeProduzida * 1000) / 1000,
  }));
}

/** 3600 g → "3,6 kg"; 1500 ml → "1,5 L"; 20 und → "20 und". */
export function formatarQuantidade(quantidade: number, unidade: string) {
  const num = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  if (unidade === "g" && quantidade >= 1000) return `${num(quantidade / 1000)} kg`;
  if (unidade === "ml" && quantidade >= 1000) return `${num(quantidade / 1000)} L`;
  return `${num(quantidade)} ${unidade}`;
}

/**
 * Encomendas sem estoque que ainda não estão na fila de produção:
 * a produzir (saldo negativo) − o que já está na fila daquele modelo.
 */
export function encomendasForaDaFila(
  modelos: Array<{ id: number; nome: string; saldo: number }>,
  fila: Array<{ modeloId: number; quantidade: number }>,
) {
  const naFila = new Map<number, number>();
  for (const item of fila) naFila.set(item.modeloId, (naFila.get(item.modeloId) ?? 0) + item.quantidade);
  return modelos
    .map((m) => {
      const aProduzir = Math.max(-m.saldo, 0);
      const emFila = naFila.get(m.id) ?? 0;
      return { modeloId: m.id, nome: m.nome, aProduzir, naFila: emFila, falta: Math.max(aProduzir - emFila, 0) };
    })
    .filter((m) => m.falta > 0)
    .sort((a, b) => b.falta - a.falta || a.nome.localeCompare(b.nome, "pt-BR"));
}
