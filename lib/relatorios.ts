// lib/relatorios.ts
// Cálculos da tela Vendas → Relatórios. Segue as mesmas regras do Dashboard
// (lib/vendas.ts): canceladas ficam fora, o tipo da forma de pagamento separa
// recebido / a receber / doação, e o desconto da venda é dividido entre os
// itens na proporção do subtotal de cada um.
//
// Datas são tratadas como texto "AAAA-MM-DD" para não sofrer com fuso horário.

import {
  getPaymentGroup,
  getSaleRevenue,
  isCanceledStatus,
  normalizeText,
  PaymentGroup,
} from "./vendas";

// ---------------------------------------------------------------------------
// Tipos de entrada
// ---------------------------------------------------------------------------

export type VendaRelatorio = {
  id: number;
  dataVenda: string;
  cliente: string;
  modeloVela: string;
  quantidade: number;
  total: number;
  desconto?: number | null;
  frete?: number | null;
  formaPagamento: string;
  status: string;
  itens?: Array<{
    modeloVela: string;
    quantidade: number;
    precoUnitario?: number;
    custoUnitario?: number | null;
    /** Kit de onde o item veio (o kit é gravado separado nos modelos). */
    kitNome?: string | null;
  }>;
};

export type PaymentMethodParam = { name: string; paymentGroup?: string | null };

export type ModeloRelatorio = { id: number; nome: string; ativo: boolean };

// ---------------------------------------------------------------------------
// Datas e período
// ---------------------------------------------------------------------------

export const MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export const MONTHS_SHORT = MONTHS.map((month) => month.slice(0, 3));

const pad = (value: number) => String(value).padStart(2, "0");

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseDay(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  return { year, month, date };
}

function toDay(year: number, month: number, date: number) {
  return `${year}-${pad(month)}-${pad(date)}`;
}

/** Hoje no fuso do navegador, como "AAAA-MM-DD". */
export function todayDay() {
  const now = new Date();
  return toDay(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Soma (ou subtrai) dias de uma data "AAAA-MM-DD". */
export function addDays(day: string, days: number) {
  const { year, month, date } = parseDay(day);
  const result = new Date(Date.UTC(year, month - 1, date + days));
  return toDay(
    result.getUTCFullYear(),
    result.getUTCMonth() + 1,
    result.getUTCDate(),
  );
}

/**
 * Soma (ou subtrai) meses. Se a data é o último dia do mês, o resultado também
 * é o último dia do mês de destino (30/11 − 1 mês = 31/10).
 */
export function addMonths(day: string, months: number) {
  const { year, month, date } = parseDay(day);
  const isLastDay = date === daysInMonth(year, month);
  const index = year * 12 + (month - 1) + months;
  const newYear = Math.floor(index / 12);
  const newMonth = (index % 12) + 1;
  const lastDay = daysInMonth(newYear, newMonth);
  return toDay(newYear, newMonth, isLastDay ? lastDay : Math.min(date, lastDay));
}

/** Diferença em dias entre duas datas "AAAA-MM-DD" (b − a). */
export function diffDays(a: string, b: string) {
  const pa = parseDay(a);
  const pb = parseDay(b);
  return Math.round(
    (Date.UTC(pb.year, pb.month - 1, pb.date) -
      Date.UTC(pa.year, pa.month - 1, pa.date)) /
      86_400_000,
  );
}

export function formatDay(day: string) {
  const { year, month, date } = parseDay(day);
  return `${pad(date)}/${pad(month)}/${year}`;
}

/** "2026-03" → "Mar/2026" */
export function formatMonthKey(key: string) {
  const [year, month] = key.split("-").map(Number);
  return `${MONTHS_SHORT[month - 1]}/${year}`;
}

export type PeriodMode = "mes" | "ultimos3" | "ano" | "tudo" | "personalizado";

export type Periodo = {
  /** Primeiro dia (inclusive) ou null = desde o início. */
  from: string | null;
  /** Último dia (inclusive) ou null = até hoje. */
  to: string | null;
  label: string;
};

export function resolvePeriod(
  mode: PeriodMode,
  options: { month: number; year: number; from: string; to: string },
  today = todayDay(),
): Periodo {
  const { month, year } = options;
  switch (mode) {
    case "mes":
      return {
        from: toDay(year, month, 1),
        to: toDay(year, month, daysInMonth(year, month)),
        label: `${MONTHS[month - 1]}/${year}`,
      };
    case "ultimos3": {
      const { year: y, month: m } = parseDay(today);
      const from = addMonths(toDay(y, m, 1), -2);
      return { from, to: today, label: `${formatDay(from)} a ${formatDay(today)}` };
    }
    case "ano":
      return { from: toDay(year, 1, 1), to: toDay(year, 12, 31), label: String(year) };
    case "personalizado": {
      const from = options.from || null;
      const to = options.to || null;
      return {
        from,
        to,
        label: `${from ? formatDay(from) : "início"} a ${to ? formatDay(to) : "hoje"}`,
      };
    }
    default:
      return { from: null, to: null, label: "Todo o período" };
  }
}

export function isInPeriod(day: string, periodo: Pick<Periodo, "from" | "to">) {
  return (
    (!periodo.from || day >= periodo.from) && (!periodo.to || day <= periodo.to)
  );
}

export type CompareMode = "anterior" | "anoAnterior";

/**
 * Período de comparação. Devolve null quando o período não tem início e fim
 * definidos (ex: "Todo o período").
 */
export function comparisonPeriod(
  mode: PeriodMode,
  periodo: Periodo,
  compare: CompareMode,
): Periodo | null {
  if (!periodo.from || !periodo.to) return null;
  const { from, to } = periodo;
  let range: { from: string; to: string };

  if (compare === "anoAnterior") {
    range = { from: addMonths(from, -12), to: addMonths(to, -12) };
  } else if (mode === "mes") {
    range = { from: addMonths(from, -1), to: addMonths(to, -1) };
  } else if (mode === "ano") {
    range = { from: addMonths(from, -12), to: addMonths(to, -12) };
  } else if (mode === "ultimos3") {
    range = { from: addMonths(from, -3), to: addMonths(to, -3) };
  } else {
    // Personalizado: mesmo número de dias, imediatamente antes.
    const length = diffDays(from, to) + 1;
    range = { from: addDays(from, -length), to: addDays(from, -1) };
  }

  return {
    ...range,
    label: `${formatDay(range.from)} a ${formatDay(range.to)}`,
  };
}

/** Lista de meses "AAAA-MM" entre duas datas (inclusive). */
export function monthsBetween(from: string, to: string) {
  const start = parseDay(from);
  const end = parseDay(to);
  const months: string[] = [];
  let index = start.year * 12 + (start.month - 1);
  const last = end.year * 12 + (end.month - 1);
  while (index <= last) {
    months.push(`${Math.floor(index / 12)}-${pad((index % 12) + 1)}`);
    index += 1;
  }
  return months;
}

// ---------------------------------------------------------------------------
// Normalização das vendas em linhas
// ---------------------------------------------------------------------------

export type Situacao = "vendas" | "recebido" | "a_receber" | "com_doacoes";

export const SITUACOES: { value: Situacao; label: string }[] = [
  { value: "vendas", label: "Vendas (recebido + a receber)" },
  { value: "recebido", label: "Só recebido" },
  { value: "a_receber", label: "Só a receber" },
  { value: "com_doacoes", label: "Vendas + doações" },
];

export function matchesSituacao(group: PaymentGroup, situacao: Situacao) {
  switch (situacao) {
    case "recebido":
      return group === "recebido";
    case "a_receber":
      return group === "a_receber";
    case "com_doacoes":
      return true;
    default:
      return group === "recebido" || group === "a_receber";
  }
}

/** Uma linha por produto vendido. */
export type ItemLinha = {
  vendaId: number;
  dia: string;
  mes: string;
  cliente: string;
  clienteKey: string;
  produto: string;
  produtoKey: string;
  unidades: number;
  /** Valor com o desconto rateado. Zero nas doações (saída sem receita). */
  faturamento: number;
  /** Custo de fabricação congelado na venda; null = desconhecido. */
  custo: number | null;
  formaPagamento: string;
  grupo: PaymentGroup;
  /** Nome do kit quando o item veio de um kit; null nos avulsos. */
  kit: string | null;
};

/** Uma linha por venda. */
export type VendaLinha = {
  id: number;
  dia: string;
  cliente: string;
  clienteKey: string;
  unidades: number;
  /** Itens − desconto, sem frete. Zero nas doações. */
  faturamento: number;
  /** Valor da venda mesmo quando é doação (para a lista de a receber). */
  valorVenda: number;
  formaPagamento: string;
  status: string;
  grupo: PaymentGroup;
};

export type BaseRelatorio = {
  itens: ItemLinha[];
  vendas: VendaLinha[];
  /** Vendas fora dos relatórios porque a forma de pagamento não tem tipo. */
  semTipo: { pedidos: number; formas: string[] };
};

/**
 * Converte as vendas em linhas prontas para os relatórios (todas as datas).
 * Canceladas e vendas sem tipo de pagamento ficam de fora.
 */
export function buildBase(
  vendas: VendaRelatorio[],
  paymentMethods: PaymentMethodParam[],
): BaseRelatorio {
  const base: BaseRelatorio = {
    itens: [],
    vendas: [],
    semTipo: { pedidos: 0, formas: [] },
  };

  for (const venda of vendas) {
    if (isCanceledStatus(venda.status)) continue;
    const grupo = getPaymentGroup(venda.formaPagamento, paymentMethods);
    if (grupo === null) {
      base.semTipo.pedidos += 1;
      if (!base.semTipo.formas.includes(venda.formaPagamento)) {
        base.semTipo.formas.push(venda.formaPagamento);
      }
      continue;
    }

    const dia = (venda.dataVenda ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) continue;
    const mes = dia.slice(0, 7);
    const cliente = (venda.cliente || "").trim() || "Sem nome";
    const clienteKey = normalizeText(cliente);
    const isDoacao = grupo === "doacao";
    const valorVenda = getSaleRevenue(venda);
    const desconto = Number(venda.desconto ?? 0);

    // Vendas antigas sem itens: usa o produto e a quantidade da própria venda.
    const itens = venda.itens?.length
      ? venda.itens
      : [
          {
            modeloVela: venda.modeloVela,
            quantidade: venda.quantidade,
            precoUnitario: venda.quantidade > 0 ? (valorVenda + desconto) / venda.quantidade : 0,
            custoUnitario: null,
            kitNome: null,
          },
        ];
    const subtotalVenda = itens.reduce(
      (sum, item) => sum + item.quantidade * Number(item.precoUnitario ?? 0),
      0,
    );

    let unidadesVenda = 0;
    for (const item of itens) {
      const produto = (item.modeloVela || "").trim() || "Sem nome";
      const subtotal = item.quantidade * Number(item.precoUnitario ?? 0);
      const descontoRateado =
        subtotalVenda > 0 ? desconto * (subtotal / subtotalVenda) : 0;
      unidadesVenda += item.quantidade;
      base.itens.push({
        vendaId: venda.id,
        dia,
        mes,
        cliente,
        clienteKey,
        produto,
        produtoKey: normalizeText(produto),
        unidades: item.quantidade,
        faturamento: isDoacao ? 0 : Math.max(subtotal - descontoRateado, 0),
        custo:
          item.custoUnitario == null ? null : item.custoUnitario * item.quantidade,
        formaPagamento: venda.formaPagamento,
        grupo,
        kit: item.kitNome?.trim() || null,
      });
    }

    base.vendas.push({
      id: venda.id,
      dia,
      cliente,
      clienteKey,
      unidades: unidadesVenda,
      faturamento: isDoacao ? 0 : valorVenda,
      valorVenda,
      formaPagamento: venda.formaPagamento,
      status: venda.status,
      grupo,
    });
  }

  return base;
}

export function filterBase(
  base: BaseRelatorio,
  periodo: Pick<Periodo, "from" | "to">,
  situacao: Situacao,
): BaseRelatorio {
  return {
    itens: base.itens.filter(
      (item) => isInPeriod(item.dia, periodo) && matchesSituacao(item.grupo, situacao),
    ),
    vendas: base.vendas.filter(
      (venda) =>
        isInPeriod(venda.dia, periodo) && matchesSituacao(venda.grupo, situacao),
    ),
    semTipo: base.semTipo,
  };
}

// ---------------------------------------------------------------------------
// Produtos
// ---------------------------------------------------------------------------

export type ProdutoResumo = {
  produto: string;
  unidades: number;
  faturamento: number;
  pedidos: number;
  /** Custo e faturamento só dos itens com custo registrado (para a margem). */
  custo: number;
  margem: number;
  margemPercent: number;
  unidadesSemCusto: number;
};

export function rankingProdutos(itens: ItemLinha[]): ProdutoResumo[] {
  const map = new Map<
    string,
    ProdutoResumo & { vendas: Set<number>; faturamentoComCusto: number }
  >();

  for (const item of itens) {
    const entry =
      map.get(item.produtoKey) ??
      {
        produto: item.produto,
        unidades: 0,
        faturamento: 0,
        pedidos: 0,
        custo: 0,
        margem: 0,
        margemPercent: 0,
        unidadesSemCusto: 0,
        vendas: new Set<number>(),
        faturamentoComCusto: 0,
      };
    entry.unidades += item.unidades;
    entry.faturamento += item.faturamento;
    entry.vendas.add(item.vendaId);
    if (item.custo == null) {
      entry.unidadesSemCusto += item.unidades;
    } else if (item.grupo !== "doacao") {
      entry.custo += item.custo;
      entry.faturamentoComCusto += item.faturamento;
    }
    map.set(item.produtoKey, entry);
  }

  return [...map.values()].map(({ vendas, faturamentoComCusto, ...entry }) => {
    const margem = faturamentoComCusto - entry.custo;
    return {
      ...entry,
      pedidos: vendas.size,
      margem,
      margemPercent:
        faturamentoComCusto > 0 ? (margem / faturamentoComCusto) * 100 : 0,
    };
  });
}

// ---------------------------------------------------------------------------
// Kits vendidos
// ---------------------------------------------------------------------------

/** Composição atual de um kit: modelo → unidades em 1 kit. */
export type ComposicaoKit = { kit: string; itens: Array<{ produto: string; quantidade: number }> };

export type KitResumo = {
  kit: string;
  /** Quantidade de kits vendidos (não de itens). */
  kits: number;
  pedidos: number;
  faturamento: number;
  custo: number;
  margem: number;
  margemPercent: number;
  unidadesSemCusto: number;
  /** "1x Vela A + 1x Sabonete B" (composição atual ou a da última venda). */
  composicao: string;
};

/**
 * Na venda o kit vira itens de modelo. Para saber QUANTOS kits saíram em cada
 * venda, divide as unidades de cada modelo pelas unidades dele em 1 kit
 * (composição atual) e usa o menor resultado. Kit sem composição conhecida
 * (excluído/alterado): usa a menor quantidade entre os itens da venda.
 */
export function rankingKits(itens: ItemLinha[], composicoes: ComposicaoKit[] = []): KitResumo[] {
  const porKit = new Map<string, Map<string, number>>();
  const composicaoTexto = new Map<string, string>();
  for (const c of composicoes) {
    const key = normalizeText(c.kit);
    porKit.set(key, new Map(c.itens.map((i) => [normalizeText(i.produto), i.quantidade])));
    composicaoTexto.set(key, c.itens.map((i) => `${i.quantidade}x ${i.produto}`).join(" + "));
  }

  // Agrupa por kit e por venda.
  const grupos = new Map<string, { kit: string; vendas: Map<number, ItemLinha[]> }>();
  for (const item of itens) {
    if (!item.kit) continue;
    const key = normalizeText(item.kit);
    const grupo = grupos.get(key) ?? { kit: item.kit, vendas: new Map<number, ItemLinha[]>() };
    const linhas = grupo.vendas.get(item.vendaId) ?? [];
    linhas.push(item);
    grupo.vendas.set(item.vendaId, linhas);
    grupos.set(key, grupo);
  }

  return [...grupos.entries()].map(([key, grupo]) => {
    const composicao = porKit.get(key);
    let kits = 0;
    let faturamento = 0;
    let custo = 0;
    let faturamentoComCusto = 0;
    let unidadesSemCusto = 0;
    let ultimaComposicao = "";
    for (const linhas of grupo.vendas.values()) {
      // Junta o mesmo modelo repetido na venda.
      const unidades = new Map<string, number>();
      for (const l of linhas) unidades.set(l.produtoKey, (unidades.get(l.produtoKey) ?? 0) + l.unidades);
      const divisoes = composicao
        ? [...unidades].filter(([p]) => composicao.has(p)).map(([p, u]) => u / (composicao.get(p) || 1))
        : [];
      const kitsVenda = divisoes.length
        ? Math.max(1, Math.round(Math.min(...divisoes)))
        : Math.max(1, Math.min(...unidades.values()));
      kits += kitsVenda;
      ultimaComposicao = linhas
        .map((l) => `${Math.max(1, Math.round(l.unidades / kitsVenda))}x ${l.produto}`)
        .join(" + ");
      for (const l of linhas) {
        faturamento += l.faturamento;
        if (l.custo == null) unidadesSemCusto += l.unidades;
        else if (l.grupo !== "doacao") {
          custo += l.custo;
          faturamentoComCusto += l.faturamento;
        }
      }
    }
    const margem = faturamentoComCusto - custo;
    return {
      kit: grupo.kit,
      kits,
      pedidos: grupo.vendas.size,
      faturamento,
      custo,
      margem,
      margemPercent: faturamentoComCusto > 0 ? (margem / faturamentoComCusto) * 100 : 0,
      unidadesSemCusto,
      composicao: composicaoTexto.get(key) ?? ultimaComposicao,
    };
  });
}

// ---------------------------------------------------------------------------
// Mês a mês (produto × mês)
// ---------------------------------------------------------------------------

export type Metrica = "unidades" | "faturamento";

export type MatrizProduto = {
  produto: string;
  porMes: Record<string, { unidades: number; faturamento: number }>;
  unidades: number;
  faturamento: number;
};

export function matrizMensal(itens: ItemLinha[]): MatrizProduto[] {
  const map = new Map<string, MatrizProduto>();
  for (const item of itens) {
    const entry =
      map.get(item.produtoKey) ??
      { produto: item.produto, porMes: {}, unidades: 0, faturamento: 0 };
    const cell = entry.porMes[item.mes] ?? { unidades: 0, faturamento: 0 };
    cell.unidades += item.unidades;
    cell.faturamento += item.faturamento;
    entry.porMes[item.mes] = cell;
    entry.unidades += item.unidades;
    entry.faturamento += item.faturamento;
    map.set(item.produtoKey, entry);
  }
  return [...map.values()];
}

/** Produto(s) campeão(ões) de um mês. Empates devolvem todos os nomes. */
export function campeoesDoMes(
  matriz: MatrizProduto[],
  mes: string,
  metrica: Metrica,
) {
  let melhor = 0;
  let produtos: string[] = [];
  for (const linha of matriz) {
    const valor = linha.porMes[mes]?.[metrica] ?? 0;
    if (valor <= 0) continue;
    if (valor > melhor + 1e-9) {
      melhor = valor;
      produtos = [linha.produto];
    } else if (Math.abs(valor - melhor) <= 1e-9) {
      produtos.push(linha.produto);
    }
  }
  return { produtos, valor: melhor };
}

// ---------------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------------

export type ClienteResumo = {
  cliente: string;
  pedidos: number;
  unidades: number;
  faturamento: number;
  ticketMedio: number;
  primeiraCompra: string;
  ultimaCompra: string;
};

export function resumoClientes(vendas: VendaLinha[]): ClienteResumo[] {
  const map = new Map<string, ClienteResumo>();
  for (const venda of vendas) {
    const entry =
      map.get(venda.clienteKey) ??
      {
        cliente: venda.cliente,
        pedidos: 0,
        unidades: 0,
        faturamento: 0,
        ticketMedio: 0,
        primeiraCompra: venda.dia,
        ultimaCompra: venda.dia,
      };
    entry.pedidos += 1;
    entry.unidades += venda.unidades;
    entry.faturamento += venda.faturamento;
    if (venda.dia < entry.primeiraCompra) entry.primeiraCompra = venda.dia;
    if (venda.dia >= entry.ultimaCompra) {
      entry.ultimaCompra = venda.dia;
      entry.cliente = venda.cliente; // grafia mais recente
    }
    map.set(venda.clienteKey, entry);
  }
  return [...map.values()].map((entry) => ({
    ...entry,
    ticketMedio: entry.pedidos > 0 ? entry.faturamento / entry.pedidos : 0,
  }));
}

/**
 * Clientes cuja última compra (em todo o histórico) foi há mais de `dias` dias.
 * Considera só vendas efetivas (recebido + a receber).
 */
export function clientesSemComprar(
  todasVendas: VendaLinha[],
  dias: number,
  today = todayDay(),
) {
  const limite = addDays(today, -dias);
  return resumoClientes(
    todasVendas.filter(
      (venda) => venda.grupo === "recebido" || venda.grupo === "a_receber",
    ),
  )
    .filter((cliente) => cliente.ultimaCompra < limite)
    .map((cliente) => ({
      ...cliente,
      diasSemComprar: diffDays(cliente.ultimaCompra, today),
    }))
    .sort((a, b) => a.diasSemComprar - b.diasSemComprar);
}

// ---------------------------------------------------------------------------
// Pagamentos
// ---------------------------------------------------------------------------

export type FormaResumo = {
  forma: string;
  grupo: PaymentGroup;
  pedidos: number;
  faturamento: number;
  valorVenda: number;
};

export function resumoFormas(vendas: VendaLinha[]): FormaResumo[] {
  const map = new Map<string, FormaResumo>();
  for (const venda of vendas) {
    const key = normalizeText(venda.formaPagamento);
    const entry =
      map.get(key) ??
      {
        forma: venda.formaPagamento,
        grupo: venda.grupo,
        pedidos: 0,
        faturamento: 0,
        valorVenda: 0,
      };
    entry.pedidos += 1;
    entry.faturamento += venda.faturamento;
    entry.valorVenda += venda.valorVenda;
    map.set(key, entry);
  }
  return [...map.values()];
}

/** Vendas a receber de todo o histórico, da mais antiga para a mais nova. */
export function aReceberEmAberto(todasVendas: VendaLinha[], today = todayDay()) {
  return todasVendas
    .filter((venda) => venda.grupo === "a_receber")
    .map((venda) => ({ ...venda, diasEmAberto: Math.max(diffDays(venda.dia, today), 0) }))
    .sort((a, b) => b.diasEmAberto - a.diasEmAberto);
}

// ---------------------------------------------------------------------------
// Comparar períodos
// ---------------------------------------------------------------------------

export type Totais = {
  faturamento: number;
  pedidos: number;
  unidades: number;
  ticketMedio: number;
};

export function totais(base: Pick<BaseRelatorio, "vendas">): Totais {
  const faturamento = base.vendas.reduce((sum, venda) => sum + venda.faturamento, 0);
  const unidades = base.vendas.reduce((sum, venda) => sum + venda.unidades, 0);
  const pedidos = base.vendas.length;
  return {
    faturamento,
    pedidos,
    unidades,
    ticketMedio: pedidos > 0 ? faturamento / pedidos : 0,
  };
}

export type ComparacaoProduto = {
  produto: string;
  atual: { unidades: number; faturamento: number };
  anterior: { unidades: number; faturamento: number };
};

export function compararProdutos(
  atual: ItemLinha[],
  anterior: ItemLinha[],
): ComparacaoProduto[] {
  const map = new Map<string, ComparacaoProduto>();
  const add = (itens: ItemLinha[], lado: "atual" | "anterior") => {
    for (const item of itens) {
      const entry =
        map.get(item.produtoKey) ??
        {
          produto: item.produto,
          atual: { unidades: 0, faturamento: 0 },
          anterior: { unidades: 0, faturamento: 0 },
        };
      entry[lado].unidades += item.unidades;
      entry[lado].faturamento += item.faturamento;
      if (lado === "atual") entry.produto = item.produto;
      map.set(item.produtoKey, entry);
    }
  };
  add(anterior, "anterior");
  add(atual, "atual");
  return [...map.values()];
}

/** Variação percentual; null quando não há base de comparação. */
export function variacao(atual: number, anterior: number) {
  if (anterior === 0) return atual === 0 ? 0 : null;
  return ((atual - anterior) / anterior) * 100;
}

// ---------------------------------------------------------------------------
// Produtos parados
// ---------------------------------------------------------------------------

export function produtosParados(
  modelos: ModeloRelatorio[],
  itensPeriodo: ItemLinha[],
  todosItens: ItemLinha[],
) {
  const vendidosNoPeriodo = new Set(itensPeriodo.map((item) => item.produtoKey));
  const ultimaVenda = new Map<string, string>();
  for (const item of todosItens) {
    const atual = ultimaVenda.get(item.produtoKey);
    if (!atual || item.dia > atual) ultimaVenda.set(item.produtoKey, item.dia);
  }

  return modelos
    .filter((modelo) => modelo.ativo)
    .map((modelo) => ({ modelo, key: normalizeText(modelo.nome) }))
    .filter(({ key }) => !vendidosNoPeriodo.has(key))
    .map(({ modelo, key }) => ({
      id: modelo.id,
      nome: modelo.nome,
      ultimaVenda: ultimaVenda.get(key) ?? null,
    }))
    .sort((a, b) => (a.ultimaVenda ?? "").localeCompare(b.ultimaVenda ?? ""));
}

// ---------------------------------------------------------------------------
// Exportação CSV (abre no Excel em português)
// ---------------------------------------------------------------------------

export type CsvValue = string | number | null | undefined;

function csvCell(value: CsvValue) {
  if (value == null) return "";
  const text =
    typeof value === "number"
      ? value.toLocaleString("pt-BR", { maximumFractionDigits: 2, useGrouping: false })
      : String(value);
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCsv(filename: string, headers: string[], rows: CsvValue[][]) {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(";"));
  // BOM para o Excel reconhecer acentos; ";" é o separador padrão no Brasil.
  const blob = new Blob(["﻿" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
