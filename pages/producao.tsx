// pages/producao.tsx
// Estoque → Produção: lança a produção (lote para feira ou encomenda), que
// fica "Em produção"; ao concluir, entra no estoque de produtos prontos e
// registra os insumos usados.
import { FormEvent, Fragment, useEffect, useMemo, useState } from "react";
import { authFetch } from "../lib/apiClient";
import { COLORS } from "../styles/theme";
import { useAuth } from "../context";
import DateInput from "../components/DateInput";
import { consumoInsumos, type ModeloCusto } from "../lib/custos";
import { consumoDaProducao, encomendasForaDaFila, formatarQuantidade, situacaoDoSaldo } from "../lib/estoque";
import { todayDay } from "../lib/relatorios";
import { useExclusao } from "../components/ConfirmarExclusao";
import JanelaCadastro, { ErroNaJanela } from "../components/JanelaCadastro";
import { erroDaResposta, useCadastroEmJanela } from "../components/useCadastroEmJanela";

type Modelo = ModeloCusto & { id: number; nome: string; ativo: boolean };

type Producao = {
  id: number;
  data: string;
  concluidaEm: string | null;
  quantidade: number;
  status: "em_producao" | "concluida";
  observacao: string | null;
  modelo: { id: number; nome: string };
  consumos: { id: number; insumoNome: string; quantidade: number; unidade: string }[];
};

type Filtro = "em_producao" | "concluida" | "todas";

type FormState = { data: string; modeloId: string; quantidade: string; observacao: string };

const novoFormulario = (): FormState => ({ data: todayDay(), modeloId: "", quantidade: "", observacao: "" });

const formatDia = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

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

const fieldStyle: React.CSSProperties = {
  width: "100%",
  marginTop: 6,
  padding: "8px 10px",
  background: COLORS.white,
  border: "1px solid rgb(166, 116, 71)",
  borderRadius: 8,
  fontSize: 13,
  boxSizing: "border-box",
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

const STATUS = {
  em_producao: { rotulo: "🟡 Em produção", estilo: badge("rgba(234, 179, 8, 0.15)", "#854d0e") },
  concluida: { rotulo: "🟢 Concluída", estilo: badge("rgba(34, 197, 94, 0.12)", "#166534") },
} as const;

const smallButton = (background: string): React.CSSProperties => ({
  padding: "5px 8px",
  background,
  color: "white",
  border: "none",
  borderRadius: 6,
  cursor: "pointer",
  whiteSpace: "nowrap",
});

export default function ProducaoPage() {
  const { canEdit, canDelete } = useAuth();
  const { pedirExclusao, janelaExclusao } = useExclusao(authFetch);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [producoes, setProducoes] = useState<Producao[]>([]);
  const [modelosEstoque, setModelosEstoque] = useState<
    Array<{ id: number; nome: string; saldo: number; podeProduzir: number | null; limitante: string | null }>
  >([]);
  const cadastro = useCadastroEmJanela<FormState>(novoFormulario);
  const { form, setForm } = cadastro;
  const [filtro, setFiltro] = useState<Filtro>("em_producao");
  const [busca, setBusca] = useState("");
  // Produção sendo concluída: id → data em que ficou pronta.
  const [concluindo, setConcluindo] = useState<Record<number, string>>({});
  const [abertos, setAbertos] = useState<Set<number>>(new Set());
  const [mensagem, setMensagem] = useState<{ texto: string; erro: boolean } | null>(null);

  async function carregar() {
    try {
      const [modelosRes, producoesRes, estoqueRes] = await Promise.all([
        authFetch("/api/modelos"),
        authFetch("/api/producao"),
        authFetch("/api/estoque-prontos"),
      ]);
      if (!producoesRes.ok) throw new Error(await lerErro(producoesRes, "Falha ao carregar as produções."));
      const modelosData: Modelo[] = modelosRes.ok ? await modelosRes.json() : [];
      setModelos([...modelosData].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
      setProducoes(await producoesRes.json());
      if (estoqueRes.ok) setModelosEstoque((await estoqueRes.json()).modelos ?? []);
    } catch (error) {
      setMensagem({ texto: error instanceof Error ? error.message : "Falha ao carregar.", erro: true });
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  const saldoDe = (modeloId: number) => modelosEstoque.find((m) => m.id === modeloId)?.saldo ?? 0;

  const modeloEscolhido = modelos.find((m) => String(m.id) === form.modeloId);
  const quantidade = Number(form.quantidade);
  const previaConsumo =
    modeloEscolhido && Number.isInteger(quantidade) && quantidade > 0
      ? consumoDaProducao(consumoInsumos(modeloEscolhido), quantidade)
      : [];
  const situacao = modeloEscolhido ? situacaoDoSaldo(saldoDe(modeloEscolhido.id)) : null;
  // "Dá para produzir" (só existe depois da contagem inicial de insumos).
  const capacidade = modeloEscolhido ? modelosEstoque.find((m) => m.id === modeloEscolhido.id) : undefined;
  const faltaInsumo =
    capacidade?.podeProduzir != null && Number.isInteger(quantidade) && quantidade > capacidade.podeProduzir;

  const emProducao = producoes.filter((p) => p.status === "em_producao");
  const pendentes = encomendasForaDaFila(
    modelosEstoque,
    emProducao.map((p) => ({ modeloId: p.modelo.id, quantidade: p.quantidade })),
  );

  const lista = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return producoes
      .filter((p) => filtro === "todas" || p.status === filtro)
      .filter(
        (p) =>
          !termo ||
          p.modelo.nome.toLowerCase().includes(termo) ||
          (/^#?\d+$/.test(termo) && String(p.id) === termo.replace("#", "")),
      )
      .sort((a, b) => {
        // Em produção primeiro (mais antiga no topo); concluídas da mais recente.
        if (a.status !== b.status) return a.status === "em_producao" ? -1 : 1;
        if (a.status === "em_producao") return a.data.localeCompare(b.data) || a.id - b.id;
        return (b.concluidaEm ?? b.data).localeCompare(a.concluidaEm ?? a.data) || b.id - a.id;
      });
  }, [producoes, filtro, busca]);

  const contagem = {
    em_producao: emProducao.length,
    concluida: producoes.length - emProducao.length,
    todas: producoes.length,
  };

  function novo() {
    cadastro.abrirNovo();
    setMensagem(null);
  }

  function salvar(event: FormEvent) {
    event.preventDefault();
    void cadastro.salvar(async () => {
      const res = await authFetch("/api/producao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: form.data,
          modeloId: Number(form.modeloId),
          quantidade,
          observacao: form.observacao,
        }),
      });
      if (!res.ok) return erroDaResposta(res, "Não foi possível lançar a produção.");
      const criada = await res.json().catch(() => null);
      setMensagem({
        texto: `Produção${criada?.id ? ` nº ${criada.id}` : ""}: ${quantidade} × ${modeloEscolhido?.nome} lançado(s) como em produção.`,
        erro: false,
      });
      setFiltro("em_producao");
      await carregar();
      return null;
    });
  }

  async function concluir(producao: Producao) {
    const data = concluindo[producao.id] || todayDay();
    const res = await authFetch(`/api/producao?id=${producao.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "concluir", data }),
    });
    if (!res.ok) {
      setMensagem({ texto: await lerErro(res, "Não foi possível concluir."), erro: true });
      return;
    }
    setConcluindo((prev) => {
      const next = { ...prev };
      delete next[producao.id];
      return next;
    });
    const concluida = await res.json().catch(() => ({}));
    const semCadastro: string[] = Array.isArray(concluida?.insumosSemCadastro) ? concluida.insumosSemCadastro : [];
    setMensagem({
      texto:
        `✓ Concluída: ${producao.quantidade} × ${producao.modelo.nome} entrou no estoque de produtos prontos.` +
        (semCadastro.length
          ? ` Atenção: sem baixa para insumo(s) que não existe(m) no cadastro: ${semCadastro.join(", ")}.`
          : ""),
      erro: semCadastro.length > 0,
    });
    await carregar();
  }

  function excluir(producao: Producao) {
    const concluida = producao.status === "concluida";
    pedirExclusao({
      alvo: {
        titulo: "Excluir produção",
        descricao: `Produção nº ${producao.id} · ${producao.quantidade} × ${producao.modelo.nome} · ${concluida ? "concluída" : "em produção"} · ${formatDia(producao.data)}`,
        aviso: concluida
          ? "Essas unidades saem do estoque de produtos prontos."
          : "Ainda não entrou no estoque: nada muda no estoque.",
        botao: "Excluir produção",
      },
      url: `/api/producao?id=${producao.id}`,
      aoExcluir: async () => {
        setMensagem({ texto: concluida ? "Produção excluída e estoque ajustado." : "Produção excluída.", erro: false });
        await carregar();
      },
    });
  }

  function alternar(id: number) {
    setAbertos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div>
      {janelaExclusao}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h2>Produção</h2>
        {canEdit && (
          <button
            type="button"
            onClick={novo}
            style={{ padding: "10px 18px", background: COLORS.newButtonGradient, color: "white", border: "none", borderRadius: 999, cursor: "pointer", fontWeight: 700 }}
          >
            + Lançar produção
          </button>
        )}
      </div>
      <p>
        Lance a produção (lote para feira ou encomenda). Ela fica <strong>em produção</strong>; ao concluir, entra no
        estoque de produtos prontos e registra os insumos usados.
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
        {cadastro.aberto && (
          <JanelaCadastro
            titulo="Lançar produção"
            subtitulo="Escolha o modelo e quantas unidades vai produzir."
            formId="form-producao"
            salvando={cadastro.salvando}
            alterado={cadastro.alterado}
            onFechar={cadastro.fechar}
            textoSalvar="Lançar produção"
          >
            {cadastro.erro && <ErroNaJanela texto={cadastro.erro} />}
            <form id="form-producao" onSubmit={salvar}>
              <div style={{ display: "grid", gap: 12, gridTemplateColumns: "150px minmax(0, 1fr) 110px" }}>
                <label style={fieldLabelStyle}>
                  Data
                  <DateInput
                    required
                    value={form.data}
                    onChange={(data) => setForm((prev) => ({ ...prev, data }))}
                    style={fieldStyle}
                  />
                </label>
                <label style={fieldLabelStyle}>
                  Modelo
                  <select
                    required
                    value={form.modeloId}
                    onChange={(e) => setForm((prev) => ({ ...prev, modeloId: e.target.value }))}
                    style={fieldStyle}
                  >
                    <option value="">Escolha</option>
                    {modelos
                      .filter((m) => m.ativo || String(m.id) === form.modeloId)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nome}
                        </option>
                      ))}
                  </select>
                </label>
                <label style={fieldLabelStyle}>
                  Quantidade
                  <input
                    required
                    type="number"
                    min={1}
                    step={1}
                    value={form.quantidade}
                    onChange={(e) => setForm((prev) => ({ ...prev, quantidade: e.target.value }))}
                    style={fieldStyle}
                  />
                </label>
                <label style={{ ...fieldLabelStyle, gridColumn: "1 / -1" }}>
                  Observação
                  <input
                    value={form.observacao}
                    placeholder="Ex.: lote para a feira, encomenda da Zeni…"
                    onChange={(e) => setForm((prev) => ({ ...prev, observacao: e.target.value }))}
                    style={fieldStyle}
                  />
                </label>
              </div>

              {modeloEscolhido && situacao && (
                <p style={{ margin: "12px 0 0", fontSize: 13, color: COLORS.primaryDark }}>
                  Estoque atual de <strong>{modeloEscolhido.nome}</strong>:{" "}
                  <span style={badge("rgba(59, 130, 246, 0.10)", "#1d4ed8")}>{situacao.disponivel} disponível(is)</span>
                  {situacao.aProduzir > 0 && (
                    <>
                      {" "}
                      <span style={badge("rgba(234, 179, 8, 0.15)", "#854d0e")}>{situacao.aProduzir} a produzir (encomendas)</span>
                    </>
                  )}
                </p>
              )}

              {capacidade?.podeProduzir != null && (
                <p
                  style={{
                    margin: "10px 0 0",
                    fontSize: 13,
                    fontWeight: faltaInsumo ? 700 : 400,
                    color: faltaInsumo ? "#b91c1c" : COLORS.primaryDark,
                  }}
                >
                  {faltaInsumo ? "⚠ " : ""}Com os insumos em estoque dá para produzir{" "}
                  <strong>{capacidade.podeProduzir}</strong>
                  {capacidade.limitante ? ` (acaba primeiro: ${capacidade.limitante})` : ""}.
                  {faltaInsumo && " Pode lançar mesmo assim — o insumo fica negativo até a próxima compra ou contagem."}
                </p>
              )}

              {previaConsumo.length > 0 && (
                <p style={{ margin: "10px 0 0", fontSize: 12.5, color: COLORS.grayTextAlt }}>
                  <strong>Vai usar:</strong>{" "}
                  {previaConsumo.map((c) => `${formatarQuantidade(c.quantidade, c.unidade)} de ${c.insumoNome}`).join(" · ")}
                </p>
              )}
            </form>
          </JanelaCadastro>
        )}

        <div style={{ ...cardStyle, padding: 20, boxShadow: COLORS.cardShadow }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <div>
              <h3 style={{ marginBottom: 4 }}>Produções</h3>
              <div style={{ color: COLORS.grayText, fontSize: 14 }}>
                {contagem.em_producao} em produção · {contagem.concluida} concluída(s)
              </div>
            </div>
            <div role="tablist" aria-label="Filtro" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {(
                [
                  ["em_producao", "Em produção"],
                  ["concluida", "Concluídas"],
                  ["todas", "Todas"],
                ] as const
              ).map(([valor, rotulo]) => {
                const ativo = filtro === valor;
                return (
                  <button
                    key={valor}
                    type="button"
                    role="tab"
                    aria-selected={ativo}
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
                    {rotulo} ({contagem[valor]})
                  </button>
                );
              })}
            </div>
          </div>

          {pendentes.length > 0 && (
            <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "#92400e" }}>
              ⚠ Encomendas sem estoque e sem produção lançada:{" "}
              {pendentes.map((p) => `${p.falta}× ${p.nome}`).join(" · ")}
            </p>
          )}

          <input
            type="text"
            placeholder="Buscar modelo ou nº..."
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

          {lista.length === 0 ? (
            <p>
              {busca
                ? "Nenhuma produção encontrada para essa busca."
                : filtro === "em_producao"
                  ? "Nada em produção. 🎉"
                  : "Nenhuma produção ainda."}
            </p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
                <thead style={{ background: "rgba(255,255,255,0.35)" }}>
                  <tr>
                    <th style={{ ...thStyle, width: 48 }} title="Número da produção">Nº</th>
                    <th style={thStyle}>Ações</th>
                    <th style={thStyle}>Status</th>
                    <th style={thStyle}>Lançada em</th>
                    <th style={thStyle}>Concluída em</th>
                    <th style={thStyle}>Modelo</th>
                    <th style={thStyle}>Quantidade</th>
                    <th style={thStyle}>Observação</th>
                    <th style={thStyle}>Insumos usados</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((p, index) => (
                    <Fragment key={p.id}>
                      <tr style={{ background: index % 2 === 0 ? COLORS.tableRowEven : COLORS.tableRowOdd }}>
                        <td style={{ ...tdStyle, fontWeight: 700, color: COLORS.grayTextAlt }}>{p.id}</td>
                        <td style={tdStyle}>
                          <div style={{ display: "flex", gap: 6, justifyContent: "center", alignItems: "center", flexWrap: "wrap" }}>
                            {p.status === "em_producao" && canEdit &&
                              (concluindo[p.id] !== undefined ? (
                                <>
                                  <span style={{ fontSize: 12 }}>Pronto em</span>
                                  <DateInput
                                    value={concluindo[p.id]}
                                    onChange={(data) => setConcluindo((prev) => ({ ...prev, [p.id]: data }))}
                                    style={{ ...fieldStyle, width: 130, marginTop: 0, padding: "4px 6px" }}
                                  />
                                  <button type="button" onClick={() => void concluir(p)} style={smallButton(COLORS.success)}>
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConcluindo((prev) => {
                                        const next = { ...prev };
                                        delete next[p.id];
                                        return next;
                                      })
                                    }
                                    style={smallButton(COLORS.grayTextAlt)}
                                  >
                                    Voltar
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConcluindo((prev) => ({ ...prev, [p.id]: todayDay() }))}
                                  style={smallButton(COLORS.success)}
                                >
                                  ✓ Concluir
                                </button>
                              ))}
                            {canDelete && concluindo[p.id] === undefined && (
                              <button type="button" onClick={() => void excluir(p)} style={smallButton(COLORS.dangerLight)}>
                                Excluir
                              </button>
                            )}
                          </div>
                        </td>
                        <td style={tdStyle}>
                          <span style={STATUS[p.status].estilo}>{STATUS[p.status].rotulo}</span>
                        </td>
                        <td style={tdStyle}>{formatDia(p.data)}</td>
                        <td style={tdStyle}>{formatDia(p.concluidaEm)}</td>
                        <td style={{ ...tdStyle, fontWeight: 700 }}>{p.modelo.nome}</td>
                        <td style={tdStyle}>
                          <span style={badge("rgba(167, 117, 75, 0.12)", "#5b3a22")}>{p.quantidade}</span>
                        </td>
                        <td style={tdStyle}>{p.observacao ?? "—"}</td>
                        <td style={tdStyle}>
                          {p.status === "concluida" ? (
                            <button type="button" onClick={() => alternar(p.id)} style={smallButton(COLORS.primary)}>
                              {abertos.has(p.id) ? "Esconder" : `Ver (${p.consumos.length})`}
                            </button>
                          ) : (
                            <span style={{ color: COLORS.grayText }}>ao concluir</span>
                          )}
                        </td>
                      </tr>
                      {abertos.has(p.id) && (
                        <tr>
                          <td colSpan={9} style={{ ...tdStyle, background: "rgb(252, 250, 246)" }}>
                            {p.consumos.length === 0
                              ? "O modelo não tem insumos cadastrados."
                              : p.consumos.map((c) => `${formatarQuantidade(c.quantidade, c.unidade)} de ${c.insumoNome}`).join(" · ")}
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
