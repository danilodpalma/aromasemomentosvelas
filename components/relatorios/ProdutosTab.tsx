// components/relatorios/ProdutosTab.tsx
import { useState } from "react";
import { downloadCsv, ItemLinha, rankingProdutos } from "../../lib/relatorios";
import {
  DataBar,
  EmptyRow,
  ExportButton,
  formatCurrency,
  formatNumber,
  formatPercent,
  hintStyle,
  inputStyle,
  labelStyle,
  qtyBadgeStyle,
  rowStyle,
  SectionHeader,
  StatCard,
  tableStyle,
  tdStyle,
  thStyle,
  totalBadgeStyle,
} from "./ui";

type Ordem = "unidades" | "faturamento" | "margem";

export default function ProdutosTab({
  itens,
  periodoLabel,
  fileSuffix,
}: {
  itens: ItemLinha[];
  periodoLabel: string;
  fileSuffix: string;
}) {
  const [ordem, setOrdem] = useState<Ordem>("unidades");

  const ranking = rankingProdutos(itens).sort(
    (a, b) => b[ordem] - a[ordem] || b.unidades - a.unidades,
  );
  const totalUnidades = ranking.reduce((sum, p) => sum + p.unidades, 0);
  const totalFaturamento = ranking.reduce((sum, p) => sum + p.faturamento, 0);
  const maxValor = Math.max(0, ...ranking.map((p) => p[ordem]));
  const lider = ranking[0];

  const formatMetric = (value: number) =>
    ordem === "unidades" ? `${formatNumber(value)} un.` : formatCurrency(value);

  function exportar() {
    downloadCsv(
      `relatorio-produtos-${fileSuffix}.csv`,
      [
        "Posição",
        "Produto",
        "Unidades",
        "% unidades",
        "Faturamento",
        "% faturamento",
        "Pedidos",
        "Custo",
        "Margem",
        "Margem %",
      ],
      ranking.map((p, index) => [
        index + 1,
        p.produto,
        p.unidades,
        totalUnidades > 0 ? (p.unidades / totalUnidades) * 100 : 0,
        p.faturamento,
        totalFaturamento > 0 ? (p.faturamento / totalFaturamento) * 100 : 0,
        p.pedidos,
        p.custo,
        p.margem,
        p.margemPercent,
      ]),
    );
  }

  return (
    <div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 12,
          marginBottom: 20,
        }}
      >
        <StatCard
          title={ordem === "unidades" ? "Mais vendida (unidades)" : ordem === "faturamento" ? "Maior faturamento" : "Maior margem"}
          value={lider ? lider.produto : "—"}
          hint={lider ? formatMetric(lider[ordem]) : undefined}
        />
        <StatCard title="Unidades vendidas" value={formatNumber(totalUnidades)} />
        <StatCard title="Faturamento" value={formatCurrency(totalFaturamento)} hint="Com desconto, sem frete" />
        <StatCard title="Produtos diferentes" value={formatNumber(ranking.length)} />
      </div>

      <SectionHeader
        title={`Ranking de produtos · ${periodoLabel}`}
        hint="Desconto da venda dividido entre os itens. Margem só dos itens com custo registrado."
      >
        <label style={labelStyle}>
          Ordenar por
          <select
            value={ordem}
            onChange={(e) => setOrdem(e.target.value as Ordem)}
            style={inputStyle}
          >
            <option value="unidades">Unidades vendidas</option>
            <option value="faturamento">Faturamento</option>
            <option value="margem">Margem (R$)</option>
          </select>
        </label>
        <ExportButton onClick={exportar} />
      </SectionHeader>

      <div style={{ overflowX: "auto" }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>#</th>
              <th style={{ ...thStyle, textAlign: "left" }}>Produto</th>
              <th style={thStyle}>
                {ordem === "unidades" ? "Unidades" : ordem === "faturamento" ? "Faturamento" : "Margem"}
              </th>
              <th style={thStyle}>Unidades</th>
              <th style={thStyle}>Faturamento</th>
              <th style={thStyle}>% do fat.</th>
              <th style={thStyle}>Pedidos</th>
              <th style={thStyle}>Margem</th>
              <th style={thStyle}>Margem %</th>
            </tr>
          </thead>
          <tbody>
            {ranking.length === 0 ? (
              <EmptyRow colSpan={9} />
            ) : (
              ranking.map((p, index) => (
                <tr key={p.produto} style={rowStyle(index)}>
                  <td style={{ ...tdStyle, fontWeight: 700 }}>{index + 1}º</td>
                  <td style={{ ...tdStyle, textAlign: "left", fontWeight: 700 }}>
                    {p.produto}
                    {p.unidadesSemCusto > 0 && (
                      <div style={{ ...hintStyle, color: "#92400e" }}>
                        {p.unidadesSemCusto} un. sem custo (fora da margem)
                      </div>
                    )}
                  </td>
                  <td style={tdStyle}>
                    <DataBar
                      value={p[ordem]}
                      max={maxValor}
                      label={formatMetric(p[ordem])}
                      title={`${p.produto}: ${formatMetric(p[ordem])}`}
                    />
                  </td>
                  <td style={tdStyle}>
                    <span style={qtyBadgeStyle}>{formatNumber(p.unidades)}</span>
                  </td>
                  <td style={tdStyle}>{formatCurrency(p.faturamento)}</td>
                  <td style={tdStyle}>
                    {formatPercent(totalFaturamento > 0 ? (p.faturamento / totalFaturamento) * 100 : 0)}
                  </td>
                  <td style={tdStyle}>{p.pedidos}</td>
                  <td style={tdStyle}>
                    <span style={totalBadgeStyle}>{formatCurrency(p.margem)}</span>
                  </td>
                  <td style={tdStyle}>{formatPercent(p.margemPercent)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
