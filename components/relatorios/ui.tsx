// components/relatorios/ui.tsx
// Peças visuais compartilhadas pelas abas de Vendas → Relatórios.
import { COLORS } from "../../styles/theme";

export const formatCurrency = (amount: number) =>
  amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const formatPercent = (value: number) =>
  `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export const formatNumber = (value: number) => value.toLocaleString("pt-BR");

export const cardStyle: React.CSSProperties = {
  background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
  padding: 18,
  borderRadius: 14,
  border: COLORS.cardBorder,
  boxShadow: COLORS.cardShadow,
};

export const inputStyle: React.CSSProperties = {
  padding: "8px 10px",
  border: "1px solid rgb(167, 117, 75)",
  borderRadius: 6,
  background: COLORS.white,
};

export const labelStyle: React.CSSProperties = {
  display: "grid",
  gap: 6,
  fontWeight: 600,
};

export const hintStyle: React.CSSProperties = {
  color: COLORS.grayText,
  fontSize: 12,
  fontWeight: 400,
};

export const tableStyle: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: 12,
  background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
  borderRadius: 14,
  overflow: "hidden",
  boxShadow: COLORS.cardShadow,
};

export const thStyle: React.CSSProperties = {
  padding: "10px 8px",
  textAlign: "center",
  background: "rgba(255,255,255,0.35)",
  whiteSpace: "nowrap",
};

export const tdStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderTop: "1px solid rgb(167, 117, 75)",
  textAlign: "center",
  verticalAlign: "middle",
};

export const rowStyle = (index: number): React.CSSProperties => ({
  background: index % 2 === 0 ? COLORS.tableRowEven : COLORS.tableRowOdd,
});

const badgeBase: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "4px 8px",
  borderRadius: 999,
  fontWeight: 700,
  lineHeight: 1.2,
  whiteSpace: "nowrap",
};

export const qtyBadgeStyle: React.CSSProperties = {
  ...badgeBase,
  minWidth: 32,
  background: "rgba(167, 117, 75, 0.12)",
  color: "#5b3a22",
};

export const totalBadgeStyle: React.CSSProperties = {
  ...badgeBase,
  padding: "4px 10px",
  background: "rgba(34, 197, 94, 0.12)",
  color: "#166534",
  fontWeight: 800,
};

export const warningBadgeStyle: React.CSSProperties = {
  ...badgeBase,
  background: "rgba(234, 179, 8, 0.15)",
  color: "#854d0e",
};

export const buttonStyle: React.CSSProperties = {
  padding: "8px 14px",
  borderRadius: 999,
  border: "1px solid rgb(167, 117, 75)",
  background: COLORS.white,
  color: COLORS.primaryDark,
  fontWeight: 600,
  cursor: "pointer",
  whiteSpace: "nowrap",
};

/** Título de uma seção com descrição e ações à direita (ex: exportar). */
export function SectionHeader({
  title,
  hint,
  children,
}: {
  title: React.ReactNode;
  hint?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "end",
        gap: 12,
        flexWrap: "wrap",
        marginBottom: 10,
      }}
    >
      <div>
        <h3 style={{ margin: 0, color: COLORS.primaryDark }}>{title}</h3>
        {hint && <p style={{ margin: "4px 0 0", ...hintStyle }}>{hint}</p>}
      </div>
      {children && (
        <div
          className="no-print"
          style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function ExportButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={buttonStyle}>
      Exportar CSV
    </button>
  );
}

/** Linha de "nenhum dado" para tabelas vazias. */
export function EmptyRow({ colSpan, children }: { colSpan: number; children?: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} style={{ ...tdStyle, padding: 16, background: COLORS.tableRowEven }}>
        {children ?? "Nenhuma venda no período."}
      </td>
    </tr>
  );
}

/**
 * Barra horizontal proporcional (uma série, cor da marca). O número fica ao
 * lado, em cor de texto; o título da barra funciona como dica ao passar o mouse.
 */
export function DataBar({
  value,
  max,
  label,
  title,
}: {
  value: number;
  max: number;
  label: React.ReactNode;
  title?: string;
}) {
  const percent = max > 0 ? Math.max((value / max) * 100, value > 0 ? 1.5 : 0) : 0;
  return (
    <div
      title={title}
      style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 160 }}
    >
      <div
        style={{
          flex: 1,
          height: 10,
          background: "rgba(167, 117, 75, 0.10)",
          borderRadius: 4,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${percent}%`,
            height: "100%",
            background: COLORS.buttonGradientFrom,
            borderRadius: "0 4px 4px 0",
          }}
        />
      </div>
      <span style={{ minWidth: 70, textAlign: "right", fontWeight: 600, color: COLORS.primaryDark }}>
        {label}
      </span>
    </div>
  );
}

/** Variação com seta e sinal (não depende só da cor). */
export function Delta({ value }: { value: number | null }) {
  if (value === null) {
    return <span style={{ ...badgeBase, background: "rgba(59,130,246,0.10)", color: "#1d4ed8" }}>novo</span>;
  }
  if (Math.abs(value) < 0.05) {
    return <span style={{ ...badgeBase, background: COLORS.grayLight, color: COLORS.grayTextAlt }}>= 0%</span>;
  }
  const up = value > 0;
  return (
    <span
      style={{
        ...badgeBase,
        background: up ? "rgba(34, 197, 94, 0.12)" : "rgba(220, 38, 38, 0.12)",
        color: up ? "#166534" : "#b91c1c",
      }}
    >
      {up ? "▲ +" : "▼ "}
      {formatPercent(value)}
    </span>
  );
}

/** Cartão de indicador simples (número em destaque). */
export function StatCard({
  title,
  value,
  hint,
}: {
  title: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
}) {
  return (
    <div style={{ ...cardStyle, padding: 16 }}>
      <p style={{ margin: 0, color: COLORS.grayText }}>{title}</p>
      <div style={{ marginTop: 6, fontSize: 22, fontWeight: 700, color: COLORS.primaryDark }}>
        {value}
      </div>
      {hint && <div style={{ marginTop: 4, ...hintStyle }}>{hint}</div>}
    </div>
  );
}
