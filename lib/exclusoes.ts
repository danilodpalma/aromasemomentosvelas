// lib/exclusoes.ts
// Regras do registro de exclusões (sem dependências de servidor).

export const MOTIVO_MINIMO = 3;

/** Nome de cada tipo de registro, para as telas. */
export const ENTIDADES: Record<string, string> = {
  venda: "Venda",
  producao: "Produção",
  kit: "Kit",
  cliente: "Cliente",
  modelo: "Modelo",
  insumo: "Insumo",
  compra: "Compra/Despesa",
  parametro: "Parâmetro",
  usuario: "Usuário",
  fornecedor: "Fornecedor",
};

/** Motivo limpo, ou null se não tiver o mínimo de letras. */
export function validarMotivo(motivo: unknown): string | null {
  const texto = String(motivo ?? "").replace(/\s+/g, " ").trim();
  const letras = texto.replace(/[^\p{L}\p{N}]/gu, "");
  return letras.length >= MOTIVO_MINIMO ? texto.slice(0, 500) : null;
}

/** Nome de cada categoria de parâmetro, para a descrição da exclusão. */
export const CATEGORIA_LABEL: Record<string, string> = {
  productType: "Tipo de produto",
  unit: "Unidade",
  paymentMethod: "Forma de pagamento",
  saleStatus: "Status de venda",
  purchaseStatus: "Status de compra",
  purchaseType: "Tipo de lançamento",
  netWithdrawalPercent: "Percentual líquido",
  marginGreenPercent: "Faixa verde da margem",
  marginYellowPercent: "Faixa amarela da margem",
};
