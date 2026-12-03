// pages/fornecedores.tsx
// Cadastros → Fornecedores: contato e o histórico de compras com nota de
// qualidade (1 a 5) e comentários, para comparar fornecedores.
import { FormEvent, Fragment, useEffect, useMemo, useRef, useState } from "react";
import { authFetch } from "../lib/apiClient";
import { COLORS } from "../styles/theme";
import { useAuth } from "../context";
import { useExclusao } from "../components/ConfirmarExclusao";
import { formatarQuantidade } from "../lib/estoque";

type Fornecedor = {
  id: number;
  nome: string;
  contato: string | null;
  observacao: string | null;
  ativo: boolean;
  compras: number;
  totalComprado: number;
  notaMedia: number | null;
  avaliacoes: number;
  insumos: number;
};

type CompraDetalhe = {
  id: number;
  data: string;
  descricao: string | null;
  valor: number;
  status: string;
  avaliacao: number | null;
  avaliacaoComentario: string | null;
  itens: { quantidade: number; insumo: { name: string; unit: string | null } }[];
};

type FormState = { nome: string; contato: string; observacao: string; ativo: boolean };
const FORM_VAZIO: FormState = { nome: "", contato: "", observacao: "", ativo: true };

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const formatDia = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const estrelas = (nota: number) => "★".repeat(Math.round(nota)) + "☆".repeat(5 - Math.round(nota));

async function lerErro(res: Response, padrao: string) {
  try {
    const data = await res.json();
    return typeof data?.error === "string" ? data.error : padrao;
  } catch {
    return padrao;
  }
}

const cardStyle: React.CSSProperties = {
  background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
  padding: 22,
  borderRadius: 16,
  boxShadow: COLORS.cardShadowLarge,
  border: COLORS.cardBorder,
  minWidth: 0,
};
const fieldLabelStyle: React.CSSProperties = { display: "block", fontWeight: 600, color: COLORS.primaryDark, fontSize: 13 };
const fieldStyle = (bloqueado: boolean): React.CSSProperties => ({
  width: "100%",
  marginTop: 6,
  padding: "8px 10px",
  background: bloqueado ? COLORS.grayLight : COLORS.white,
  border: "1px solid rgb(166, 116, 71)",
  borderRadius: 8,
  fontSize: 13,
  boxSizing: "border-box",
});
const thStyle: React.CSSProperties = { padding: "10px 8px", textAlign: "center", whiteSpace: "nowrap" };
const tdStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderTop: "1px solid rgb(167, 117, 75)",
  textAlign: "center",
  verticalAlign: "middle",
};
const smallButton = (background: string): React.CSSProperties => ({
  padding: "5px 8px",
  background,
  color: "white",
  border: "none",
  borderRadius: 6,
  cursor: "pointer",
  whiteSpace: "nowrap",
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
        flexShrink: 0,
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

export default function Fornecedores() {
  const { canEdit, canDelete } = useAuth();
  const { pedirExclusao, janelaExclusao } = useExclusao(authFetch);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [mostrarAtivos, setMostrarAtivos] = useState(true);
  const [form, setForm] = useState<FormState>(FORM_VAZIO);
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [modo, setModo] = useState<"idle" | "create" | "edit">("idle");
  const [abertoId, setAbertoId] = useState<number | null>(null);
  const [detalhe, setDetalhe] = useState<{ compras: CompraDetalhe[]; insumos: { id: number; name: string }[] } | null>(null);
  const [mensagem, setMensagem] = useState<{ texto: string; erro: boolean } | null>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const bloqueado = modo === "idle";

  async function carregar() {
    try {
      const res = await authFetch("/api/fornecedores");
      if (!res.ok) throw new Error(await lerErro(res, "Falha ao carregar fornecedores."));
      setFornecedores(await res.json());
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
    return fornecedores
      .filter((f) => f.ativo === mostrarAtivos)
      .filter((f) => !termo || f.nome.toLowerCase().includes(termo) || (f.contato ?? "").toLowerCase().includes(termo));
  }, [fornecedores, busca, mostrarAtivos]);

  function novo() {
    setForm(FORM_VAZIO);
    setEditandoId(null);
    setModo("create");
    setMensagem(null);
    requestAnimationFrame(() => nomeRef.current?.focus());
  }

  function editar(f: Fornecedor) {
    setForm({ nome: f.nome, contato: f.contato ?? "", observacao: f.observacao ?? "", ativo: f.ativo });
    setEditandoId(f.id);
    setModo("edit");
    setMensagem(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelar() {
    setModo("idle");
    setEditandoId(null);
    setForm(FORM_VAZIO);
  }

  async function salvar(event: FormEvent) {
    event.preventDefault();
    if (bloqueado) return;
    const res = await authFetch(editandoId ? `/api/fornecedores?id=${editandoId}` : "/api/fornecedores", {
      method: editandoId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      setMensagem({ texto: await lerErro(res, "Não foi possível salvar."), erro: true });
      return;
    }
    setMensagem({ texto: editandoId ? "Fornecedor atualizado." : "Fornecedor cadastrado.", erro: false });
    cancelar();
    await carregar();
  }

  function excluir(f: Fornecedor) {
    pedirExclusao({
      alvo: {
        titulo: "Excluir fornecedor",
        descricao: `Fornecedor ${f.nome}`,
        aviso: f.compras > 0 ? "Fornecedor com compras não pode ser excluído: desative-o." : undefined,
        botao: "Excluir fornecedor",
      },
      url: `/api/fornecedores?id=${f.id}`,
      aoExcluir: async () => {
        if (editandoId === f.id) cancelar();
        setMensagem({ texto: "Fornecedor excluído.", erro: false });
        await carregar();
      },
    });
  }

  async function alternarDetalhe(f: Fornecedor) {
    if (abertoId === f.id) {
      setAbertoId(null);
      setDetalhe(null);
      return;
    }
    setAbertoId(f.id);
    setDetalhe(null);
    const res = await authFetch(`/api/fornecedores?id=${f.id}`);
    if (res.ok) {
      const data = await res.json();
      // Na API de detalhe, "compras" é a lista; o resumo vem achatado junto.
      setDetalhe({ compras: Array.isArray(data.compras) ? data.compras : [], insumos: data.insumos ?? [] });
    }
  }

  return (
    <div>
      {janelaExclusao}
      <h2>Fornecedores</h2>
      <p>
        De quem vocês compram insumos e embalagens. Ao lançar uma compra, dê uma nota de 1 a 5 e um comentário: aqui
        aparece a média de cada fornecedor para comparar a qualidade.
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

      <div style={{ display: "grid", gap: 20, marginTop: 20 }}>
        {canEdit && (
          <form onSubmit={salvar} style={{ ...cardStyle, display: "grid", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <h3 style={{ margin: 0, color: COLORS.primaryDark }}>{editandoId ? "Editar fornecedor" : "Novo fornecedor"}</h3>
              <button
                type="button"
                onClick={novo}
                style={{ padding: "8px 16px", background: COLORS.newButtonGradient, color: "white", border: "none", borderRadius: 999, cursor: "pointer", fontWeight: 600 }}
              >
                + Novo
              </button>
            </div>
            <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
              <label style={fieldLabelStyle}>
                Nome
                <input
                  ref={nomeRef}
                  required
                  disabled={bloqueado}
                  value={form.nome}
                  onChange={(e) => setForm((p) => ({ ...p, nome: e.target.value }))}
                  style={fieldStyle(bloqueado)}
                />
              </label>
              <label style={fieldLabelStyle}>
                Contato
                <input
                  disabled={bloqueado}
                  value={form.contato}
                  placeholder="WhatsApp, site ou Instagram"
                  onChange={(e) => setForm((p) => ({ ...p, contato: e.target.value }))}
                  style={fieldStyle(bloqueado)}
                />
              </label>
              <label style={fieldLabelStyle}>
                Observação
                <input
                  disabled={bloqueado}
                  value={form.observacao}
                  placeholder="Prazo de entrega, frete, pedido mínimo…"
                  onChange={(e) => setForm((p) => ({ ...p, observacao: e.target.value }))}
                  style={fieldStyle(bloqueado)}
                />
              </label>
            </div>
            {!bloqueado && (
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                <Interruptor
                  ligado={form.ativo}
                  rotulo={form.ativo ? "Fornecedor ativo" : "Fornecedor inativo"}
                  onClick={() => setForm((p) => ({ ...p, ativo: !p.ativo }))}
                />
                {form.ativo ? "Ativo" : "Inativo"}
              </label>
            )}
            <div style={{ display: "flex", gap: 12 }}>
              <button
                type="submit"
                disabled={bloqueado}
                style={{
                  padding: "10px 16px",
                  background: bloqueado ? COLORS.gray : "linear-gradient(135deg, #a76f4b 0%, #8c5331 100%)",
                  color: "white",
                  border: "none",
                  borderRadius: 999,
                  cursor: bloqueado ? "not-allowed" : "pointer",
                  fontWeight: 600,
                }}
              >
                {editandoId ? "Atualizar fornecedor" : "Salvar fornecedor"}
              </button>
              {!bloqueado && (
                <button
                  type="button"
                  onClick={cancelar}
                  style={{ padding: "10px 16px", background: COLORS.cancelButtonBackground, color: "white", border: "none", borderRadius: 6, fontWeight: 600, cursor: "pointer" }}
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>
        )}

        <div style={{ ...cardStyle, padding: 20, boxShadow: COLORS.cardShadow }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
            <div>
              <h3 style={{ marginBottom: 4 }}>Fornecedores cadastrados</h3>
              <div style={{ color: COLORS.grayText, fontSize: 14 }}>{filtrados.length} fornecedor(es)</div>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, color: "rgb(120, 53, 15)" }}>
              <span>{mostrarAtivos ? "Ativos" : "Inativos"}</span>
              <Interruptor ligado={mostrarAtivos} rotulo="Filtro ativos/inativos" onClick={() => setMostrarAtivos((p) => !p)} />
            </label>
          </div>
          <input
            type="text"
            placeholder="Buscar fornecedor..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            style={{ width: "100%", padding: 10, marginBottom: 16, border: "1px solid rgb(167, 117, 75)", borderRadius: 6, background: COLORS.white }}
          />
          {carregando ? (
            <p>Carregando…</p>
          ) : filtrados.length === 0 ? (
            <p>{fornecedores.length === 0 ? "Nenhum fornecedor cadastrado ainda. Use + Novo." : "Nenhum fornecedor encontrado."}</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
                <thead style={{ background: "rgba(255,255,255,0.35)" }}>
                  <tr>
                    <th style={thStyle}>Ações</th>
                    <th style={thStyle}>Fornecedor</th>
                    <th style={thStyle}>Contato</th>
                    <th style={thStyle}>Insumos</th>
                    <th style={thStyle}>Compras</th>
                    <th style={thStyle}>Total comprado</th>
                    <th style={thStyle}>Nota média</th>
                    <th style={thStyle}>Histórico</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((f, index) => (
                    <Fragment key={f.id}>
                      <tr style={{ background: index % 2 === 0 ? COLORS.tableRowEven : COLORS.tableRowOdd }}>
                        <td style={tdStyle}>
                          <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
                            {canEdit && (
                              <button type="button" onClick={() => editar(f)} style={smallButton(COLORS.primary)}>
                                Editar
                              </button>
                            )}
                            {canDelete && (
                              <button type="button" onClick={() => excluir(f)} style={smallButton(COLORS.dangerLight)}>
                                Excluir
                              </button>
                            )}
                          </div>
                        </td>
                        <td style={{ ...tdStyle, fontWeight: 700 }}>
                          {f.nome}
                          {f.observacao && <div style={{ fontSize: 11, fontWeight: 400, color: COLORS.grayText }}>{f.observacao}</div>}
                        </td>
                        <td style={tdStyle}>{f.contato ?? "—"}</td>
                        <td style={tdStyle}>{f.insumos}</td>
                        <td style={tdStyle}>{f.compras}</td>
                        <td style={tdStyle}>{reais(f.totalComprado)}</td>
                        <td style={tdStyle}>
                          {f.notaMedia == null ? (
                            <span style={{ color: COLORS.grayText }}>sem notas</span>
                          ) : (
                            <span title={`${f.avaliacoes} avaliação(ões)`} style={{ color: "#b45309", fontWeight: 700, whiteSpace: "nowrap" }}>
                              {estrelas(f.notaMedia)} {f.notaMedia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
                            </span>
                          )}
                        </td>
                        <td style={tdStyle}>
                          <button type="button" onClick={() => void alternarDetalhe(f)} style={smallButton(COLORS.primary)}>
                            {abertoId === f.id ? "Esconder" : "Ver"}
                          </button>
                        </td>
                      </tr>
                      {abertoId === f.id && (
                        <tr>
                          <td colSpan={8} style={{ ...tdStyle, background: "rgb(252, 250, 246)", textAlign: "left" }}>
                            {!detalhe ? (
                              "Carregando…"
                            ) : (
                              <div style={{ display: "grid", gap: 8 }}>
                                <div>
                                  <strong>Insumos deste fornecedor: </strong>
                                  {detalhe.insumos.length ? detalhe.insumos.map((i) => i.name).join(", ") : "nenhum definido como principal"}
                                </div>
                                {detalhe.compras.length === 0 ? (
                                  <div>Nenhuma compra registrada.</div>
                                ) : (
                                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                    <tbody>
                                      {detalhe.compras.map((c) => (
                                        <tr key={c.id} style={{ borderBottom: "1px solid rgba(167, 117, 75, 0.12)" }}>
                                          <td style={{ padding: 6, width: 90 }}>{formatDia(c.data)}</td>
                                          <td style={{ padding: 6 }}>
                                            {c.itens.length
                                              ? c.itens.map((i) => `${formatarQuantidade(i.quantidade, i.insumo.unit ?? "")} de ${i.insumo.name}`).join(" · ")
                                              : c.descricao ?? "Compra"}
                                          </td>
                                          <td style={{ padding: 6, width: 90, textAlign: "right" }}>{reais(c.valor)}</td>
                                          <td style={{ padding: 6, width: 90, color: "#b45309", whiteSpace: "nowrap" }}>
                                            {c.avaliacao ? estrelas(c.avaliacao) : ""}
                                          </td>
                                          <td style={{ padding: 6, color: COLORS.grayTextAlt }}>{c.avaliacaoComentario ?? ""}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )}
                              </div>
                            )}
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
    </div>
  );
}
