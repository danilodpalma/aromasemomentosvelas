// pages/estoque.tsx
// Estoque → Saldo de insumos: quanto há de cada insumo (soma de compras,
// produções concluídas e contagens), estoque mínimo e alertas. A contagem
// inicial liga a baixa automática dos insumos ao concluir produções.
import { Fragment, useEffect, useMemo, useState } from "react";
import { authFetch } from "../lib/apiClient";
import { COLORS } from "../styles/theme";
import { useAuth } from "../context";
import { formatarQuantidade } from "../lib/estoque";
import { DIAS_LEMBRETE_CONTAGEM, diasDesde } from "../lib/listaCompras";
import {
  CONTROLES,
  ehControlado,
  situacaoInsumo,
  TIPOS_MOVIMENTO_INSUMO,
  type ControleInsumo,
  type SituacaoInsumo,
  type TipoMovimentoInsumo,
} from "../lib/estoqueInsumos";

type Insumo = {
  id: number;
  name: string;
  unit: string | null;
  active: boolean;
  stock: number;
  estoqueMinimo: number | null;
  unitCost: number;
  controle: ControleInsumo;
  categoria: "insumo" | "embalagem";
  conteudoEmbalagem: number | null;
  quantidadeCompra: number | null;
  fornecedor: { id: number; nome: string } | null;
};

/** Saldo/mínimo na unidade de controle: embalagens ou a unidade do insumo. */
function quantidadeControle(valor: number, insumo: Insumo) {
  if (insumo.controle === "embalagem") {
    return `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} emb.`;
  }
  return formatarQuantidade(valor, insumo.unit || "");
}

/** Valor do estoque: por embalagem = embalagens × conteúdo × custo por unidade. */
function valorEmEstoque(insumo: Insumo) {
  if (insumo.stock <= 0) return 0;
  const quantidade = insumo.controle === "embalagem" ? insumo.stock * (insumo.conteudoEmbalagem || 0) : insumo.stock;
  return quantidade * (insumo.unitCost || 0);
}

type Movimento = {
  id: number;
  data: string;
  quantidade: number;
  tipo: TipoMovimentoInsumo;
  referencia: string | null;
};

type Filtro = "controlados" | "atencao" | "embalagens" | "todos";

const SITUACAO: Record<SituacaoInsumo, { rotulo: string; background: string; color: string }> = {
  zerado: { rotulo: "🔴 Zerado", background: "rgba(220, 38, 38, 0.12)", color: "#b91c1c" },
  abaixo: { rotulo: "🟡 Abaixo do mínimo", background: "rgba(234, 179, 8, 0.15)", color: "#854d0e" },
  ok: { rotulo: "🟢 Ok", background: "rgba(34, 197, 94, 0.12)", color: "#166534" },
  sem_minimo: { rotulo: "Sem mínimo", background: "rgba(156, 163, 175, 0.18)", color: "#4b5563" },
};

async function lerErro(res: Response, padrao: string) {
  try {
    const data = await res.json();
    return typeof data?.error === "string" ? data.error : padrao;
  } catch {
    return padrao;
  }
}

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const formatDia = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const formatDataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const numeroBr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const lerNumero = (texto: string) => Number(texto.replace(/\./g, "").replace(",", "."));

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
const smallButton = (background: string): React.CSSProperties => ({
  padding: "5px 8px",
  background,
  color: "white",
  border: "none",
  borderRadius: 6,
  cursor: "pointer",
  whiteSpace: "nowrap",
});
const inputNumero: React.CSSProperties = {
  width: 100,
  padding: "4px 6px",
  border: "1px solid rgb(167, 117, 75)",
  borderRadius: 6,
  textAlign: "right",
};

function StatCard({ titulo, valor, dica, cor }: { titulo: string; valor: string; dica: string; cor: string }) {
  return (
    <div style={{ ...cardStyle, padding: 18 }}>
      <p style={{ margin: 0, color: "#6b7280" }}>{titulo}</p>
      <p style={{ margin: "2px 0 0", fontSize: 12, color: COLORS.grayText }}>{dica}</p>
      <p style={{ margin: "8px 0 0", fontSize: 24, fontWeight: 700, color: cor }}>{valor}</p>
    </div>
  );
}

export default function SaldoInsumos() {
  const { canEdit } = useAuth();
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [inicio, setInicio] = useState<string | null>(null);
  const [ultimaContagem, setUltimaContagem] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("controlados");
  const [contando, setContando] = useState(false);
  const [contagem, setContagem] = useState<Record<number, string>>({});
  const [minimos, setMinimos] = useState<Record<number, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [historico, setHistorico] = useState<Record<number, Movimento[] | "carregando">>({});
  const [mensagem, setMensagem] = useState<{ texto: string; erro: boolean } | null>(null);

  async function carregar() {
    try {
      const res = await authFetch("/api/estoque-insumos");
      if (!res.ok) throw new Error(await lerErro(res, "Falha ao carregar o estoque de insumos."));
      const data = await res.json();
      setInsumos(data.insumos ?? []);
      setInicio(data.inicio ?? null);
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

  const ativos = insumos.filter((i) => i.active);
  const controlados = ativos.filter((i) => ehControlado(i.controle));
  const situacaoDe = (i: Insumo) => situacaoInsumo(i.stock, i.estoqueMinimo);

  const totais = controlados.reduce(
    (acc, i) => {
      const s = situacaoDe(i);
      if (s === "abaixo") acc.abaixo += 1;
      if (s === "zerado" && i.estoqueMinimo) acc.zeradosComMinimo += 1;
      acc.valor += valorEmEstoque(i);
      return acc;
    },
    { abaixo: 0, zeradosComMinimo: 0, valor: 0 },
  );

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return ativos
      .filter((i) => !termo || i.name.toLowerCase().includes(termo))
      .filter((i) => {
        // A contagem mostra só os insumos controlados.
        if (contando) return ehControlado(i.controle);
        if (filtro === "todos") return true;
        if (filtro === "controlados") return ehControlado(i.controle);
        if (filtro === "embalagens") return i.categoria === "embalagem";
        const s = situacaoDe(i);
        return ehControlado(i.controle) && (s === "abaixo" || (s === "zerado" && i.estoqueMinimo != null));
      });
  }, [ativos, busca, filtro, contando]);

  async function abrirEmbalagem(insumo: Insumo) {
    const res = await authFetch("/api/estoque-insumos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "abrir", insumoId: insumo.id, quantidade: 1 }),
    });
    if (!res.ok) {
      setMensagem({ texto: await lerErro(res, "Não foi possível registrar."), erro: true });
      return;
    }
    setMensagem({ texto: `Registrado: 1 embalagem de ${insumo.name} aberta.`, erro: false });
    setHistorico((prev) => {
      const next = { ...prev };
      delete next[insumo.id];
      return next;
    });
    await carregar();
  }

  function iniciarContagem() {
    setContagem(Object.fromEntries(insumos.map((i) => [i.id, numeroBr(i.stock)])));
    setMinimos(Object.fromEntries(insumos.map((i) => [i.id, i.estoqueMinimo != null ? numeroBr(i.estoqueMinimo) : ""])));
    setContando(true);
    setMensagem(null);
  }

  async function salvar() {
    const linhas = insumos
      .filter((i) => contagem[i.id] !== undefined && contagem[i.id].trim() !== "")
      .map((i) => ({ insumoId: i.id, contado: lerNumero(contagem[i.id]) }));
    if (linhas.some((l) => !Number.isFinite(l.contado) || l.contado < 0)) {
      setMensagem({ texto: "Use números maiores ou iguais a zero na contagem.", erro: true });
      return;
    }
    const mins = insumos
      .filter((i) => {
        const atual = i.estoqueMinimo != null ? numeroBr(i.estoqueMinimo) : "";
        return (minimos[i.id] ?? "") !== atual;
      })
      .map((i) => ({ insumoId: i.id, minimo: minimos[i.id]?.trim() ? lerNumero(minimos[i.id]) : null }));
    if (mins.some((m) => m.minimo != null && (!Number.isFinite(m.minimo) || m.minimo < 0))) {
      setMensagem({ texto: "Estoque mínimo inválido.", erro: true });
      return;
    }

    setSalvando(true);
    try {
      const res = await authFetch("/api/estoque-insumos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contagem: linhas }),
      });
      if (!res.ok) {
        setMensagem({ texto: await lerErro(res, "Não foi possível salvar a contagem."), erro: true });
        return;
      }
      const resultado = await res.json();
      if (mins.length) {
        const resMin = await authFetch("/api/estoque-insumos", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ minimos: mins }),
        });
        if (!resMin.ok) {
          setMensagem({ texto: await lerErro(resMin, "Contagem salva, mas o estoque mínimo não."), erro: true });
          return;
        }
      }
      setMensagem({
        texto: resultado.iniciou
          ? `Contagem inicial salva (${resultado.ajustes} insumo(s) ajustado(s)). A partir de agora, concluir uma produção dá baixa nos insumos.`
          : `Contagem salva: ${resultado.ajustes} insumo(s) ajustado(s)${mins.length ? `, ${mins.length} mínimo(s) atualizado(s)` : ""}.`,
        erro: false,
      });
      setContando(false);
      setHistorico({});
      await carregar();
    } finally {
      setSalvando(false);
    }
  }

  async function alternarHistorico(insumoId: number) {
    if (historico[insumoId]) {
      setHistorico((prev) => {
        const next = { ...prev };
        delete next[insumoId];
        return next;
      });
      return;
    }
    setHistorico((prev) => ({ ...prev, [insumoId]: "carregando" }));
    const res = await authFetch(`/api/estoque-insumos?insumoId=${insumoId}`);
    const data = res.ok ? await res.json() : { movimentos: [] };
    setHistorico((prev) => ({ ...prev, [insumoId]: data.movimentos ?? [] }));
  }

  return (
    <div>
      <h2>Saldo de insumos</h2>
      <p>
        Quanto há de cada insumo controlado. <strong>Exato</strong>: entra com as compras e sai ao concluir produções.{" "}
        <strong>Por embalagem</strong> (corantes, pós, pedras, pavio, fitas): conta embalagens fechadas — clique em
        “Abri 1” ao abrir uma. A forma de controle de cada insumo é definida no cadastro de Insumos.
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
        <div style={{ margin: "16px 0", padding: 14, borderRadius: 10, background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e" }}>
          <strong>A baixa automática ainda não está ligada.</strong> Faça a <strong>contagem inicial</strong>: pese/conte
          o que tem de cada insumo (na unidade dele: g, ml ou und) e salve. Depois disso, concluir uma produção dá
          baixa nos insumos usados. Insumo que não tiver, pode deixar 0.
        </div>
      )}

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", marginTop: 16 }}>
        <StatCard
          titulo="Abaixo do mínimo"
          dica="Insumos que precisam de compra"
          valor={`${totais.abaixo + totais.zeradosComMinimo}`}
          cor={totais.abaixo + totais.zeradosComMinimo ? "#b45309" : "#166534"}
        />
        <StatCard titulo="Valor em estoque" dica="Saldo × custo médio" valor={reais(totais.valor)} cor="#1d4ed8" />
        <StatCard
          titulo="Última contagem"
          dica={
            inicio
              ? `Baixa automática desde ${formatDataHora(inicio)} · contar a cada ${DIAS_LEMBRETE_CONTAGEM}–30 dias`
              : "Faça a contagem inicial para ligar a baixa automática"
          }
          valor={
            ultimaContagem
              ? `há ${diasDesde(ultimaContagem)} dia(s)`
              : "—"
          }
          cor={(diasDesde(ultimaContagem) ?? 0) >= DIAS_LEMBRETE_CONTAGEM ? "#b45309" : COLORS.primaryDark}
        />
      </div>

      <div style={{ ...cardStyle, marginTop: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
          <div>
            <h3 style={{ marginBottom: 4 }}>{contando ? "Contagem de insumos" : "Insumos"}</h3>
            <div style={{ color: COLORS.grayText, fontSize: 14 }}>
              {contando
                ? "Digite o saldo contado e, se quiser, o estoque mínimo. Só o que mudar é salvo."
                : `${filtrados.length} insumo(s)`}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {!contando &&
              (
                [
                  ["controlados", "Controlados"],
                  ["atencao", "Precisam de compra"],
                  ["embalagens", "Embalagens"],
                  ["todos", "Todos"],
                ] as const
              ).map(([valor, rotulo]) => {
                const ativo = filtro === valor;
                return (
                  <button
                    key={valor}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => setFiltro(valor)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 999,
                      border: "1px solid rgb(166, 116, 71)",
                      background: ativo ? `linear-gradient(135deg, ${COLORS.buttonGradientFrom} 0%, ${COLORS.buttonGradientTo} 100%)` : "#fff",
                      color: ativo ? "#fff" : COLORS.primaryDark,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {rotulo}
                  </button>
                );
              })}
            {canEdit &&
              (contando ? (
                <>
                  <button type="button" onClick={() => setContando(false)} style={{ ...smallButton(COLORS.cancelButtonBackground), padding: "8px 14px" }}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={salvando}
                    onClick={() => void salvar()}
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
                  {inicio ? "Contagem / mínimos" : "Fazer contagem inicial"}
                </button>
              ))}
          </div>
        </div>

        <input
          type="text"
          placeholder="Buscar insumo..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          style={{ width: "100%", padding: 10, marginBottom: 16, border: "1px solid rgb(167, 117, 75)", borderRadius: 6, background: COLORS.white }}
        />

        {carregando ? (
          <p>Carregando…</p>
        ) : filtrados.length === 0 ? (
          <p>{filtro === "atencao" ? "Nenhum insumo abaixo do mínimo. 🎉" : "Nenhum insumo encontrado."}</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
              <thead style={{ background: "rgba(255,255,255,0.35)" }}>
                <tr>
                  <th style={{ ...thStyle, textAlign: "left" }}>Insumo</th>
                  <th style={thStyle}>Controle</th>
                  <th style={thStyle}>{contando ? "Saldo contado" : "Saldo"}</th>
                  <th style={thStyle}>{contando ? "Mínimo" : "Mínimo"}</th>
                  {!contando && <th style={thStyle}>Situação</th>}
                  {!contando && <th style={thStyle}>Fornecedor</th>}
                  {!contando && <th style={thStyle}>Valor em estoque</th>}
                  {!contando && <th style={thStyle}>Ações</th>}
                </tr>
              </thead>
              <tbody>
                {filtrados.map((i, index) => {
                  const s = situacaoDe(i);
                  const unidade = i.unit || "";
                  const movimentos = historico[i.id];
                  return (
                    <Fragment key={i.id}>
                      <tr style={{ background: index % 2 === 0 ? COLORS.tableRowEven : COLORS.tableRowOdd }}>
                        <td style={{ ...tdStyle, textAlign: "left", fontWeight: 700 }}>
                          {i.name}
                          {i.controle === "embalagem" && i.conteudoEmbalagem && (
                            <div style={{ fontSize: 11, fontWeight: 400, color: COLORS.grayText }}>
                              1 emb. = {formatarQuantidade(i.conteudoEmbalagem, unidade)}
                            </div>
                          )}
                        </td>
                        <td style={tdStyle} title={CONTROLES[i.controle]?.ajuda}>
                          {CONTROLES[i.controle]?.rotulo ?? i.controle}
                          {i.controle === "exato" && unidade && <span style={{ color: COLORS.grayText }}> ({unidade})</span>}
                        </td>
                        <td style={tdStyle}>
                          {contando ? (
                            <input
                              inputMode="decimal"
                              aria-label={`Saldo contado de ${i.name}`}
                              value={contagem[i.id] ?? ""}
                              onChange={(e) => setContagem((prev) => ({ ...prev, [i.id]: e.target.value }))}
                              style={{ ...inputNumero, background: contagem[i.id] !== numeroBr(i.stock) ? "#fffbeb" : "#fff" }}
                            />
                          ) : (
                            ehControlado(i.controle) ? (
                              <strong style={{ color: i.stock < 0 ? "#b91c1c" : undefined }}>{quantidadeControle(i.stock, i)}</strong>
                            ) : (
                              <span style={{ color: COLORS.grayText }}>não controla</span>
                            )
                          )}
                        </td>
                        <td style={tdStyle}>
                          {contando ? (
                            <input
                              inputMode="decimal"
                              aria-label={`Estoque mínimo de ${i.name}`}
                              placeholder="—"
                              value={minimos[i.id] ?? ""}
                              onChange={(e) => setMinimos((prev) => ({ ...prev, [i.id]: e.target.value }))}
                              style={inputNumero}
                            />
                          ) : i.estoqueMinimo != null ? (
                            quantidadeControle(i.estoqueMinimo, i)
                          ) : (
                            <span style={{ color: COLORS.grayText }}>—</span>
                          )}
                        </td>
                        {!contando && (
                          <>
                            <td style={tdStyle}>
                              {ehControlado(i.controle) ? (
                                <span style={badge(SITUACAO[s].background, SITUACAO[s].color)}>{SITUACAO[s].rotulo}</span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td style={tdStyle}>{i.fornecedor?.nome ?? "—"}</td>
                            <td style={tdStyle}>{valorEmEstoque(i) > 0 ? reais(valorEmEstoque(i)) : "—"}</td>
                            <td style={tdStyle}>
                              <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
                                {canEdit && i.controle === "embalagem" && (
                                  <button
                                    type="button"
                                    title="Registrar que abriu 1 embalagem (sai do saldo)"
                                    onClick={() => void abrirEmbalagem(i)}
                                    style={smallButton(COLORS.success)}
                                  >
                                    Abri 1
                                  </button>
                                )}
                                <button type="button" onClick={() => void alternarHistorico(i.id)} style={smallButton(COLORS.primary)}>
                                  {movimentos ? "Esconder" : "Histórico"}
                                </button>
                              </div>
                            </td>
                          </>
                        )}
                      </tr>
                      {!contando && movimentos && (
                        <tr>
                          <td colSpan={8} style={{ ...tdStyle, background: "rgb(252, 250, 246)", textAlign: "left" }}>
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
                                      <td style={{ padding: 6, width: 90, fontWeight: 600 }}>{TIPOS_MOVIMENTO_INSUMO[mov.tipo] ?? mov.tipo}</td>
                                      <td
                                        style={{
                                          padding: 6,
                                          width: 110,
                                          fontWeight: 700,
                                          textAlign: "right",
                                          color: mov.quantidade > 0 ? "#166534" : "#b91c1c",
                                        }}
                                      >
                                        {mov.quantidade > 0 ? "+" : "−"}
                                        {quantidadeControle(Math.abs(mov.quantidade), i)}
                                      </td>
                                      <td style={{ padding: 6, color: COLORS.grayTextAlt }}>{mov.referencia ?? ""}</td>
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
