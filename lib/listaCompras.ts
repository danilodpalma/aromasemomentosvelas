// lib/listaCompras.ts
// Lista de compras: insumos controlados abaixo do estoque mínimo, agrupados por
// fornecedor, com a quantidade sugerida (sem dependências de servidor).

export type InsumoParaCompra = {
  id: number;
  name: string;
  unit: string | null;
  active: boolean;
  stock: number;
  estoqueMinimo: number | null;
  unitCost: number;
  controle: string;
  conteudoEmbalagem: number | null;
  /** Na unidade do insumo (ex.: 10000 g). */
  quantidadeCompra: number | null;
  fornecedor: { id: number; nome: string; contato?: string | null } | null;
};

export type ItemCompra = {
  insumoId: number;
  nome: string;
  unidade: string;
  /** Saldo e mínimo na unidade de controle (embalagens para "por embalagem"). */
  saldo: number;
  minimo: number;
  /** Quanto comprar, na unidade do insumo (g, ml, mt, und). */
  sugerido: number;
  /** Mesma quantidade em embalagens (só "por embalagem" com conteúdo). */
  embalagens: number | null;
  custoEstimado: number;
};

export type GrupoCompra = {
  fornecedorId: number | null;
  fornecedor: string;
  contato: string | null;
  itens: ItemCompra[];
  total: number;
};

const arredondar = (v: number) => Math.round(v * 1000) / 1000;

/** Abaixo do mínimo = controlado, ativo, com mínimo definido e saldo menor que ele. */
export function precisaComprar(insumo: InsumoParaCompra) {
  const controlado = insumo.controle === "exato" || insumo.controle === "embalagem";
  return (
    insumo.active &&
    controlado &&
    insumo.estoqueMinimo != null &&
    insumo.estoqueMinimo > 0 &&
    insumo.stock < insumo.estoqueMinimo
  );
}

/**
 * Quantidade sugerida (na unidade do insumo): a quantidade padrão de compra;
 * sem ela, o que falta para chegar ao mínimo. "Por embalagem" arredonda para
 * embalagens inteiras.
 */
export function quantidadeSugerida(insumo: InsumoParaCompra) {
  const porEmbalagem = insumo.controle === "embalagem";
  const conteudo = porEmbalagem && insumo.conteudoEmbalagem && insumo.conteudoEmbalagem > 0 ? insumo.conteudoEmbalagem : null;
  const falta = Math.max((insumo.estoqueMinimo ?? 0) - insumo.stock, 0); // na unidade de controle
  let sugerido: number;
  if (insumo.quantidadeCompra && insumo.quantidadeCompra > 0) {
    sugerido = insumo.quantidadeCompra;
  } else if (porEmbalagem) {
    sugerido = conteudo ? Math.ceil(falta) * conteudo : Math.ceil(falta);
  } else {
    sugerido = falta;
  }
  if (conteudo) {
    const embalagens = Math.max(Math.ceil(arredondar(sugerido / conteudo)), 1);
    return { sugerido: arredondar(embalagens * conteudo), embalagens };
  }
  return { sugerido: arredondar(sugerido), embalagens: porEmbalagem ? Math.max(Math.ceil(sugerido), 1) : null };
}

export function montarListaCompras(insumos: InsumoParaCompra[]): GrupoCompra[] {
  const grupos = new Map<string, GrupoCompra>();
  for (const insumo of insumos.filter(precisaComprar)) {
    const { sugerido, embalagens } = quantidadeSugerida(insumo);
    const chave = insumo.fornecedor ? String(insumo.fornecedor.id) : "sem";
    const grupo =
      grupos.get(chave) ??
      ({
        fornecedorId: insumo.fornecedor?.id ?? null,
        fornecedor: insumo.fornecedor?.nome ?? "Sem fornecedor definido",
        contato: insumo.fornecedor?.contato ?? null,
        itens: [],
        total: 0,
      } as GrupoCompra);
    const custoEstimado = arredondar(sugerido * (insumo.unitCost || 0));
    grupo.itens.push({
      insumoId: insumo.id,
      nome: insumo.name,
      unidade: insumo.unit ?? "",
      saldo: insumo.stock,
      minimo: insumo.estoqueMinimo ?? 0,
      sugerido,
      embalagens,
      custoEstimado,
    });
    grupo.total = arredondar(grupo.total + custoEstimado);
    grupos.set(chave, grupo);
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, itens: g.itens.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) }))
    .sort((a, b) => (a.fornecedorId == null ? 1 : b.fornecedorId == null ? -1 : a.fornecedor.localeCompare(b.fornecedor, "pt-BR")));
}

/** "10 kg", "1,5 L", "50 m", "20 und" para o texto da lista. */
export function quantidadeLegivel(quantidade: number, unidade: string) {
  const num = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  if (unidade === "g" && quantidade >= 1000) return `${num(quantidade / 1000)} kg`;
  if (unidade === "ml" && quantidade >= 1000) return `${num(quantidade / 1000)} L`;
  if (unidade === "mt" || unidade === "m") return `${num(quantidade)} m`;
  return `${num(quantidade)} ${unidade}`.trim();
}

/** Texto do pedido para copiar ou mandar pelo WhatsApp ao fornecedor. */
export function textoPedido(grupo: Pick<GrupoCompra, "fornecedor" | "itens">) {
  const linhas = grupo.itens.map(
    (i) =>
      `• ${i.nome}: ${quantidadeLegivel(i.sugerido, i.unidade)}${
        i.embalagens != null ? ` (${i.embalagens} emb.)` : ""
      }`,
  );
  return ["Olá! Gostaria de fazer um pedido:", "", ...linhas, "", "Obrigada! Aromas e Momentos"].join("\n");
}

/** Dias inteiros entre uma data e hoje (para o lembrete de contagem). */
export function diasDesde(data: string | Date | null | undefined, hoje: Date = new Date()) {
  if (!data) return null;
  const inicio = new Date(data);
  if (Number.isNaN(inicio.getTime())) return null;
  return Math.max(Math.floor((hoje.getTime() - inicio.getTime()) / 86400000), 0);
}

/** A cada quantos dias a contagem é lembrada (combinado: 20 a 30 dias). */
export const DIAS_LEMBRETE_CONTAGEM = 20;
