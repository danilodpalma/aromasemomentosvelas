// pages/estoque-prontos.tsx
// Estoque → Produtos prontos: quanto há de cada modelo (disponível para feira)
// e o que falta produzir para encomendas (saldo negativo). Contagem ajusta o
// saldo; a primeira contagem inicia o controle (vendas novas passam a baixar).
import { Fragment, useEffect, useMemo, useState } from "react";
import { authFetch } from "../lib/apiClient";
import { COLORS } from "../styles/theme";
import { useAuth } from "../context";
import { situacaoDoSaldo, TIPOS_MOVIMENTO, type TipoMovimento } from "../lib/estoque";
import { DIAS_LEMBRETE_CONTAGEM, diasDesde } from "../lib/listaCompras";

type ModeloEstoque = {
  id: number;
  nome: string;
  ativo: boolean;
  tipoProduto: string | null;
  saldo: number;
  podeProduzir: number | null;
  limitante: string | null;
};

type Movimento = {
  id: number;
  data: string;
  quantidade: number;
  tipo: TipoMovimento;
  observacao: string | null;
  cliente: string | null;
  statusVenda: string | null;
};

async function lerErro(res: Response, padrao: string) {
  try {
    const data = await res.json();
    return typeof data?.error === "string" ? data.error : padrao;
  } catch {
    return padrao;
  }
}

const formatDia = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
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

const badge = (background: string, color: string): React.CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  padding: "4px 8px",
  borderRadius: 999,
  fontWeight: 700,
  whiteSpace: "nowrap",
  background,
  color,
});
const DISPONIVEL = badge("rgba(59, 130, 246, 0.10)", "#1d4ed8");
const A_PRODUZIR = badge("rgba(234, 179, 8, 0.15)", "#854d0e");
const ZERADO = badge("rgba(156, 163, 175, 0.18)", "#4b5563");

const smallButton = (background: string): React.CSSProperties => ({
  padding: "5px 8px",
  background,
  color: "white",
  border: "none",
  borderRadius: 6,
  cursor: "pointer",
});

function Interruptor({ ligado, onClick, rotulo }: { ligado: boolean; onClick: () => void; rotulo: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={rotulo}
      aria-pressed={ligado}
      style={{
        width: 46,
        height: 26,
        borderRadius: 13,
        border: "none",
        cursor: "pointer",
        background: ligado ? COLORS.success : "rgb(156, 163, 175)",
        position: "relative",
        padding: 0,
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 3,
          left: ligado ? 23 : 3,
          width: 20,
          height: 20,
          borderRadius: "50%",
          background: "white",
          transition: "left 0.2s ease",
        }}
      />
    </button>
  );
}

function StatCard({ titulo, valor, dica, cor }: { titulo: string; valor: string; dica: string; cor: string }) {
  return (
    <div style={{ ...cardStyle, padding: 18 }}>
      <p style={{ margin: 0, color: "#6b7280" }}>{titulo}</p>
      <p style={{ margin: "2px 0 0", fontSize: 12, color: COLORS.grayText }}>{dica}</p>
      <p style={{ margin: "8px 0 0", fontSize: 26, fontWeight: 700, color: cor }}>{valor}</p>
    </div>
  );
}

export default function EstoqueProntos() {
  const { canEdit } = useAuth();
  const [modelos, setModelos] = useState<ModeloEstoque[]>([]);
  const [inicio, setInicio] = useState<string | null>(null);
  const [controleInsumos, setControleInsumos] = useState(false);
  const [ultimaContagem, setUltimaContagem] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [mostrarAtivos, setMostrarAtivos] = useState(true);
  const [somenteComSaldo, setSomenteComSaldo] = useState(false);
  const [contando, setContando] = useState(false);
  const [contagem, setContagem] = useState<Record<number, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [historico, setHistorico] = useState<Record<number, Movimento[] | "carregando">>({});
  const [mensagem, setMensagem] = useState<{ texto: string; erro: boolean } | null>(null);

  async function carregar() {
    try {
      const res = await authFetch("/api/estoque-prontos");
      if (!res.ok) throw new Error(await lerErro(res, "Falha ao carregar o estoque."));
      const data = await res.json();
      setModelos(data.modelos ?? []);
      setInicio(data.inicio ?? null);
      setControleInsumos(Boolean(data.controleInsumos));
      setUltimaContagem(data.ultimaContagem ?? null);
    } catch (error) {
      setMensagem({ texto: error instanceof Error ? error.message : "Falha ao carregar.", erro: true });
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return modelos
      .filter((m) => m.ativo === mostrarAtivos)
      .filter((m) => !termo || m.nome.toLowerCase().includes(termo))
      .filter((m) => contando || !somenteComSaldo || m.saldo !== 0);
  }, [modelos, busca, mostrarAtivos, somenteComSaldo, contando]);

  const totais = modelos.reduce(
    (acc, m) => {
      const s = situacaoDoSaldo(m.saldo);
      acc.disponivel += s.disponivel;
      acc.aProduzir += s.aProduzir;
      if (s.aProduzir > 0) acc.modelosAProduzir += 1;
      if (s.disponivel > 0) acc.modelosDisponiveis += 1;
      return acc;
    },
    { disponivel: 0, aProduzir: 0, modelosAProduzir: 0, modelosDisponiveis: 0 },
  );

  function iniciarContagem() {
    setContagem(Object.fromEntries(modelos.map((m) => [m.id, String(m.saldo)])));
    setContando(true);
    setMensagem(null);
  }

  async function salvarContagem() {
    const linhas = modelos
      .filter((m) => contagem[m.id] !== undefined && contagem[m.id].trim() !== "")
      .map((m) => ({ modeloId: m.id, contado: Number(contagem[m.id]) }));
    if (linhas.some((l) => !Number.isInteger(l.contado))) {
      setMensagem({ texto: "Use números inteiros na contagem.", erro: true });
      return;
    }
    setSalvando(true);
    try {
      const res = await authFetch("/api/estoque-prontos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contagem: linhas }),
      });
      if (!res.ok) {
        setMensagem({ texto: await lerErro(res, "Não foi possível salvar a contagem."), erro: true });
        return;
      }
      const resultado = await res.json();
      setMensagem({
        texto: resultado.iniciou
          ? `Contagem inicial salva (${resultado.ajustes} modelo(s) ajustado(s)). A partir de agora, as vendas lançadas tiram do estoque.`
          : `Contagem salva: ${resultado.ajustes} modelo(s) ajustado(s).`,
        erro: false,
      });
      setContando(false);
      setHistorico({});
      await carregar();
    } finally {
      setSalvando(false);
    }
  }

  async function alternarHistorico(modeloId: number) {
    if (historico[modeloId]) {
      setHistorico((prev) => {
        const next = { ...prev };
        delete next[modeloId];
        return next;
      });
      return;
    }
    setHistorico((prev) => ({ ...prev, [modeloId]: "carregando" }));
    const res = await authFetch(`/api/estoque-prontos?modeloId=${modeloId}`);
    const data = res.ok ? await res.json() : { movimentos: [] };
    setHistorico((prev) => ({ ...prev, [modeloId]: data.movimentos ?? [] }));
  }

  return (
    <div>
      <h2>Produtos prontos</h2>
      <p>
        Quanto há de cada modelo para vender (feira) e o que falta produzir para encomendas. Entra com a
        Produção, sai com as vendas.
      </p>

      {mensagem && (
        <div
          style={{
            margin: "16px 0",
            padding: 14,
            background: mensagem.erro ? "#fef2f2" : COLORS.successBg,
            border: mensagem.erro ? "1px solid #fecaca" : "1px solid #a7f3d0",
            color: mensagem.erro ? COLORS.danger : undefined,
          }}
        >
          {mensagem.texto}
        </div>
      )}

      {!carregando && !inicio && (
        <div
          style={{
            margin: "16px 0",
            padding: 14,
            borderRadius: 10,
            background: "#fffbeb",
            border: "1px solid #fde68a",
            color: "#92400e",
          }}
        >
          <strong>O controle ainda não começou.</strong> Faça a <strong>contagem inicial</strong>: conte as unidades
          prontas de cada modelo e salve. Depois disso, cada venda lançada tira do estoque automaticamente (vendas
          antigas não mexem no estoque). Encomenda antiga ainda não produzida: desconte da contagem (pode ficar
          negativo = a produzir).
        </div>
      )}

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", marginTop: 16 }}>
        <StatCard
          titulo="Disponível"
          dica={`${totais.modelosDisponiveis} modelo(s) com estoque`}
          valor={`${totais.disponivel} un.`}
          cor="#1d4ed8"
        />
        <StatCard
          titulo="A produzir (encomendas)"
          dica={`${totais.modelosAProduzir} modelo(s) vendidos sem estoque`}
          valor={`${totais.aProduzir} un.`}
          cor="#b45309"
        />
        <StatCard
          titulo="Última contagem"
          dica={inicio ? `Controle desde ${formatDataHora(inicio)} · contar a cada ${DIAS_LEMBRETE_CONTAGEM}–30 dias` : "Faça a contagem inicial"}
          valor={ultimaContagem ? `há ${diasDesde(ultimaContagem)} dia(s)` : "—"}
          cor={(diasDesde(ultimaContagem) ?? 0) >= DIAS_LEMBRETE_CONTAGEM ? "#b45309" : COLORS.primaryDark}
        />
      </div>

      <div style={{ ...cardStyle, marginTop: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
          <div>
            <h3 style={{ marginBottom: 4 }}>{contando ? "Contagem de estoque" : "Estoque por modelo"}</h3>
            <div style={{ color: COLORS.grayText, fontSize: 14 }}>
              {contando
                ? "Digite quantas unidades prontas há de cada modelo. Só o que mudar vira ajuste."
                : `${filtrados.length} modelo(s)`}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {!contando && (
              <>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, cursor: "pointer" }}>
                  <input type="checkbox" checked={somenteComSaldo} onChange={(e) => setSomenteComSaldo(e.target.checked)} />
                  Só com estoque ou a produzir
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 6, color: "rgb(120, 53, 15)" }}>
                  <span>{mostrarAtivos ? "Ativos" : "Inativos"}</span>
                  <Interruptor
                    ligado={mostrarAtivos}
                    rotulo={mostrarAtivos ? "Filtro em ativos" : "Filtro em inativos"}
                    onClick={() => setMostrarAtivos((prev) => !prev)}
                  />
                </label>
              </>
            )}
            {canEdit &&
              (contando ? (
                <>
                  <button type="button" onClick={() => setContando(false)} style={{ ...smallButton(COLORS.cancelButtonBackground), padding: "8px 14px" }}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={salvando}
                    onClick={() => void salvarContagem()}
                    style={{ ...smallButton(salvando ? COLORS.gray : COLORS.success), padding: "8px 14px", fontWeight: 600 }}
                  >
                    {salvando ? "Salvando…" : inicio ? "Salvar contagem" : "Salvar contagem inicial"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={iniciarContagem}
                  style={{
                    padding: "8px 16px",
                    background: inicio ? COLORS.primary : COLORS.newButtonGradient,
                    color: "white",
                    border: "none",
                    borderRadius: 999,
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  {inicio ? "Fazer contagem" : "Fazer contagem inicial"}
                </button>
              ))}
          </div>
        </div>

        <input
          type="text"
          placeholder="Buscar modelo..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          style={{
            width: "100%",
            padding: 10,
            marginBottom: 16,
            border: "1px solid rgb(167, 117, 75)",
            borderRadius: 6,
            background: COLORS.white,
          }}
        />

        {carregando ? (
          <p>Carregando…</p>
        ) : filtrados.length === 0 ? (
          <p>Nenhum modelo encontrado.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
              <thead style={{ background: "rgba(255,255,255,0.35)" }}>
                <tr>
                  <th style={{ ...thStyle, textAlign: "left" }}>Modelo</th>
                  <th style={thStyle}>Tipo</th>
                  <th style={thStyle}>Disponível</th>
                  <th style={thStyle}>A produzir</th>
                  {controleInsumos && !contando && <th style={thStyle}>Dá para produzir</th>}
                  <th style={thStyle}>{contando ? "Contado agora" : "Histórico"}</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((m, index) => {
                  const s = situacaoDoSaldo(m.saldo);
                  const movimentos = historico[m.id];
                  return (
                    <Fragment key={m.id}>
                      <tr style={{ background: index % 2 === 0 ? COLORS.tableRowEven : COLORS.tableRowOdd }}>
                        <td style={{ ...tdStyle, textAlign: "left", fontWeight: 700 }}>{m.nome}</td>
                        <td style={tdStyle}>{m.tipoProduto ?? "—"}</td>
                        <td style={tdStyle}>
                          <span style={s.disponivel > 0 ? DISPONIVEL : ZERADO}>{s.disponivel}</span>
                        </td>
                        <td style={tdStyle}>
                          {s.aProduzir > 0 ? <span style={A_PRODUZIR}>⚠ {s.aProduzir}</span> : <span style={{ color: COLORS.grayText }}>—</span>}
                        </td>
                        {controleInsumos && !contando && (
                          <td style={tdStyle} title={m.limitante ? `Acaba primeiro: ${m.limitante}` : undefined}>
                            {m.podeProduzir == null ? (
                              "—"
                            ) : (
                              <span style={{ fontWeight: 700, color: m.podeProduzir === 0 ? "#b91c1c" : "#166534" }}>
                                {m.podeProduzir}
                              </span>
                            )}
                            {m.limitante && (
                              <div style={{ fontSize: 10.5, color: COLORS.grayText }}>limita: {m.limitante}</div>
                            )}
                          </td>
                        )}
                        <td style={tdStyle}>
                          {contando ? (
                            <input
                              type="number"
                              step={1}
                              aria-label={`Contagem de ${m.nome}`}
                              value={contagem[m.id] ?? ""}
                              onChange={(e) => setContagem((prev) => ({ ...prev, [m.id]: e.target.value }))}
                              style={{
                                width: 80,
                                padding: "4px 6px",
                                border: "1px solid rgb(167, 117, 75)",
                                borderRadius: 6,
                                textAlign: "right",
                                background: Number(contagem[m.id]) !== m.saldo ? "#fffbeb" : "#fff",
                              }}
                            />
                          ) : (
                            <button type="button" onClick={() => void alternarHistorico(m.id)} style={smallButton(COLORS.primary)}>
                              {movimentos ? "Esconder" : "Ver"}
                            </button>
                          )}
                        </td>
                      </tr>
                      {!contando && movimentos && (
                        <tr>
                          <td colSpan={controleInsumos ? 6 : 5} style={{ ...tdStyle, background: "rgb(252, 250, 246)", textAlign: "left" }}>
                            {movimentos === "carregando" ? (
                              "Carregando…"
                            ) : movimentos.length === 0 ? (
                              "Nenhuma entrada ou saída ainda."
                            ) : (
                              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                <tbody>
                                  {movimentos.map((mov) => (
                                    <tr key={mov.id} style={{ borderBottom: "1px solid rgba(167, 117, 75, 0.12)" }}>
                                      <td style={{ padding: 6, width: 90 }}>{formatDia(mov.data)}</td>
                                      <td style={{ padding: 6, width: 90, fontWeight: 600 }}>{TIPOS_MOVIMENTO[mov.tipo] ?? mov.tipo}</td>
                                      <td
                                        style={{
                                          padding: 6,
                                          width: 60,
                                          fontWeight: 700,
                                          textAlign: "right",
                                          color: mov.quantidade > 0 ? "#166534" : "#b91c1c",
                                        }}
                                      >
                                        {mov.quantidade > 0 ? `+${mov.quantidade}` : mov.quantidade}
                                      </td>
                                      <td style={{ padding: 6, color: COLORS.grayTextAlt }}>
                                        {mov.cliente ? `${mov.cliente}${mov.statusVenda ? ` · ${mov.statusVenda}` : ""}` : mov.observacao ?? ""}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
