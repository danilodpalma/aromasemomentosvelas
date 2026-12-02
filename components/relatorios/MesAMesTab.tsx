// components/relatorios/MesAMesTab.tsx
import { useState } from "react";
import { COLORS } from "../../styles/theme";
import {
  campeoesDoMes,
  downloadCsv,
  formatMonthKey,
  ItemLinha,
  matrizMensal,
  Metrica,
} from "../../lib/relatorios";
import {
  cardStyle,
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

export default function MesAMesTab({
  itens,
  meses,
  periodoLabel,
  fileSuffix,
}: {
  itens: ItemLinha[];
  /** Meses "AAAA-MM" do período, em ordem. */
  meses: string[];
  periodoLabel: string;
  fileSuffix: string;
}) {
  const [metrica, setMetrica] = useState<Metrica>("unidades");

  const matriz = matrizMensal(itens).sort(
    (a, b) => b[metrica] - a[metrica] || a.produto.localeCompare(b.produto),
  );
  const campeoes = meses.map((mes) => ({ mes, ...campeoesDoMes(matriz, mes, metrica) }));
  const totaisMes = meses.map((mes) =>
    matriz.reduce((sum, linha) => sum + (linha.porMes[mes]?.[metrica] ?? 0), 0),
  );
  const totalGeral = totaisMes.reduce((sum, value) => sum + value, 0);

  const format = (value: number) =>
    metrica === "unidades" ? formatNumber(value) : formatCurrency(value);

  function exportar() {
    downloadCsv(
      `relatorio-mes-a-mes-${metrica}-${fileSuffix}.csv`,
      ["Produto", ...meses.map(formatMonthKey), "Total"],
      [
        ...matriz.map((linha) => [
          linha.produto,
          ...meses.map((mes) => linha.porMes[mes]?.[metrica] ?? 0),
          linha[metrica],
        ]),
        ["Total do mês", ...totaisMes, totalGeral],
        ["Campeã do mês", ...campeoes.map((c) => c.produtos.join(" / ")), ""],
      ],
    );
  }

  return (
    <div>
      <SectionHeader
        title={`Campeã de cada mês · ${periodoLabel}`}
        hint={
          metrica === "unidades"
            ? "Produto com mais unidades vendidas em cada mês."
            : "Produto com maior faturamento em cada mês."
        }
      >
        <label style={labelStyle}>
          Medir por
          <select
            value={metrica}
            onChange={(e) => setMetrica(e.target.value as Metrica)}
            style={inputStyle}
          >
            <option value="unidades">Unidades</option>
            <option value="faturamento">Faturamento</option>
          </select>
        </label>
        <ExportButton onClick={exportar} />
      </SectionHeader>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
          gap: 10,
          marginBottom: 24,
        }}
      >
        {campeoes.map((c) => (
          <div key={c.mes} style={{ ...cardStyle, padding: 12 }}>
            <div style={{ ...hintStyle, fontWeight: 700, color: COLORS.primaryDarkAlt }}>
              {formatMonthKey(c.mes)}
            </div>
            {c.produtos.length === 0 ? (
              <div style={{ marginTop: 6, color: COLORS.grayText }}>Sem vendas</div>
            ) : (
              <>
                <div style={{ marginTop: 6, fontWeight: 700, color: COLORS.primaryDark }}>
                  🏆 {c.produtos.join(" / ")}
                </div>
                <div style={{ marginTop: 2, ...hintStyle }}>
                  {format(c.valor)}
                  {metrica === "unidades" ? " un." : ""}
                  {c.produtos.length > 1 ? " (empate)" : ""}
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      <SectionHeader
        title="Produto × mês"
        hint="Destaque na campeã de cada mês. Role para o lado se houver muitos meses."
      />
      <div style={{ overflowX: "auto" }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={{ ...thStyle, textAlign: "left", position: "sticky", left: 0 }}>
                Produto
              </th>
              {meses.map((mes) => (
                <th key={mes} style={thStyle}>
                  {formatMonthKey(mes)}
                </th>
              ))}
              <th style={thStyle}>Total</th>
            </tr>
          </thead>
          <tbody>
            {matriz.length === 0 ? (
              <EmptyRow colSpan={meses.length + 2} />
            ) : (
              <>
                {matriz.map((linha, index) => (
                  <tr key={linha.produto} style={rowStyle(index)}>
                    <td
                      style={{
                        ...tdStyle,
                        textAlign: "left",
                        fontWeight: 700,
                        whiteSpace: "nowrap",
                        position: "sticky",
                        left: 0,
                        background: index % 2 === 0 ? "#fffaf4" : "#f8ecdf",
                      }}
                    >
                      {linha.produto}
                    </td>
                    {meses.map((mes, mesIndex) => {
                      const valor = linha.porMes[mes]?.[metrica] ?? 0;
                      const campea =
                        valor > 0 && campeoes[mesIndex].produtos.includes(linha.produto);
                      return (
                        <td
                          key={mes}
                          title={campea ? "Campeã do mês" : undefined}
                          style={{
                            ...tdStyle,
                            whiteSpace: "nowrap",
                            color: valor > 0 ? undefined : COLORS.gray,
                            fontWeight: campea ? 800 : 400,
                            background: campea ? "rgba(167, 117, 75, 0.22)" : undefined,
                          }}
                        >
                          {valor > 0 ? `${campea ? "🏆 " : ""}${format(valor)}` : "—"}
                        </td>
                      );
                    })}
                    <td style={{ ...tdStyle, fontWeight: 700, whiteSpace: "nowrap" }}>
                      {format(linha[metrica])}
                    </td>
                  </tr>
                ))}
                <tr style={{ background: "rgba(167, 117, 75, 0.18)" }}>
                  <td style={{ ...tdStyle, textAlign: "left", fontWeight: 800, position: "sticky", left: 0, background: "#ecd7c1" }}>
                    Total do mês
                  </td>
                  {totaisMes.map((total, index) => (
                    <td key={meses[index]} style={{ ...tdStyle, fontWeight: 800, whiteSpace: "nowrap" }}>
                      {format(total)}
                    </td>
                  ))}
                  <td style={{ ...tdStyle, fontWeight: 800, whiteSpace: "nowrap" }}>
                    {format(totalGeral)}
                  </td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
