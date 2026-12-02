// lib/precificacao.ts
// Avaliação do preço praticado: margem real e faixa (mesmas faixas do
// Dashboard, configuradas em Parâmetros) e quanto está abaixo do sugerido.

export type FaixasMargem = { verde: number; amarela: number };
export type Faixa = "verde" | "amarela" | "vermelha";

export const FAIXAS_PADRAO: FaixasMargem = { verde: 50, amarela: 30 };

export function faixaDaMargem(margemPercent: number, faixas: FaixasMargem): Faixa {
  if (margemPercent >= faixas.verde) return "verde";
  if (margemPercent >= faixas.amarela) return "amarela";
  return "vermelha";
}

export type AvaliacaoPreco = {
  /** (preço − custo) / preço × 100; null sem preço praticado. */
  margemReal: number | null;
  faixa: Faixa | null;
  /** Quanto o preço praticado está abaixo do sugerido (R$); null se não está. */
  abaixoDoSugerido: number | null;
  /** Abaixo do sugerido ou na faixa vermelha. */
  precisaAtencao: boolean;
};

export function avaliarPreco({
  custo,
  sugerido,
  praticado,
  faixas,
}: {
  custo: number;
  sugerido: number;
  praticado: number;
  faixas: FaixasMargem;
}): AvaliacaoPreco {
  if (!(praticado > 0)) {
    return { margemReal: null, faixa: null, abaixoDoSugerido: null, precisaAtencao: false };
  }
  const margemReal = ((praticado - custo) / praticado) * 100;
  const faixa = faixaDaMargem(margemReal, faixas);
  // Diferença de menos de 1 centavo não conta (arredondamento).
  const diferenca = Math.round((sugerido - praticado) * 100) / 100;
  const abaixoDoSugerido = diferenca >= 0.01 ? diferenca : null;
  return {
    margemReal,
    faixa,
    abaixoDoSugerido,
    precisaAtencao: abaixoDoSugerido != null || faixa === "vermelha",
  };
}

/** Lê as faixas dos parâmetros; se vierem invertidas, a maior vira o verde. */
export function normalizarFaixas(verde: number | null, amarela: number | null): FaixasMargem {
  const v = verde ?? FAIXAS_PADRAO.verde;
  const a = amarela ?? FAIXAS_PADRAO.amarela;
  return { verde: Math.max(v, a), amarela: Math.min(v, a) };
}
