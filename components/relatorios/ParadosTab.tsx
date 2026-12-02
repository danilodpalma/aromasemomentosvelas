// components/relatorios/ParadosTab.tsx
import {
  diffDays,
  downloadCsv,
  formatDay,
  ItemLinha,
  ModeloRelatorio,
  produtosParados,
  todayDay,
} from "../../lib/relatorios";
import {
  EmptyRow,
  ExportButton,
  rowStyle,
  SectionHeader,
  tableStyle,
  tdStyle,
  thStyle,
  warningBadgeStyle,
} from "./ui";

export default function ParadosTab({
  modelos,
  itens,
  todosItens,
  periodoLabel,
  fileSuffix,
}: {
  modelos: ModeloRelatorio[];
  /** Itens do período (já filtrados pela situação). */
  itens: ItemLinha[];
  /** Todos os itens do histórico, para a data da última venda. */
  todosItens: ItemLinha[];
  periodoLabel: string;
  fileSuffix: string;
}) {
  const parados = produtosParados(modelos, itens, todosItens);
  const hoje = todayDay();

  function exportar() {
    downloadCsv(
      `produtos-parados-${fileSuffix}.csv`,
      ["Modelo", "Última venda", "Dias sem vender"],
      parados.map((p) => [
        p.nome,
        p.ultimaVenda ? formatDay(p.ultimaVenda) : "Nunca vendido",
        p.ultimaVenda ? diffDays(p.ultimaVenda, hoje) : "",
      ]),
    );
  }

  return (
    <div>
      <SectionHeader
        title={`Modelos ativos sem venda · ${periodoLabel}`}
        hint="Modelos marcados como ativos que não tiveram nenhuma unidade vendida no período. Ajuda a decidir o que produzir menos ou promover."
      >
        <ExportButton onClick={exportar} />
      </SectionHeader>
      <div style={{ overflowX: "auto" }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={{ ...thStyle, textAlign: "left" }}>Modelo</th>
              <th style={thStyle}>Última venda</th>
              <th style={thStyle}>Sem vender há</th>
            </tr>
          </thead>
          <tbody>
            {parados.length === 0 ? (
              <EmptyRow colSpan={3}>Todos os modelos ativos venderam no período. 👏</EmptyRow>
            ) : (
              parados.map((p, index) => (
                <tr key={p.id} style={rowStyle(index)}>
                  <td style={{ ...tdStyle, textAlign: "left", fontWeight: 700 }}>{p.nome}</td>
                  <td style={tdStyle}>{p.ultimaVenda ? formatDay(p.ultimaVenda) : "Nunca vendido"}</td>
                  <td style={tdStyle}>
                    {p.ultimaVenda ? (
                      <span style={warningBadgeStyle}>{diffDays(p.ultimaVenda, hoje)} dias</span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
