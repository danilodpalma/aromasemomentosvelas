// components/relatorios/PagamentosTab.tsx
import {
  aReceberEmAberto,
  downloadCsv,
  formatDay,
  resumoFormas,
  VendaLinha,
} from "../../lib/relatorios";
import { paymentGroupLabel } from "../../lib/vendas";
import { AReceberRow, AReceberTable } from "../vendas/ConfirmarPagamento";
import {
  DataBar,
  EmptyRow,
  ExportButton,
  formatCurrency,
  formatPercent,
  hintStyle,
  rowStyle,
  SectionHeader,
  StatCard,
  tableStyle,
  tdStyle,
  thStyle,
} from "./ui";

export default function PagamentosTab({
  vendas,
  todasVendas,
  periodoLabel,
  fileSuffix,
  canEdit,
  onConfirm,
}: {
  vendas: VendaLinha[];
  todasVendas: VendaLinha[];
  periodoLabel: string;
  fileSuffix: string;
  canEdit: boolean;
  onConfirm: (row: AReceberRow) => void;
}) {
  // Doações entram pelo valor de venda, para aparecerem na distribuição.
  const formas = resumoFormas(vendas).sort((a, b) => b.valorVenda - a.valorVenda);
  const totalValor = formas.reduce((sum, f) => sum + f.valorVenda, 0);
  const maxValor = Math.max(0, ...formas.map((f) => f.valorVenda));
  const emAberto = aReceberEmAberto(todasVendas);
  const totalEmAberto = emAberto.reduce((sum, v) => sum + v.valorVenda, 0);
  const acima30 = emAberto.filter((v) => v.diasEmAberto > 30);

  function exportarFormas() {
    downloadCsv(
      `relatorio-pagamentos-${fileSuffix}.csv`,
      ["Forma de pagamento", "Tipo", "Pedidos", "Valor", "% do total"],
      formas.map((f) => [
        f.forma,
        paymentGroupLabel(f.grupo),
        f.pedidos,
        f.valorVenda,
        totalValor > 0 ? (f.valorVenda / totalValor) * 100 : 0,
      ]),
    );
  }

  function exportarAReceber() {
    downloadCsv(
      "vendas-a-receber.csv",
      ["Venda", "Data", "Cliente", "Forma de pagamento", "Status", "Valor", "Dias em aberto"],
      emAberto.map((v) => [v.id, formatDay(v.dia), v.cliente, v.formaPagamento, v.status, v.valorVenda, v.diasEmAberto]),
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
        <StatCard title="A receber (em aberto)" value={formatCurrency(totalEmAberto)} hint={`${emAberto.length} vendas · todo o histórico`} />
        <StatCard
          title="Em aberto há +30 dias"
          value={formatCurrency(acima30.reduce((sum, v) => sum + v.valorVenda, 0))}
          hint={`${acima30.length} vendas`}
        />
        <StatCard
          title="Forma mais usada"
          value={formas[0]?.forma ?? "—"}
          hint={formas[0] ? `${formatPercent(totalValor > 0 ? (formas[0].valorVenda / totalValor) * 100 : 0)} do valor no período` : undefined}
        />
      </div>

      <SectionHeader
        title={`Formas de pagamento · ${periodoLabel}`}
        hint="Valor da venda (com desconto, sem frete). O tipo de cada forma é definido em Parâmetros."
      >
        <ExportButton onClick={exportarFormas} />
      </SectionHeader>
      <div style={{ overflowX: "auto" }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={{ ...thStyle, textAlign: "left" }}>Forma de pagamento</th>
              <th style={thStyle}>Tipo</th>
              <th style={thStyle}>Pedidos</th>
              <th style={thStyle}>Valor</th>
              <th style={thStyle}>% do total</th>
            </tr>
          </thead>
          <tbody>
            {formas.length === 0 ? (
              <EmptyRow colSpan={5} />
            ) : (
              formas.map((f, index) => (
                <tr key={f.forma} style={rowStyle(index)}>
                  <td style={{ ...tdStyle, textAlign: "left", fontWeight: 700 }}>{f.forma}</td>
                  <td style={tdStyle}>{paymentGroupLabel(f.grupo)}</td>
                  <td style={tdStyle}>{f.pedidos}</td>
                  <td style={tdStyle}>
                    <DataBar value={f.valorVenda} max={maxValor} label={formatCurrency(f.valorVenda)} title={`${f.forma}: ${formatCurrency(f.valorVenda)}`} />
                  </td>
                  <td style={tdStyle}>{formatPercent(totalValor > 0 ? (f.valorVenda / totalValor) * 100 : 0)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div style={{ marginTop: 32 }}>
        <SectionHeader
          title="Vendas a receber em aberto"
          hint="Todas as vendas com forma de pagamento do tipo A receber, da mais antiga para a mais nova. Não depende do período escolhido."
        >
          <ExportButton onClick={exportarAReceber} />
        </SectionHeader>
        <AReceberTable
          rows={emAberto.map((v) => ({
            id: v.id,
            dia: v.dia,
            cliente: v.cliente,
            formaPagamento: v.formaPagamento,
            status: v.status,
            valor: v.valorVenda,
            diasEmAberto: v.diasEmAberto,
          }))}
          canEdit={canEdit}
          onConfirm={onConfirm}
        />
        {canEdit && (
          <p style={{ ...hintStyle, marginTop: 8 }}>
            Ao confirmar, você escolhe a forma de pagamento recebida e o novo status do pedido.
          </p>
        )}
      </div>
    </div>
  );
}
