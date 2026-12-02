// components/vendas/ConfirmarPagamento.tsx
// Lista de vendas a receber com o botão "Confirmar pagamento" e a janela que
// pede a forma de pagamento (só tipo Recebido) e o novo status do pedido.
// Usada em Vendas → Relatórios (aba Pagamentos) e no Dashboard.
import { useEffect, useState } from "react";
import { authFetch } from "../../lib/apiClient";
import { getPaymentGroup, isCanceledStatus } from "../../lib/vendas";
import { COLORS } from "../../styles/theme";

export type AReceberRow = {
  id: number;
  /** "AAAA-MM-DD" */
  dia: string;
  cliente: string;
  formaPagamento: string;
  status: string;
  valor: number;
  diasEmAberto: number;
};

type Param = { name: string; paymentGroup?: string | null };

const formatCurrency = (amount: number) =>
  amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function formatDay(day: string) {
  const [year, month, date] = day.split("-");
  return `${date}/${month}/${year}`;
}

const thStyle: React.CSSProperties = {
  padding: "10px 8px",
  textAlign: "center",
  background: "rgba(255,255,255,0.35)",
  whiteSpace: "nowrap",
};

const tdStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderTop: "1px solid rgb(167, 117, 75)",
  textAlign: "center",
  verticalAlign: "middle",
};

const badge: React.CSSProperties = {
  display: "inline-flex",
  padding: "4px 8px",
  borderRadius: 999,
  fontWeight: 700,
  whiteSpace: "nowrap",
};

/** Atraso com texto e cor (não depende só da cor). */
function idadeStyle(dias: number): React.CSSProperties {
  if (dias > 60) return { ...badge, background: "rgba(220, 38, 38, 0.12)", color: "#b91c1c" };
  if (dias > 30) return { ...badge, background: "rgba(234, 179, 8, 0.15)", color: "#854d0e" };
  return { ...badge, background: "rgba(167, 117, 75, 0.12)", color: "#5b3a22" };
}

const confirmButtonStyle: React.CSSProperties = {
  padding: "6px 12px",
  borderRadius: 999,
  border: "none",
  background: COLORS.newButtonGradient,
  color: COLORS.white,
  fontWeight: 700,
  cursor: "pointer",
  whiteSpace: "nowrap",
};

export function AReceberTable({
  rows,
  canEdit,
  onConfirm,
  emptyText = "Nada a receber. 🎉",
}: {
  rows: AReceberRow[];
  canEdit: boolean;
  onConfirm: (row: AReceberRow) => void;
  emptyText?: string;
}) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          fontSize: 12,
          background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
          borderRadius: 14,
          overflow: "hidden",
          boxShadow: COLORS.cardShadow,
        }}
      >
        <thead>
          <tr>
            <th style={thStyle}>Data</th>
            <th style={{ ...thStyle, textAlign: "left" }}>Cliente</th>
            <th style={thStyle}>Forma</th>
            <th style={thStyle}>Status</th>
            <th style={thStyle}>Valor</th>
            <th style={thStyle}>Em aberto há</th>
            {canEdit && <th style={thStyle} className="no-print"></th>}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={canEdit ? 7 : 6} style={{ ...tdStyle, padding: 16, background: COLORS.tableRowEven }}>
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr
                key={row.id}
                style={{ background: index % 2 === 0 ? COLORS.tableRowEven : COLORS.tableRowOdd }}
              >
                <td style={tdStyle}>{formatDay(row.dia)}</td>
                <td style={{ ...tdStyle, textAlign: "left", fontWeight: 700 }}>{row.cliente}</td>
                <td style={tdStyle}>{row.formaPagamento}</td>
                <td style={tdStyle}>{row.status}</td>
                <td style={{ ...tdStyle, fontWeight: 700 }}>{formatCurrency(row.valor)}</td>
                <td style={tdStyle}>
                  <span style={idadeStyle(row.diasEmAberto)}>
                    {row.diasEmAberto} {row.diasEmAberto === 1 ? "dia" : "dias"}
                  </span>
                </td>
                {canEdit && (
                  <td style={tdStyle} className="no-print">
                    <button type="button" style={confirmButtonStyle} onClick={() => onConfirm(row)}>
                      ✓ Confirmar pagamento
                    </button>
                  </td>
                )}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

const fieldStyle: React.CSSProperties = {
  padding: "8px 10px",
  border: "1px solid rgb(167, 117, 75)",
  borderRadius: 6,
  background: COLORS.white,
  width: "100%",
};

/**
 * Janela de confirmação. Ao confirmar, chama a API e devolve a venda
 * atualizada em `onConfirmed`.
 */
export function ConfirmarPagamentoModal<T = unknown>({
  row,
  paymentMethods,
  saleStatuses,
  onClose,
  onConfirmed,
}: {
  row: AReceberRow;
  paymentMethods: Param[];
  saleStatuses: Param[];
  onClose: () => void;
  onConfirmed: (venda: T) => void;
}) {
  const formasRecebido = paymentMethods.filter(
    (method) => getPaymentGroup(method.name, paymentMethods) === "recebido",
  );
  const statusOptions = Array.from(
    new Set([row.status, ...saleStatuses.map((status) => status.name)].filter(Boolean)),
  ).filter((name) => !isCanceledStatus(name));

  const [forma, setForma] = useState(formasRecebido[0]?.name ?? "");
  const [status, setStatus] = useState(row.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onClose();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose, saving]);

  async function confirmar(event: React.FormEvent) {
    event.preventDefault();
    if (!forma || !status) return;
    setSaving(true);
    setError("");
    try {
      const response = await authFetch("/api/vendas/pagamento", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, formaPagamento: forma, status }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || "Não foi possível confirmar o pagamento.");
      }
      onConfirmed(data as T);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível confirmar o pagamento.");
      setSaving(false);
    }
  }

  return (
    <div
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(40, 24, 10, 0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        zIndex: 1000,
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmar-pagamento-titulo"
        onSubmit={confirmar}
        style={{
          width: "100%",
          maxWidth: 420,
          background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
          border: COLORS.cardBorder,
          borderRadius: 16,
          boxShadow: COLORS.cardShadowLarge,
          padding: 22,
          display: "grid",
          gap: 14,
          color: COLORS.primaryDark,
        }}
      >
        <h3 id="confirmar-pagamento-titulo" style={{ margin: 0 }}>
          Confirmar pagamento
        </h3>
        <div style={{ background: "rgba(255,255,255,0.6)", borderRadius: 10, padding: 12, lineHeight: 1.6 }}>
          <div>
            <strong>{row.cliente}</strong> · venda de {formatDay(row.dia)}
          </div>
          <div>
            Valor: <strong>{formatCurrency(row.valor)}</strong>
          </div>
          <div style={{ color: COLORS.grayText, fontSize: 13 }}>
            Hoje: {row.formaPagamento} · {row.status}
          </div>
        </div>

        {formasRecebido.length === 0 ? (
          <p style={{ margin: 0, color: COLORS.danger }}>
            Nenhuma forma de pagamento do tipo Recebido cadastrada. Cadastre em
            Parâmetros → Formas de pagamento.
          </p>
        ) : (
          <label style={{ display: "grid", gap: 6, fontWeight: 600 }}>
            Forma de pagamento recebida
            <select value={forma} onChange={(e) => setForma(e.target.value)} style={fieldStyle} autoFocus>
              {formasRecebido.map((method) => (
                <option key={method.name} value={method.name}>
                  {method.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label style={{ display: "grid", gap: 6, fontWeight: 600 }}>
          Status do pedido
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={fieldStyle}>
            {statusOptions.map((name) => (
              <option key={name} value={name}>
                {name}
                {name === row.status ? " (atual)" : ""}
              </option>
            ))}
          </select>
        </label>

        {error && <p style={{ margin: 0, color: COLORS.danger }}>{error}</p>}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            style={{
              padding: "8px 16px",
              borderRadius: 999,
              border: "1px solid rgb(167, 117, 75)",
              background: COLORS.white,
              color: COLORS.primaryDark,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || !forma || !status}
            style={{
              ...confirmButtonStyle,
              padding: "8px 18px",
              opacity: saving || !forma ? 0.6 : 1,
            }}
          >
            {saving ? "Salvando…" : "✓ Confirmar"}
          </button>
        </div>
      </form>
    </div>
  );
}
