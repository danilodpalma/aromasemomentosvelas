// lib/metas.ts
// Meta de faturamento do mês (sem dependências de servidor).
// Metas: { "AAAA-MM": valor, padrao: valor } — a meta padrão vale para os
// meses sem meta própria. Datas como texto "AAAA-MM-DD" (sem fuso).

export type Metas = Record<string, number>;

export const META_PADRAO = "padrao";

export function metaDoMes(mes: string, metas: Metas): { valor: number | null; origem: "mes" | "padrao" | null } {
  if (metas[mes] != null && metas[mes] > 0) return { valor: metas[mes], origem: "mes" };
  if (metas[META_PADRAO] != null && metas[META_PADRAO] > 0) return { valor: metas[META_PADRAO], origem: "padrao" };
  return { valor: null, origem: null };
}

export function diasNoMes(mes: string) {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano, m, 0)).getUTCDate();
}

export type ProgressoMeta = {
  situacao: "passado" | "atual" | "futuro";
  /** Faturamento / meta × 100. */
  percentual: number;
  /** Quanto falta (0 se já bateu). */
  falta: number;
  atingida: boolean;
  diasNoMes: number;
  /** Dias que faltam contando hoje (0 em mês passado). */
  diasRestantes: number;
  /** Quanto vender por dia para bater a meta; null se já bateu ou o mês acabou. */
  porDiaNecessario: number | null;
  /** Onde o mês fecha no ritmo atual (mês atual); o próprio faturamento no passado; null no futuro. */
  projecao: number | null;
};

export function progressoMeta({
  mes,
  meta,
  faturamento,
  hoje,
}: {
  mes: string;
  meta: number;
  faturamento: number;
  /** "AAAA-MM-DD" */
  hoje: string;
}): ProgressoMeta {
  const total = diasNoMes(mes);
  const mesHoje = hoje.slice(0, 7);
  const situacao = mes < mesHoje ? "passado" : mes > mesHoje ? "futuro" : "atual";
  const falta = Math.max(meta - faturamento, 0);
  const atingida = faturamento >= meta;

  let diasRestantes = 0;
  let projecao: number | null = faturamento;
  if (situacao === "atual") {
    const dia = Number(hoje.slice(8, 10));
    diasRestantes = total - dia + 1;
    projecao = (faturamento / dia) * total;
  } else if (situacao === "futuro") {
    diasRestantes = total;
    projecao = null;
  }

  return {
    situacao,
    percentual: meta > 0 ? (faturamento / meta) * 100 : 0,
    falta,
    atingida,
    diasNoMes: total,
    diasRestantes,
    porDiaNecessario: !atingida && diasRestantes > 0 ? falta / diasRestantes : null,
    projecao,
  };
}
