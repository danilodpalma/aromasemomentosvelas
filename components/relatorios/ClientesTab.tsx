// components/relatorios/ClientesTab.tsx
import { useState } from "react";
import {
  clientesSemComprar,
  downloadCsv,
  formatDay,
  resumoClientes,
  VendaLinha,
} from "../../lib/relatorios";
import {
  DataBar,
  EmptyRow,
  ExportButton,
  formatCurrency,
  formatNumber,
  inputStyle,
  labelStyle,
  qtyBadgeStyle,
  rowStyle,
  SectionHeader,
  StatCard,
  tableStyle,
  tdStyle,
  thStyle,
  warningBadgeStyle,
} from "./ui";

type Ordem = "faturamento" | "pedidos" | "unidades";

export default function ClientesTab({
  vendas,
  todasVendas,
  periodoLabel,
  fileSuffix,
}: {
  /** Vendas do período (já filtradas pela situação). */
  vendas: VendaLinha[];
  /** Todas as vendas do histórico, para "sem comprar há X dias". */
  todasVendas: VendaLinha[];
  periodoLabel: string;
  fileSuffix: string;
}) {
  const [ordem, setOrdem] = useState<Ordem>("faturamento");
  const [diasSemComprar, setDiasSemComprar] = useState(60);

  const clientes = resumoClientes(vendas).sort(
    (a, b) => b[ordem] - a[ordem] || b.faturamento - a.faturamento,
  );
  const maxValor = Math.max(0, ...clientes.map((c) => c[ordem]));
  const totalFaturamento = clientes.reduce((sum, c) => sum + c.faturamento, 0);
  const recorrentes = clientes.filter((c) => c.pedidos > 1).length;
  const inativos = clientesSemComprar(todasVendas, diasSemComprar);

  const formatMetric = (value: number) =>
    ordem === "faturamento" ? formatCurrency(value) : formatNumber(value);

  function exportarRanking() {
    downloadCsv(
      `relatorio-clientes-${fileSuffix}.csv`,
      ["Posição", "Cliente", "Pedidos", "Unidades", "Faturamento", "Ticket médio", "Primeira compra", "Última compra"],
      clientes.map((c, index) => [
        index + 1,
        c.cliente,
        c.pedidos,
        c.unidades,
        c.faturamento,
        c.ticketMedio,
        formatDay(c.primeiraCompra),
        formatDay(c.ultimaCompra),
      ]),
    );
  }

  function exportarInativos() {
    downloadCsv(
      `clientes-sem-comprar-${diasSemComprar}-dias.csv`,
      ["Cliente", "Última compra", "Dias sem comprar", "Pedidos (histórico)", "Faturamento (histórico)"],
      inativos.map((c) => [
        c.cliente,
        formatDay(c.ultimaCompra),
        c.diasSemComprar,
        c.pedidos,
        c.faturamento,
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
        <StatCard title="Clientes no período" value={formatNumber(clientes.length)} />
        <StatCard
          title="Compraram mais de uma vez"
          value={formatNumber(recorrentes)}
          hint={clientes.length > 0 ? `${Math.round((recorrentes / clientes.length) * 100)}% dos clientes` : undefined}
        />
        <StatCard
          title="Faturamento médio por cliente"
          value={formatCurrency(clientes.length > 0 ? totalFaturamento / clientes.length : 0)}
        />
        <StatCard title={`Sem comprar há +${diasSemComprar} dias`} value={formatNumber(inativos.length)} />
      </div>

      <SectionHeader
        title={`Ranking de clientes · ${periodoLabel}`}
        hint="Nomes iguais com maiúsculas, acentos ou espaços diferentes são somados juntos."
      >
        <label style={labelStyle}>
          Ordenar por
          <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} style={inputStyle}>
            <option value="faturamento">Faturamento</option>
            <option value="pedidos">Pedidos</option>
            <option value="unidades">Unidades</option>
          </select>
        </label>
        <ExportButton onClick={exportarRanking} />
      </SectionHeader>

      <div style={{ overflowX: "auto" }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>#</th>
              <th style={{ ...thStyle, textAlign: "left" }}>Cliente</th>
              <th style={thStyle}>
                {ordem === "faturamento" ? "Faturamento" : ordem === "pedidos" ? "Pedidos" : "Unidades"}
              </th>
              <th style={thStyle}>Pedidos</th>
              <th style={thStyle}>Unidades</th>
              <th style={thStyle}>Faturamento</th>
              <th style={thStyle}>Ticket médio</th>
              <th style={thStyle}>Última compra</th>
            </tr>
          </thead>
          <tbody>
            {clientes.length === 0 ? (
              <EmptyRow colSpan={8} />
            ) : (
              clientes.map((c, index) => (
                <tr key={c.cliente + index} style={rowStyle(index)}>
                  <td style={{ ...tdStyle, fontWeight: 700 }}>{index + 1}º</td>
                  <td style={{ ...tdStyle, textAlign: "left", fontWeight: 700 }}>{c.cliente}</td>
                  <td style={tdStyle}>
                    <DataBar
                      value={c[ordem]}
                      max={maxValor}
                      label={formatMetric(c[ordem])}
                      title={`${c.cliente}: ${formatMetric(c[ordem])}`}
                    />
                  </td>
                  <td style={tdStyle}>{c.pedidos}</td>
                  <td style={tdStyle}>
                    <span style={qtyBadgeStyle}>{formatNumber(c.unidades)}</span>
                  </td>
                  <td style={tdStyle}>{formatCurrency(c.faturamento)}</td>
                  <td style={tdStyle}>{formatCurrency(c.ticketMedio)}</td>
                  <td style={tdStyle}>{formatDay(c.ultimaCompra)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div style={{ marginTop: 32 }}>
        <SectionHeader
          title="Clientes para chamar de volta"
          hint="Última compra (em todo o histórico) há mais dias que o informado. Não depende do período escolhido."
        >
          <label style={labelStyle}>
            Sem comprar há mais de
            <select
              value={diasSemComprar}
              onChange={(e) => setDiasSemComprar(Number(e.target.value))}
              style={inputStyle}
            >
              {[30, 60, 90, 120, 180, 365].map((dias) => (
                <option key={dias} value={dias}>
                  {dias} dias
                </option>
              ))}
            </select>
          </label>
          <ExportButton onClick={exportarInativos} />
        </SectionHeader>

        <div style={{ overflowX: "auto" }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={{ ...thStyle, textAlign: "left" }}>Cliente</th>
                <th style={thStyle}>Última compra</th>
                <th style={thStyle}>Dias sem comprar</th>
                <th style={thStyle}>Pedidos (histórico)</th>
                <th style={thStyle}>Faturamento (histórico)</th>
              </tr>
            </thead>
            <tbody>
              {inativos.length === 0 ? (
                <EmptyRow colSpan={5}>Nenhum cliente nessa situação.</EmptyRow>
              ) : (
                inativos.map((c, index) => (
                  <tr key={c.cliente + index} style={rowStyle(index)}>
                    <td style={{ ...tdStyle, textAlign: "left", fontWeight: 700 }}>{c.cliente}</td>
                    <td style={tdStyle}>{formatDay(c.ultimaCompra)}</td>
                    <td style={tdStyle}>
                      <span style={warningBadgeStyle}>{c.diasSemComprar} dias</span>
                    </td>
                    <td style={tdStyle}>{c.pedidos}</td>
                    <td style={tdStyle}>{formatCurrency(c.faturamento)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
