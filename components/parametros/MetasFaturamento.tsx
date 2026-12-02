// components/parametros/MetasFaturamento.tsx
// Configurações → Parâmetros: meta de faturamento de cada mês + meta padrão
// (vale para os meses sem meta própria). Usada no Dashboard.
import { useEffect, useState } from "react";
import { authFetch } from "../../lib/apiClient";
import { COLORS } from "../../styles/theme";
import { formatCurrencyInput, parseCurrencyInput, sanitizeCurrencyInput } from "../../lib/currency";
import { META_PADRAO, type Metas } from "../../lib/metas";

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

const formatCurrency = (amount: number) =>
  amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const chaveMes = (ano: number, indice: number) => `${ano}-${String(indice + 1).padStart(2, "0")}`;

export default function MetasFaturamento({
  canEdit,
  onMensagem,
}: {
  canEdit: boolean;
  onMensagem: (texto: string) => void;
}) {
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(anoAtual);
  const [salvas, setSalvas] = useState<Metas>({});
  // Texto digitado por chave ("AAAA-MM" ou "padrao"); ausente = valor salvo.
  const [rascunho, setRascunho] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    authFetch("/api/metas")
      .then(async (res) => {
        const data = await res.json();
        if (res.ok && data && typeof data === "object") setSalvas(data);
      })
      .catch((error) => console.error("Falha ao carregar metas:", error));
  }, []);

  const textoDe = (chave: string) =>
    rascunho[chave] ?? (salvas[chave] ? formatCurrencyInput(salvas[chave], 2) : "");

  const padrao = parseCurrencyInput(textoDe(META_PADRAO));
  const alterado = Object.keys(rascunho).length > 0;

  const totalAno = MESES.reduce((soma, _, i) => {
    const valor = parseCurrencyInput(textoDe(chaveMes(ano, i)));
    return soma + (valor > 0 ? valor : padrao);
  }, 0);

  async function salvar() {
    setSalvando(true);
    try {
      const metas = Object.fromEntries(
        Object.entries(rascunho).map(([chave, texto]) => [chave, parseCurrencyInput(texto)]),
      );
      const res = await authFetch("/api/metas", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ metas }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return onMensagem(data?.error || "Erro ao salvar as metas.");
      setSalvas(data);
      setRascunho({});
      onMensagem("Metas de faturamento salvas.");
    } finally {
      setSalvando(false);
    }
  }

  const campo = (chave: string, placeholder: string, largura: number | string = "100%") => (
    <input
      inputMode="decimal"
      disabled={!canEdit}
      value={textoDe(chave)}
      placeholder={placeholder}
      onChange={(e) =>
        setRascunho((prev) => ({ ...prev, [chave]: sanitizeCurrencyInput(e.target.value, 2) }))
      }
      onBlur={() =>
        setRascunho((prev) =>
          chave in prev && prev[chave]
            ? { ...prev, [chave]: formatCurrencyInput(prev[chave], 2) }
            : prev,
        )
      }
      style={{
        width: largura,
        padding: "6px 8px",
        border: "1px solid rgb(166, 116, 71)",
        borderRadius: 8,
        textAlign: "right",
        background: canEdit ? "#fff" : COLORS.grayLight,
        boxSizing: "border-box",
      }}
    />
  );

  return (
    <div
      style={{
        background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
        padding: 18,
        borderRadius: 14,
        boxShadow: COLORS.cardShadow,
        border: COLORS.cardBorder,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 12,
        }}
      >
        <div>
          <h3 style={{ margin: "0 0 4px", color: COLORS.primaryDark }}>Metas de faturamento</h3>
          <p style={{ margin: 0, color: COLORS.grayText, fontSize: 12 }}>
            Meta de cada mês para o Dashboard (faturamento líquido). Mês em branco usa a meta padrão.
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button type="button" onClick={() => setAno((a) => a - 1)} style={navStyle} aria-label="Ano anterior">
            ‹
          </button>
          <strong style={{ minWidth: 48, textAlign: "center", color: COLORS.primaryDark }}>{ano}</strong>
          <button type="button" onClick={() => setAno((a) => a + 1)} style={navStyle} aria-label="Próximo ano">
            ›
          </button>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          padding: "10px 12px",
          borderRadius: 10,
          background: "rgba(255,255,255,0.7)",
          border: "1px solid rgba(166, 116, 71, 0.18)",
          marginBottom: 12,
        }}
      >
        <span style={{ fontWeight: 600, color: COLORS.primaryDark }}>
          Meta padrão (todo mês sem meta própria)
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <strong>R$</strong>
          {campo(META_PADRAO, "0,00", 130)}
        </span>
      </div>

      <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
        {MESES.map((nome, i) => {
          const chave = chaveMes(ano, i);
          const usaPadrao = !(parseCurrencyInput(textoDe(chave)) > 0);
          return (
            <label
              key={chave}
              style={{
                display: "grid",
                gap: 4,
                padding: "8px 10px",
                borderRadius: 10,
                background: "rgba(247, 232, 215, 0.75)",
                border: "1px solid rgba(166, 116, 71, 0.18)",
                fontWeight: 600,
                color: COLORS.primaryDark,
                fontSize: 13,
              }}
            >
              {nome}/{ano}
              {campo(chave, padrao > 0 ? formatCurrencyInput(padrao, 2) : "0,00")}
              <span style={{ fontSize: 11, fontWeight: 400, color: COLORS.grayText }}>
                {usaPadrao ? (padrao > 0 ? "usando a padrão" : "sem meta") : "meta do mês"}
              </span>
            </label>
          );
        })}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          marginTop: 12,
        }}
      >
        <span style={{ color: COLORS.primaryDark }}>
          Meta do ano {ano}: <strong>{formatCurrency(totalAno)}</strong>
        </span>
        {canEdit && (
          <button
            type="button"
            onClick={salvar}
            disabled={!alterado || salvando}
            style={{
              padding: "8px 14px",
              color: "white",
              border: "none",
              borderRadius: 6,
              cursor: alterado && !salvando ? "pointer" : "not-allowed",
              background: alterado && !salvando ? COLORS.primary : COLORS.gray,
              fontWeight: 600,
            }}
          >
            {salvando ? "Salvando…" : "Salvar metas"}
          </button>
        )}
      </div>
    </div>
  );
}

const navStyle: React.CSSProperties = {
  width: 30,
  height: 30,
  borderRadius: 999,
  border: "1px solid rgb(166, 116, 71)",
  background: "#fff",
  color: COLORS.primaryDark,
  fontWeight: 700,
  fontSize: 16,
  cursor: "pointer",
  lineHeight: 1,
};
