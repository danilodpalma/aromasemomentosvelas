// components/relatorios/KitsTab.tsx
// Vendas → Relatórios → Kits: quantos kits saíram, faturamento e margem.
import { useState } from "react";
import { ComposicaoKit, downloadCsv, ItemLinha, rankingKits } from "../../lib/relatorios";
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

type Ordem = "kits" | "faturamento" | "margem";

export default function KitsTab({
  itens,
  composicoes,
  periodoLabel,
  fileSuffix,
}: {
  itens: ItemLinha[];
  composicoes: ComposicaoKit[];
  periodoLabel: string;
  fileSuffix: string;
}) {
  const [ordem, setOrdem] = useState<Ordem>("kits");

  const ranking = rankingKits(itens, composicoes).sort(
    (a, b) => b[ordem] - a[ordem] || b.kits - a.kits,
  );
  const totalKits = ranking.reduce((sum, k) => sum + k.kits, 0);
  const faturamentoKits = ranking.reduce((sum, k) => sum + k.faturamento, 0);
  const faturamentoTotal = itens.reduce((sum, item) => sum + item.faturamento, 0);
  const maxValor = Math.max(0, ...ranking.map((k) => k[ordem]));
  const lider = ranking[0];

  const formatMetric = (value: number) =>
    ordem === "kits" ? `${formatNumber(value)} kit(s)` : formatCurrency(value);

  function exportar() {
    downloadCsv(
      `relatorio-kits-${fileSuffix}.csv`,
      ["Posição", "Kit", "Composição", "Kits vendidos", "Pedidos", "Faturamento", "Preço médio por kit", "Custo", "Margem", "Margem %"],
      ranking.map((k, index) => [
        index + 1,
        k.kit,
        k.composicao,
        k.kits,
        k.pedidos,
        k.faturamento,
        k.kits > 0 ? k.faturamento / k.kits : 0,
        k.custo,
        k.margem,
        k.margemPercent,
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
          title={ordem === "kits" ? "Kit mais vendido" : ordem === "faturamento" ? "Maior faturamento" : "Maior margem"}
          value={lider ? lider.kit : "—"}
          hint={lider ? formatMetric(lider[ordem]) : undefined}
        />
        <StatCard title="Kits vendidos" value={formatNumber(totalKits)} />
        <StatCard
          title="Faturamento com kits"
          value={formatCurrency(faturamentoKits)}
          hint={
            faturamentoTotal > 0
              ? `${formatPercent((faturamentoKits / faturamentoTotal) * 100)} do faturamento do período`
              : undefined
          }
        />
        <StatCard title="Kits diferentes" value={formatNumber(ranking.length)} />
      </div>

      <SectionHeader
        title={`Ranking de kits · ${periodoLabel}`}
        hint="Conta as vendas lançadas com kit. Os itens do kit também entram no ranking de Produtos."
      >
        <label style={labelStyle}>
          Ordenar por
          <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} style={inputStyle}>
            <option value="kits">Kits vendidos</option>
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
              <th style={{ ...thStyle, textAlign: "left" }}>Kit</th>
              <th style={thStyle}>
                {ordem === "kits" ? "Kits vendidos" : ordem === "faturamento" ? "Faturamento" : "Margem"}
              </th>
              <th style={thStyle}>Kits</th>
              <th style={thStyle}>Pedidos</th>
              <th style={thStyle}>Faturamento</th>
              <th style={thStyle}>Preço médio</th>
              <th style={thStyle}>Margem</th>
              <th style={thStyle}>Margem %</th>
            </tr>
          </thead>
          <tbody>
            {ranking.length === 0 ? (
              <EmptyRow colSpan={9}>
                Nenhum kit vendido no período. Os kits contam a partir das vendas lançadas com kit.
              </EmptyRow>
            ) : (
              ranking.map((k, index) => (
                <tr key={k.kit} style={rowStyle(index)}>
                  <td style={{ ...tdStyle, fontWeight: 700 }}>{index + 1}º</td>
                  <td style={{ ...tdStyle, textAlign: "left", fontWeight: 700 }}>
                    🎁 {k.kit}
                    <div style={hintStyle}>{k.composicao}</div>
                    {k.unidadesSemCusto > 0 && (
                      <div style={{ ...hintStyle, color: "#92400e" }}>
                        {k.unidadesSemCusto} item(ns) sem custo (fora da margem)
                      </div>
                    )}
                  </td>
                  <td style={tdStyle}>
                    <DataBar
                      value={k[ordem]}
                      max={maxValor}
                      label={formatMetric(k[ordem])}
                      title={`${k.kit}: ${formatMetric(k[ordem])}`}
                    />
                  </td>
                  <td style={tdStyle}>
                    <span style={qtyBadgeStyle}>{formatNumber(k.kits)}</span>
                  </td>
                  <td style={tdStyle}>{k.pedidos}</td>
                  <td style={tdStyle}>{formatCurrency(k.faturamento)}</td>
                  <td style={tdStyle}>{formatCurrency(k.kits > 0 ? k.faturamento / k.kits : 0)}</td>
                  <td style={tdStyle}>
                    <span style={totalBadgeStyle}>{formatCurrency(k.margem)}</span>
                  </td>
                  <td style={tdStyle}>{formatPercent(k.margemPercent)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
