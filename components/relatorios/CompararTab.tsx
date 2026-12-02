// components/relatorios/CompararTab.tsx
import { useState } from "react";
import {
  BaseRelatorio,
  compararProdutos,
  CompareMode,
  comparisonPeriod,
  downloadCsv,
  filterBase,
  PeriodMode,
  Periodo,
  Situacao,
  totais,
  variacao,
} from "../../lib/relatorios";
import {
  cardStyle,
  Delta,
  EmptyRow,
  ExportButton,
  formatCurrency,
  formatNumber,
  hintStyle,
  inputStyle,
  labelStyle,
  rowStyle,
  SectionHeader,
  tableStyle,
  tdStyle,
  thStyle,
} from "./ui";
import { COLORS } from "../../styles/theme";

type Ordem = "faturamento" | "unidades";

export default function CompararTab({
  base,
  periodMode,
  periodo,
  situacao,
  fileSuffix,
}: {
  /** Base completa (todas as datas). */
  base: BaseRelatorio;
  periodMode: PeriodMode;
  periodo: Periodo;
  situacao: Situacao;
  fileSuffix: string;
}) {
  const [compare, setCompare] = useState<CompareMode>("anterior");
  const [ordem, setOrdem] = useState<Ordem>("faturamento");

  const anteriorPeriodo = comparisonPeriod(periodMode, periodo, compare);

  if (!anteriorPeriodo) {
    return (
      <div style={{ ...cardStyle, color: COLORS.primaryDark }}>
        Para comparar, escolha um período com início e fim (Mês, Últimos 3 meses,
        Ano ou Personalizado com as duas datas).
      </div>
    );
  }

  const atual = filterBase(base, periodo, situacao);
  const anterior = filterBase(base, anteriorPeriodo, situacao);
  const totaisAtual = totais(atual);
  const totaisAnterior = totais(anterior);
  const produtos = compararProdutos(atual.itens, anterior.itens).sort(
    (a, b) =>
      b.atual[ordem] - a.atual[ordem] || b.anterior[ordem] - a.anterior[ordem],
  );

  const indicadores: { label: string; atual: number; anterior: number; format: (v: number) => string }[] = [
    { label: "Faturamento", atual: totaisAtual.faturamento, anterior: totaisAnterior.faturamento, format: formatCurrency },
    { label: "Pedidos", atual: totaisAtual.pedidos, anterior: totaisAnterior.pedidos, format: formatNumber },
    { label: "Unidades", atual: totaisAtual.unidades, anterior: totaisAnterior.unidades, format: formatNumber },
    { label: "Ticket médio", atual: totaisAtual.ticketMedio, anterior: totaisAnterior.ticketMedio, format: formatCurrency },
  ];

  const format = (value: number) =>
    ordem === "faturamento" ? formatCurrency(value) : formatNumber(value);

  function exportar() {
    downloadCsv(
      `relatorio-comparativo-${fileSuffix}.csv`,
      [
        "Produto",
        `Unidades (${periodo.label})`,
        `Unidades (${anteriorPeriodo!.label})`,
        "Variação unidades %",
        `Faturamento (${periodo.label})`,
        `Faturamento (${anteriorPeriodo!.label})`,
        "Variação faturamento %",
      ],
      produtos.map((p) => [
        p.produto,
        p.atual.unidades,
        p.anterior.unidades,
        variacao(p.atual.unidades, p.anterior.unidades),
        p.atual.faturamento,
        p.anterior.faturamento,
        variacao(p.atual.faturamento, p.anterior.faturamento),
      ]),
    );
  }

  return (
    <div>
      <SectionHeader
        title={`${periodo.label} × ${anteriorPeriodo.label}`}
        hint="Mesmos filtros de situação nos dois períodos."
      >
        <label style={labelStyle}>
          Comparar com
          <select
            value={compare}
            onChange={(e) => setCompare(e.target.value as CompareMode)}
            style={inputStyle}
          >
            <option value="anterior">Período anterior</option>
            <option value="anoAnterior">Mesmo período do ano passado</option>
          </select>
        </label>
      </SectionHeader>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 12,
          marginBottom: 24,
        }}
      >
        {indicadores.map((ind) => (
          <div key={ind.label} style={{ ...cardStyle, padding: 16 }}>
            <p style={{ margin: 0, color: COLORS.grayText }}>{ind.label}</p>
            <div style={{ marginTop: 6, fontSize: 22, fontWeight: 700, color: COLORS.primaryDark }}>
              {ind.format(ind.atual)}
            </div>
            <div style={{ marginTop: 6, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <Delta value={variacao(ind.atual, ind.anterior)} />
              <span style={hintStyle}>antes: {ind.format(ind.anterior)}</span>
            </div>
          </div>
        ))}
      </div>

      <SectionHeader title="Por produto" hint="“novo” = não vendeu no período de comparação.">
        <label style={labelStyle}>
          Ordenar por
          <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} style={inputStyle}>
            <option value="faturamento">Faturamento</option>
            <option value="unidades">Unidades</option>
          </select>
        </label>
        <ExportButton onClick={exportar} />
      </SectionHeader>
      <div style={{ overflowX: "auto" }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={{ ...thStyle, textAlign: "left" }}>Produto</th>
              <th style={thStyle}>{ordem === "faturamento" ? "Faturamento" : "Unidades"} agora</th>
              <th style={thStyle}>Antes</th>
              <th style={thStyle}>Variação</th>
              <th style={thStyle}>{ordem === "faturamento" ? "Unidades" : "Faturamento"} agora</th>
              <th style={thStyle}>Antes</th>
              <th style={thStyle}>Variação</th>
            </tr>
          </thead>
          <tbody>
            {produtos.length === 0 ? (
              <EmptyRow colSpan={7}>Nenhuma venda nos dois períodos.</EmptyRow>
            ) : (
              produtos.map((p, index) => {
                const outra: Ordem = ordem === "faturamento" ? "unidades" : "faturamento";
                const formatOutra = (v: number) =>
                  outra === "faturamento" ? formatCurrency(v) : formatNumber(v);
                return (
                  <tr key={p.produto} style={rowStyle(index)}>
                    <td style={{ ...tdStyle, textAlign: "left", fontWeight: 700 }}>{p.produto}</td>
                    <td style={{ ...tdStyle, fontWeight: 700 }}>{format(p.atual[ordem])}</td>
                    <td style={tdStyle}>{format(p.anterior[ordem])}</td>
                    <td style={tdStyle}>
                      <Delta value={variacao(p.atual[ordem], p.anterior[ordem])} />
                    </td>
                    <td style={tdStyle}>{formatOutra(p.atual[outra])}</td>
                    <td style={tdStyle}>{formatOutra(p.anterior[outra])}</td>
                    <td style={tdStyle}>
                      <Delta value={variacao(p.atual[outra], p.anterior[outra])} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
