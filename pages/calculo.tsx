import { Fragment, useEffect, useState } from "react";
import {
  formatCurrencyInput,
  parseCurrencyInput,
  sanitizeCurrencyInput,
} from "../lib/currency";
import { useAuth } from "../context";
import { authFetch } from "../lib/apiClient";
import { COLORS } from "../styles/theme";
import { calcularCustoModelo } from "../lib/custos";
import {
  avaliarPreco,
  FAIXAS_PADRAO,
  faixaDaMargem,
  normalizarFaixas,
  type Faixa,
  type FaixasMargem,
} from "../lib/precificacao";
import { custoDoKit, precoAvulso } from "../lib/kits";

type Insumo = {
  id: number;
  name: string;
  unitCost: number;
};

type Modelo = {
  id: number;
  nome: string;
  ativo: boolean;
  valorVendido?: number;
  tipoProduto?: string;
  baseNome?: string;
  base2Nome?: string;
  ceraGr: number;
  cera2Gr?: number;
  esenciaMl: number;
  essenciaNome?: string;
  pavio?: string;
  coranteNome?: string;
  coranteGr: number;
  recipiente?: string;
  pedra?: string;
  pedraGr?: number;
  extrato?: string;
  extratoGr: number;
  lauril?: string;
  laurilGr: number;
  oleo?: string;
  oleoGr: number;
  argila?: string;
  argilaGr: number;
  dioxido?: string;
  dioxidoGr: number;
  manteiga?: string;
  manteigaGr: number;
  embalagem: number;
  maoDeObra: number;
  margemLucro: number;
  embalagens?: { quantidade: number; insumo: { name: string; unitCost: number } }[];
};

function sortModelosByNome(modelos: Modelo[]) {
  return [...modelos].sort((a, b) =>
    a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }),
  );
}

const thStyle: React.CSSProperties = {
  padding: "10px 8px",
  textAlign: "center",
};

const tdStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderTop: "1px solid rgb(167, 117, 75)",
  textAlign: "center",
  verticalAlign: "middle",
};

const badgeStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 4,
  padding: "4px 8px",
  borderRadius: 999,
  fontWeight: 700,
  lineHeight: 1.2,
  whiteSpace: "nowrap",
};

const qtyBadgeStyle: React.CSSProperties = {
  ...badgeStyle,
  minWidth: 32,
  background: "rgba(167, 117, 75, 0.12)",
  color: "#5b3a22",
};

const priceBadgeStyle: React.CSSProperties = {
  ...badgeStyle,
  background: "rgba(59, 130, 246, 0.10)",
  color: "#1d4ed8",
};

const totalBadgeStyle: React.CSSProperties = {
  ...badgeStyle,
  padding: "4px 10px",
  background: "rgba(34, 197, 94, 0.12)",
  color: "#166534",
  fontWeight: 800,
};

// Faixa da margem: mesmas cores do Dashboard, sempre com texto junto.
const FAIXA_ESTILO: Record<Faixa, { rotulo: string; background: string; color: string }> = {
  verde: { rotulo: "🟢", background: "rgba(34, 197, 94, 0.12)", color: "#166534" },
  amarela: { rotulo: "🟡", background: "rgba(234, 179, 8, 0.15)", color: "#854d0e" },
  vermelha: { rotulo: "🔴", background: "rgba(220, 38, 38, 0.12)", color: "#b91c1c" },
};

function MargemBadge({ margem, faixa }: { margem: number | null; faixa: Faixa | null }) {
  if (margem == null || faixa == null) return <span style={{ color: COLORS.grayText }}>—</span>;
  const estilo = FAIXA_ESTILO[faixa];
  return (
    <span
      style={{ ...badgeStyle, background: estilo.background, color: estilo.color }}
      title={`Margem real na faixa ${faixa}`}
    >
      {estilo.rotulo} {margem.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%
    </span>
  );
}

type KitPrecificacao = {
  id: number;
  nome: string;
  ativo: boolean;
  valorVendido: number;
  custoExtra: number;
  obsCustoExtra: string | null;
  itens: { modeloId: number; quantidade: number; modelo: { nome: string; valorVendido: number } }[];
};

const actionButtonStyle: React.CSSProperties = {
  padding: "5px 8px",
  color: "white",
  border: "none",
  borderRadius: 6,
  cursor: "pointer",
};

export default function Calculo() {
  const { canEdit } = useAuth();
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [calculos, setCalculos] = useState<Record<number, string>>({});
  const [tempValues, setTempValues] = useState<Record<number, string>>({});
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
  const [message, setMessage] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const [faixas, setFaixas] = useState<FaixasMargem>(FAIXAS_PADRAO);
  const [somenteAtencao, setSomenteAtencao] = useState(false);
  const [kits, setKits] = useState<KitPrecificacao[]>([]);
  const [custosModelos, setCustosModelos] = useState<Record<number, number>>({});

  // Faixas da margem (Parâmetros) e kits; falha aqui não bloqueia a tela.
  useEffect(() => {
    const lerPercentual = async (categoria: string) => {
      const res = await authFetch(`/api/productTypes?category=${categoria}`);
      const data = await res.json();
      const valor = Number(Array.isArray(data) ? data[0]?.name : NaN);
      return res.ok && Number.isFinite(valor) ? valor : null;
    };
    Promise.all([lerPercentual("marginGreenPercent"), lerPercentual("marginYellowPercent")])
      .then(([verde, amarela]) => setFaixas(normalizarFaixas(verde, amarela)))
      .catch((error) => console.error("Falha ao carregar faixas:", error));
    authFetch("/api/kits")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) return;
        setKits(Array.isArray(data?.kits) ? data.kits : []);
        setCustosModelos(data?.custosModelos ?? {});
      })
      .catch((error) => console.error("Falha ao carregar kits:", error));
  }, []);

  // Salvar valor vendido
  async function saveValorVendido(modeloId: number) {
    const typedValue = (tempValues[modeloId] ?? "").trim();
    // O valor digitado vem no formato brasileiro ("12,50"); o valor já salvo
    // fica em `calculos` com ponto ("12.50") e não pode passar pelo
    // parseCurrencyInput, que removeria o ponto e multiplicaria por 100.
    const valorNumber = typedValue
      ? parseCurrencyInput(typedValue)
      : Number(calculos[modeloId] || 0);
    const valorFormatted = valorNumber.toFixed(2);

    const response = await authFetch(`/api/modelos?id=${modeloId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ valorVendido: valorNumber }),
    });

    if (!response.ok) {
      setMessage("Erro ao salvar valor vendido.");
      return;
    }

    setCalculos((prev) => ({ ...prev, [modeloId]: valorFormatted }));
    setModelos((prev) =>
      prev.map((modelo) =>
        modelo.id === modeloId
          ? { ...modelo, valorVendido: valorNumber }
          : modelo,
      ),
    );
    setTempValues((prev) => {
      const newObj = { ...prev };
      delete newObj[modeloId];
      return newObj;
    });
    setMessage("Valor salvo com sucesso.");
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  // Limpar valor vendido
  async function clearValorVendido(modeloId: number) {
    const response = await authFetch(`/api/modelos?id=${modeloId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ valorVendido: 0 }),
    });

    if (!response.ok) {
      setMessage("Erro ao zerar valor vendido.");
      return;
    }

    setTempValues((prev) => {
      const newObj = { ...prev };
      delete newObj[modeloId];
      return newObj;
    });
    setCalculos((prev) => ({ ...prev, [modeloId]: "0.00" }));
    setModelos((prev) =>
      prev.map((modelo) =>
        modelo.id === modeloId ? { ...modelo, valorVendido: 0 } : modelo,
      ),
    );
    setMessage("Valor zerado.");
  }

  // Atualizar valor temporário
  function updateTempValue(modeloId: number, value: string) {
    setTempValues((prev) => ({
      ...prev,
      [modeloId]: sanitizeCurrencyInput(value),
    }));
  }

  function toggleRowDetails(modeloId: number) {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(modeloId)) next.delete(modeloId);
      else next.add(modeloId);
      return next;
    });
  }

  useEffect(() => {
    async function load() {
      const [insumosRes, modelosRes] = await Promise.all([
        authFetch("/api/products"),
        authFetch("/api/modelos"),
      ]);
      setInsumos(await insumosRes.json());
      const modelosData = (await modelosRes.json()) as Modelo[];
      const modelosOrdenados = sortModelosByNome(modelosData);
      setModelos(modelosOrdenados);
      const persistedValues: Record<number, string> = {};
      modelosOrdenados.forEach((modelo) => {
        persistedValues[modelo.id] = (modelo.valorVendido ?? 0).toFixed(2);
      });
      setCalculos(persistedValues);
    }

    load();
  }, []);

  const modelosOrdenados = sortModelosByNome(modelos);
  const filteredModelos = modelosOrdenados.filter(
    (modelo) => modelo.ativo !== false,
  );
  // A busca filtra só as linhas exibidas; o total continua sendo o de modelos ativos.
  /**
   * Preço praticado para a avaliação: o que está sendo digitado (simulação,
   * ainda não salvo) ou o valor vendido salvo.
   */
  function precoPraticado(modelo: Modelo) {
    const digitado = (tempValues[modelo.id] ?? "").trim();
    return digitado
      ? { valor: parseCurrencyInput(digitado), simulando: true }
      : { valor: Number(calculos[modelo.id] || 0), simulando: false };
  }

  function avaliarModelo(modelo: Modelo) {
    const custo = calcularCustoModelo(modelo, insumos);
    return avaliarPreco({
      custo: custo.totalCost,
      sugerido: custo.priceSuggested,
      praticado: precoPraticado(modelo).valor,
      faixas,
    });
  }

  const avaliacoes = new Map(filteredModelos.map((modelo) => [modelo.id, avaliarModelo(modelo)]));
  const resumoFaixas = { verde: 0, amarela: 0, vermelha: 0, semPreco: 0, abaixo: 0, atencao: 0 };
  for (const avaliacao of avaliacoes.values()) {
    if (avaliacao.faixa) resumoFaixas[avaliacao.faixa] += 1;
    else resumoFaixas.semPreco += 1;
    if (avaliacao.abaixoDoSugerido != null) resumoFaixas.abaixo += 1;
    if (avaliacao.precisaAtencao) resumoFaixas.atencao += 1;
  }

  const visibleModelos = filteredModelos.filter(
    (modelo) =>
      modelo.nome.toLowerCase().includes(searchTerm.trim().toLowerCase()) &&
      (!somenteAtencao || avaliacoes.get(modelo.id)?.precisaAtencao),
  );

  function calculateCosts(modelo: Modelo) {
    const custo = calcularCustoModelo(modelo, insumos);
    const finalSalePrice = Math.ceil(custo.priceSuggested * 100) / 100;
    const profit = custo.priceSuggested - custo.totalCost;
    const valorVendido = Number(calculos[modelo.id] || 0);
    const actualProfit = valorVendido - custo.totalCost;

    return {
      ...custo,
      profit,
      actualProfit,
      finalSalePrice,
      valorVendido,
    };
  }

  return (
    <div>
      <h2>Precificação</h2>
      <p>
        Custo de cada modelo a partir dos insumos, preço sugerido pela margem
        de lucro e o lucro com o preço de venda praticado.
      </p>

      {message && (
        <div
          style={{
            margin: "16px 0",
            padding: 14,
            background: COLORS.successBg,
            border: "1px solid #a7f3d0",
          }}
        >
          {message}
        </div>
      )}

      <div
        style={{
          background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
          borderRadius: 14,
          boxShadow: COLORS.cardShadow,
          overflowX: "auto",
          border: COLORS.cardBorder,
          padding: 20,
        }}
      >
        <div style={{ marginBottom: 16 }}>
          <h3 style={{ marginBottom: 4 }}>Modelos</h3>
          <div style={{ color: COLORS.grayText, fontSize: 14 }}>
            Total de modelos: {filteredModelos.length}
          </div>
        </div>
        <div style={{ marginBottom: 16 }}>
          <input
            type="text"
            placeholder="Buscar modelo..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              width: "100%",
              padding: 10,
              border: "1px solid rgb(167, 117, 75)",
              borderRadius: 6,
              background: COLORS.white,
            }}
          />
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 10,
            marginBottom: 16,
            padding: "10px 12px",
            borderRadius: 10,
            background: "rgba(255,255,255,0.6)",
            border: "1px solid rgba(166, 116, 71, 0.18)",
            fontSize: 13,
          }}
        >
          <span style={{ fontWeight: 700, color: COLORS.primaryDark }}>Margem real:</span>
          {(["verde", "amarela", "vermelha"] as const).map((faixa) => (
            <span
              key={faixa}
              style={{ ...badgeStyle, background: FAIXA_ESTILO[faixa].background, color: FAIXA_ESTILO[faixa].color }}
            >
              {FAIXA_ESTILO[faixa].rotulo} {resumoFaixas[faixa]} {faixa}
              {resumoFaixas[faixa] === 1 ? "" : "s"}
            </span>
          ))}
          {resumoFaixas.semPreco > 0 && (
            <span style={{ color: COLORS.grayText }}>{resumoFaixas.semPreco} sem valor vendido</span>
          )}
          <span style={{ color: resumoFaixas.abaixo ? "#b45309" : COLORS.grayText, fontWeight: 600 }}>
            · {resumoFaixas.abaixo} abaixo do preço sugerido
          </span>
          <label
            style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, fontWeight: 600, cursor: "pointer" }}
          >
            <input
              type="checkbox"
              checked={somenteAtencao}
              onChange={(e) => setSomenteAtencao(e.target.checked)}
            />
            Só os que precisam de atenção ({resumoFaixas.atencao})
          </label>
          <span style={{ flexBasis: "100%", color: COLORS.grayText, fontSize: 12 }}>
            Faixas de Parâmetros: verde a partir de {faixas.verde}%, amarela a partir de {faixas.amarela}%.
            Ao digitar um novo valor vendido, a margem real é simulada antes de salvar.
          </span>
        </div>
        <table
          style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}
        >
          <thead style={{ background: "rgba(255,255,255,0.35)" }}>
            <tr>
              <th style={thStyle}>Nome da Vela</th>
              <th style={thStyle}>
                Custo Insumos (R$)
              </th>
              <th style={thStyle}>Detalhes</th>
              <th style={thStyle}>
                Custos Fixos (R$)
              </th>
              <th style={thStyle}>
                Custo Total (R$)
              </th>
              <th style={thStyle}>Margem (%)</th>
              <th style={thStyle}>
                Preço Sugerido (R$)
              </th>
              <th style={thStyle}>Lucro (R$)</th>
              <th style={thStyle}>
                Lucro sobre a venda
              </th>
              <th style={thStyle}>
                Valor Vendido
              </th>
              <th style={thStyle}>Margem real</th>
              <th style={thStyle}>
                Preço Final P/ Venda
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleModelos.length === 0 ? (
              <tr>
                <td colSpan={12} style={{ ...tdStyle, padding: 16 }}>
                  {searchTerm
                    ? "Nenhum modelo encontrado para essa busca."
                    : "Nenhum modelo cadastrado ainda."}
                </td>
              </tr>
            ) : (
              visibleModelos.map((modelo, index) => {
                const values = calculateCosts(modelo);
                return (
                  <Fragment key={modelo.id}>
                    <tr
                      style={{
                        background:
                          index % 2 === 0
                            ? COLORS.tableRowEven
                            : COLORS.tableRowOdd,
                      }}
                    >
                      <td
                        style={tdStyle}
                      >
                        {modelo.nome}
                        {values.missingInsumos.length > 0 && (
                          <div
                            title="O custo desses insumos está sendo considerado zero."
                            style={{
                              marginTop: 4,
                              color: "#b91c1c",
                              fontSize: 11,
                              fontWeight: 600,
                            }}
                          >
                            ⚠ Insumo não encontrado:{" "}
                            {values.missingInsumos.join(", ")}
                          </div>
                        )}
                      </td>
                      <td
                        style={tdStyle}
                      >
                        <span style={qtyBadgeStyle}><span>R$</span><span>{values.insumoCost.toFixed(2)}</span></span>
                      </td>
                      <td
                        style={tdStyle}
                      >
                        <button
                          type="button"
                          onClick={() => toggleRowDetails(modelo.id)}
                          style={{
                            ...actionButtonStyle,
                            background: COLORS.primary,
                          }}
                        >
                          {expandedRows.has(modelo.id) ? "Esconder" : "Ver"}
                        </button>
                      </td>
                      <td
                        style={tdStyle}
                      >
                        <span style={qtyBadgeStyle}><span>R$</span><span>{values.fixedCost.toFixed(2)}</span></span>
                        {modelo.embalagens && modelo.embalagens.length > 0 && (
                          <div
                            style={{ fontSize: 10.5, color: COLORS.grayText, marginTop: 3 }}
                            title={modelo.embalagens.map((e) => `${e.quantidade}× ${e.insumo.name}`).join(", ")}
                          >
                            📦 vinculadas: R${" "}
                            {modelo.embalagens.reduce((s, e) => s + e.quantidade * e.insumo.unitCost, 0).toFixed(2)}
                          </div>
                        )}
                      </td>
                      <td
                        style={tdStyle}
                      >
                        <span style={qtyBadgeStyle}><span>R$</span><span>{values.totalCost.toFixed(2)}</span></span>
                      </td>
                      <td
                        style={tdStyle}
                      >
                        <span style={qtyBadgeStyle}>{Math.round(modelo.margemLucro)}%</span>
                      </td>
                      <td
                        style={tdStyle}
                      >
                        <span style={priceBadgeStyle}><span>R$</span><span>{values.priceSuggested.toFixed(2)}</span></span>
                      </td>
                      <td
                        style={tdStyle}
                      >
                        <span style={totalBadgeStyle}><span>R$</span><span>{values.profit.toFixed(2)}</span></span>
                      </td>
                      <td
                        style={tdStyle}
                      >
                        <span style={totalBadgeStyle}><span>R$</span><span>{values.actualProfit.toFixed(2)}</span></span>
                      </td>
                      <td
                        style={tdStyle}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 4,
                          }}
                        >
                          {canEdit ? (
                            <>
                              <span>R$</span>
                              <input
                                type="text"
                                value={
                                  tempValues[modelo.id] ??
                                  calculos[modelo.id] ??
                                  ""
                                }
                                onChange={(e) =>
                                  updateTempValue(modelo.id, e.target.value)
                                }
                                onBlur={() =>
                                  setTempValues((prev) => {
                                    const current = prev[modelo.id];
                                    if (!current) return prev;
                                    return {
                                      ...prev,
                                      [modelo.id]: formatCurrencyInput(
                                        current,
                                        3,
                                      ),
                                    };
                                  })
                                }
                                placeholder={calculos[modelo.id] ? "" : "0.00"}
                                style={{
                                  width: "80px",
                                  padding: 6,
                                  textAlign: "right",
                                  background: COLORS.white,
                                  border: "1px solid rgb(167, 117, 75)",
                                  borderRadius: 6,
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => saveValorVendido(modelo.id)}
                                title="Salvar"
                                style={{
                                  padding: "4px 8px",
                                  background: COLORS.success,
                                  color: "white",
                                  border: "none",
                                  borderRadius: 4,
                                  cursor: "pointer",
                                  fontSize: 12,
                                }}
                              >
                                ✓
                              </button>
                              <button
                                type="button"
                                onClick={() => clearValorVendido(modelo.id)}
                                title="Limpar"
                                style={{
                                  padding: "4px 8px",
                                  background: COLORS.dangerLight,
                                  color: "white",
                                  border: "none",
                                  borderRadius: 4,
                                  cursor: "pointer",
                                  fontSize: 12,
                                }}
                              >
                                ✕
                              </button>
                            </>
                          ) : (
                            <span>R$ {calculos[modelo.id] ?? "0.00"}</span>
                          )}
                        </div>
                      </td>
                      <td style={tdStyle}>
                        {(() => {
                          const avaliacao = avaliacoes.get(modelo.id);
                          const simulando = precoPraticado(modelo).simulando;
                          if (!avaliacao) return null;
                          return (
                            <div style={{ display: "grid", gap: 4, justifyItems: "center" }}>
                              <MargemBadge margem={avaliacao.margemReal} faixa={avaliacao.faixa} />
                              {avaliacao.abaixoDoSugerido != null && (
                                <span style={{ fontSize: 11, fontWeight: 600, color: "#b45309", whiteSpace: "nowrap" }}>
                                  ⚠ R$ {avaliacao.abaixoDoSugerido.toFixed(2)} abaixo do sugerido
                                </span>
                              )}
                              {simulando && (
                                <span style={{ fontSize: 11, color: COLORS.grayText }}>simulação (não salvo)</span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td
                        style={tdStyle}
                      >
                        <span style={totalBadgeStyle}><span>R$</span><span>{values.finalSalePrice.toFixed(2)}</span></span>
                      </td>
                    </tr>
                    {expandedRows.has(modelo.id) && (
                      <tr>
                        <td
                          colSpan={12}
                          style={{
                            padding: 12,
                            background: "rgb(252, 250, 246)",
                            borderTop: "1px solid rgb(167, 117, 75)",
                          }}
                        >
                          <div style={{ display: "grid", gap: 8 }}>
                            <strong>Detalhamento do custo de insumos</strong>
                            <table
                              style={{
                                width: "100%",
                                borderCollapse: "collapse",
                              }}
                            >
                              <thead>
                                <tr
                                  style={{
                                    background: "rgba(167, 117, 75, 0.1)",
                                  }}
                                >
                                  <th
                                    style={{
                                      padding: 8,
                                      textAlign: "left",
                                      fontSize: 12,
                                      fontWeight: 600,
                                    }}
                                  >
                                    Insumo
                                  </th>
                                  <th
                                    style={{
                                      padding: 8,
                                      textAlign: "center",
                                      fontSize: 12,
                                      fontWeight: 600,
                                    }}
                                  >
                                    Qtd
                                  </th>
                                  <th
                                    style={{
                                      padding: 8,
                                      textAlign: "center",
                                      fontSize: 12,
                                      fontWeight: 600,
                                    }}
                                  >
                                    Unitário (R$)
                                  </th>
                                  <th
                                    style={{
                                      padding: 8,
                                      textAlign: "center",
                                      fontSize: 12,
                                      fontWeight: 600,
                                    }}
                                  >
                                    Total (R$)
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {values.breakdown.map((item) => (
                                  <tr
                                    key={item.label}
                                    style={{
                                      borderBottom:
                                        "1px solid rgba(167, 117, 75, 0.1)",
                                    }}
                                  >
                                    <td style={{ padding: 8, fontSize: 12 }}>
                                      {item.label}
                                    </td>
                                    <td
                                      style={{
                                        padding: 8,
                                        textAlign: "center",
                                        fontSize: 12,
                                      }}
                                    >
                                      {item.quantidade.toFixed(3)}{" "}
                                      {item.unidade}
                                    </td>
                                    <td
                                      style={{
                                        padding: 8,
                                        textAlign: "center",
                                        fontSize: 12,
                                        color: "#667eea",
                                      }}
                                    >
                                      R$ {item.unitCost.toFixed(2)}
                                    </td>
                                    <td
                                      style={{
                                        padding: 8,
                                        textAlign: "center",
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: COLORS.primary,
                                      }}
                                    >
                                      R$ {item.value.toFixed(2)}
                                    </td>
                                  </tr>
                                ))}
                                <tr
                                  style={{
                                    background: COLORS.primarySoftAlt,
                                    fontWeight: 600,
                                  }}
                                >
                                  <td
                                    colSpan={3}
                                    style={{
                                      padding: 8,
                                      fontSize: 12,
                                      textAlign: "right",
                                    }}
                                  >
                                    Subtotal Insumos:
                                  </td>
                                  <td
                                    style={{
                                      padding: 8,
                                      textAlign: "center",
                                      fontSize: 12,
                                      color: COLORS.primary,
                                    }}
                                  >
                                    R$ {values.insumoCost.toFixed(2)}
                                  </td>
                                </tr>
                                <tr>
                                  <td
                                    colSpan={3}
                                    style={{
                                      padding: 8,
                                      fontSize: 12,
                                      textAlign: "right",
                                    }}
                                  >
                                    Custos Fixos (Emb. + M.O.):
                                  </td>
                                  <td
                                    style={{
                                      padding: 8,
                                      textAlign: "center",
                                      fontSize: 12,
                                      color: "#667eea",
                                    }}
                                  >
                                    R$ {values.fixedCost.toFixed(2)}
                                  </td>
                                </tr>
                                <tr
                                  style={{
                                    background: "rgba(34, 197, 94, 0.1)",
                                    fontWeight: 600,
                                  }}
                                >
                                  <td
                                    colSpan={3}
                                    style={{
                                      padding: 8,
                                      fontSize: 12,
                                      textAlign: "right",
                                    }}
                                  >
                                    Custo Total:
                                  </td>
                                  <td
                                    style={{
                                      padding: 8,
                                      textAlign: "center",
                                      fontSize: 12,
                                      color: COLORS.success,
                                    }}
                                  >
                                    R$ {values.totalCost.toFixed(2)}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <KitsPrecificacao
        kits={kits}
        custosModelos={custosModelos}
        faixas={faixas}
        canEdit={canEdit}
        onKitSalvo={(kit) => {
          setKits((prev) => prev.map((k) => (k.id === kit.id ? { ...k, valorVendido: kit.valorVendido } : k)));
          setMessage(`Preço do ${kit.nome} salvo.`);
          requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" }));
        }}
        onErro={setMessage}
      />
    </div>
  );
}

/** Kits na Precificação: custo (modelos + extra), preço, avulso e margem real. Só leitura. */
function KitsPrecificacao({
  kits,
  custosModelos,
  faixas,
  canEdit,
  onKitSalvo,
  onErro,
}: {
  kits: KitPrecificacao[];
  custosModelos: Record<number, number>;
  faixas: FaixasMargem;
  canEdit: boolean;
  onKitSalvo: (kit: KitPrecificacao) => void;
  onErro: (mensagem: string) => void;
}) {
  const ativos = kits.filter((kit) => kit.ativo);
  // Preço sendo digitado (simulação até salvar), por kit.
  const [digitado, setDigitado] = useState<Record<number, string>>({});

  async function salvarPreco(kit: KitPrecificacao) {
    const texto = (digitado[kit.id] ?? "").trim();
    if (!texto) return;
    const valorVendido = parseCurrencyInput(texto);
    const res = await authFetch(`/api/kits?id=${kit.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ valorVendido }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      onErro(data?.error || "Erro ao salvar o preço do kit.");
      return;
    }
    setDigitado((prev) => {
      const next = { ...prev };
      delete next[kit.id];
      return next;
    });
    onKitSalvo(data);
  }
  return (
    <div
      style={{
        background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
        borderRadius: 14,
        boxShadow: COLORS.cardShadow,
        overflowX: "auto",
        border: COLORS.cardBorder,
        padding: 20,
        marginTop: 20,
      }}
    >
      <div style={{ marginBottom: 16 }}>
        <h3 style={{ marginBottom: 4 }}>Kits</h3>
        <div style={{ color: COLORS.grayText, fontSize: 14 }}>
          Total de kits ativos: {ativos.length} · para criar ou editar, use Cadastros › Kits.
        </div>
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
        <thead style={{ background: "rgba(255,255,255,0.35)" }}>
          <tr>
            <th style={thStyle}>Kit</th>
            <th style={thStyle}>Modelos</th>
            <th style={thStyle}>Custo Total (R$)</th>
            <th style={thStyle}>Avulso sairia</th>
            <th style={thStyle}>Lucro sobre a venda</th>
            <th style={thStyle}>Valor Vendido</th>
            <th style={thStyle}>Margem real</th>
          </tr>
        </thead>
        <tbody>
          {ativos.length === 0 ? (
            <tr>
              <td colSpan={7} style={{ ...tdStyle, padding: 16 }}>
                Nenhum kit ativo cadastrado.
              </td>
            </tr>
          ) : (
            ativos.map((kit, index) => {
              const componentes = kit.itens.map((item) => ({
                modeloId: item.modeloId,
                quantidade: item.quantidade,
                precoReferencia: item.modelo.valorVendido,
              }));
              const custo = custoDoKit({ custoExtra: kit.custoExtra, componentes }, custosModelos);
              const avulso = precoAvulso(componentes);
              const texto = (digitado[kit.id] ?? "").trim();
              const simulando = Boolean(texto);
              const preco = simulando ? parseCurrencyInput(texto) : kit.valorVendido;
              const margem = custo != null && preco > 0 ? ((preco - custo) / preco) * 100 : null;
              return (
                <tr
                  key={kit.id}
                  style={{ background: index % 2 === 0 ? COLORS.tableRowEven : COLORS.tableRowOdd }}
                >
                  <td style={{ ...tdStyle, fontWeight: 700 }}>🎁 {kit.nome}</td>
                  <td style={{ ...tdStyle, textAlign: "left" }}>
                    {kit.itens.map((item) => `${item.quantidade}x ${item.modelo.nome}`).join(" + ")}
                    {kit.custoExtra > 0 && (
                      <div style={{ fontSize: 11, color: COLORS.grayText }}>
                        + R$ {kit.custoExtra.toFixed(2)} {kit.obsCustoExtra ? `(${kit.obsCustoExtra})` : "de custo extra"}
                      </div>
                    )}
                  </td>
                  <td style={tdStyle}>
                    <span style={qtyBadgeStyle}>{custo == null ? "—" : `R$ ${custo.toFixed(2)}`}</span>
                  </td>
                  <td style={tdStyle}>
                    <span style={priceBadgeStyle}>R$ {avulso.toFixed(2)}</span>
                  </td>
                  <td style={tdStyle}>
                    <span style={totalBadgeStyle}>
                      {custo == null ? "—" : `R$ ${(kit.valorVendido - custo).toFixed(2)}`}
                    </span>
                  </td>
                  <td style={tdStyle}>
                    {canEdit ? (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
                        <span>R$</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Preço do ${kit.nome}`}
                          value={digitado[kit.id] ?? kit.valorVendido.toFixed(2).replace(".", ",")}
                          onChange={(e) =>
                            setDigitado((prev) => ({ ...prev, [kit.id]: sanitizeCurrencyInput(e.target.value, 2) }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void salvarPreco(kit);
                          }}
                          style={{
                            width: 80,
                            padding: "4px 6px",
                            border: "1px solid rgb(167, 117, 75)",
                            borderRadius: 6,
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => void salvarPreco(kit)}
                          disabled={!simulando}
                          title="Salvar"
                          style={{
                            padding: "4px 8px",
                            background: simulando ? COLORS.success : COLORS.gray,
                            color: "white",
                            border: "none",
                            borderRadius: 4,
                            cursor: simulando ? "pointer" : "default",
                            fontSize: 12,
                          }}
                        >
                          ✓
                        </button>
                      </div>
                    ) : (
                      <span style={priceBadgeStyle}>R$ {kit.valorVendido.toFixed(2)}</span>
                    )}
                  </td>
                  <td style={tdStyle}>
                    <div style={{ display: "grid", gap: 4, justifyItems: "center" }}>
                      <MargemBadge margem={margem} faixa={margem == null ? null : faixaDaMargem(margem, faixas)} />
                      {preco > 0 && preco > avulso && avulso > 0 && (
                        <span style={{ fontSize: 11, fontWeight: 600, color: "#b45309", whiteSpace: "nowrap" }}>
                          ⚠ mais caro que comprar avulso
                        </span>
                      )}
                      {simulando && (
                        <span style={{ fontSize: 11, color: COLORS.grayText }}>simulação (não salvo)</span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
