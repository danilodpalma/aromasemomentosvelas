// pages/exclusoes.tsx
// Configurações → Exclusões (só administradores): tudo o que foi excluído,
// com o motivo, quem excluiu, quando e a cópia dos dados.
import { Fragment, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { authFetch } from "../lib/apiClient";
import { COLORS } from "../styles/theme";
import { useAuth } from "../context";
import { ENTIDADES } from "../lib/exclusoes";

type Exclusao = {
  id: number;
  entidade: string;
  registroId: number | null;
  descricao: string;
  motivo: string;
  dados: unknown;
  usuarioEmail: string | null;
  usuarioNome: string | null;
  createdAt: string;
};

const PERIODOS = [
  { valor: "30", rotulo: "Últimos 30 dias" },
  { valor: "90", rotulo: "Últimos 90 dias" },
  { valor: "365", rotulo: "Último ano" },
  { valor: "", rotulo: "Tudo" },
];

const formatDataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const cardStyle: React.CSSProperties = {
  background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
  padding: 20,
  borderRadius: 16,
  boxShadow: COLORS.cardShadow,
  border: COLORS.cardBorder,
  minWidth: 0,
};

const thStyle: React.CSSProperties = { padding: "10px 8px", textAlign: "center", whiteSpace: "nowrap" };
const tdStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderTop: "1px solid rgb(167, 117, 75)",
  textAlign: "center",
  verticalAlign: "middle",
};
const selectStyle: React.CSSProperties = {
  padding: "8px 10px",
  border: "1px solid rgb(167, 117, 75)",
  borderRadius: 6,
  background: COLORS.white,
};

export default function Exclusoes() {
  const router = useRouter();
  const { isAuthenticated, isAdmin, isLoading } = useAuth();
  const [exclusoes, setExclusoes] = useState<Exclusao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [entidade, setEntidade] = useState("");
  const [dias, setDias] = useState("90");
  const [busca, setBusca] = useState("");
  const [abertos, setAbertos] = useState<Set<number>>(new Set());
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!isLoading && (!isAuthenticated || !isAdmin)) router.push("/dashboard");
  }, [isLoading, isAuthenticated, isAdmin, router]);

  useEffect(() => {
    if (!isAuthenticated || !isAdmin) return;
    setCarregando(true);
    const params = new URLSearchParams();
    if (entidade) params.set("entidade", entidade);
    if (dias) params.set("dias", dias);
    authFetch(`/api/exclusoes?${params.toString()}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Falha ao carregar as exclusões.");
        setExclusoes(Array.isArray(data) ? data : []);
        setErro("");
      })
      .catch((e) => setErro(e instanceof Error ? e.message : "Falha ao carregar."))
      .finally(() => setCarregando(false));
  }, [isAuthenticated, isAdmin, entidade, dias]);

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return exclusoes;
    return exclusoes.filter((e) =>
      [e.descricao, e.motivo, e.usuarioNome, e.usuarioEmail].some((t) => (t ?? "").toLowerCase().includes(termo)),
    );
  }, [exclusoes, busca]);

  function alternar(id: number) {
    setAbertos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (isLoading || !isAuthenticated || !isAdmin) return null;

  return (
    <div>
      <h2>Exclusões</h2>
      <p>
        Tudo o que foi excluído no sistema, com o motivo, quem excluiu e quando. Em “Ver dados” fica a cópia do que
        foi apagado, para consultar ou recriar se foi engano.
      </p>

      {erro && (
        <div style={{ margin: "16px 0", padding: 14, background: "#fef2f2", border: "1px solid #fecaca", color: COLORS.danger }}>
          {erro}
        </div>
      )}

      <div style={{ ...cardStyle, marginTop: 20 }}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end", marginBottom: 16 }}>
          <label style={{ display: "grid", gap: 6, fontWeight: 600, flex: "1 1 260px" }}>
            Buscar
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="O que foi excluído, motivo ou quem excluiu"
              style={selectStyle}
            />
          </label>
          <label style={{ display: "grid", gap: 6, fontWeight: 600 }}>
            Tipo
            <select value={entidade} onChange={(e) => setEntidade(e.target.value)} style={selectStyle}>
              <option value="">Todos</option>
              {Object.entries(ENTIDADES).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: "grid", gap: 6, fontWeight: 600 }}>
            Período
            <select value={dias} onChange={(e) => setDias(e.target.value)} style={selectStyle}>
              {PERIODOS.map((p) => (
                <option key={p.valor} value={p.valor}>
                  {p.rotulo}
                </option>
              ))}
            </select>
          </label>
          <span style={{ color: COLORS.grayText, fontSize: 13, paddingBottom: 8 }}>{filtradas.length} exclusão(ões)</span>
        </div>

        {carregando ? (
          <p>Carregando…</p>
        ) : filtradas.length === 0 ? (
          <p>Nenhuma exclusão no período.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
              <thead style={{ background: "rgba(255,255,255,0.35)" }}>
                <tr>
                  <th style={thStyle}>Quando</th>
                  <th style={thStyle}>Tipo</th>
                  <th style={thStyle}>O que foi excluído</th>
                  <th style={thStyle}>Motivo</th>
                  <th style={thStyle}>Quem</th>
                  <th style={thStyle}>Dados</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.map((e, index) => (
                  <Fragment key={e.id}>
                    <tr style={{ background: index % 2 === 0 ? COLORS.tableRowEven : COLORS.tableRowOdd }}>
                      <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{formatDataHora(e.createdAt)}</td>
                      <td style={tdStyle}>{ENTIDADES[e.entidade] ?? e.entidade}</td>
                      <td style={{ ...tdStyle, fontWeight: 700 }}>{e.descricao}</td>
                      <td style={tdStyle}>{e.motivo}</td>
                      <td style={tdStyle} title={e.usuarioEmail ?? undefined}>
                        {e.usuarioNome ?? e.usuarioEmail ?? "—"}
                      </td>
                      <td style={tdStyle}>
                        <button
                          type="button"
                          onClick={() => alternar(e.id)}
                          style={{
                            padding: "5px 8px",
                            background: COLORS.primary,
                            color: "white",
                            border: "none",
                            borderRadius: 6,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {abertos.has(e.id) ? "Esconder" : "Ver dados"}
                        </button>
                      </td>
                    </tr>
                    {abertos.has(e.id) && (
                      <tr>
                        <td colSpan={6} style={{ ...tdStyle, background: "rgb(252, 250, 246)", textAlign: "left" }}>
                          <pre
                            style={{
                              margin: 0,
                              maxHeight: 320,
                              overflow: "auto",
                              fontSize: 11.5,
                              whiteSpace: "pre-wrap",
                              wordBreak: "break-word",
                            }}
                          >
                            {JSON.stringify(e.dados, null, 2)}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
