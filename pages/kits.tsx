// pages/kits.tsx
// Cadastros → Kits: combinação de modelos já cadastrados. O custo vem dos
// modelos (insumos de hoje) + custo extra do kit (caixa, fita, cartão...).
// Lista na tela; cadastro e edição numa janela (JanelaCadastro).
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { authFetch } from "../lib/apiClient";
import { COLORS } from "../styles/theme";
import { useAuth } from "../context";
import {
  formatCurrencyInput,
  parseCurrencyInput,
  sanitizeCurrencyInput,
} from "../lib/currency";
import { custoDoKit, precoAvulso } from "../lib/kits";
import { useExclusao } from "../components/ConfirmarExclusao";
import JanelaCadastro, { ErroNaJanela } from "../components/JanelaCadastro";
import { erroDaResposta, useCadastroEmJanela } from "../components/useCadastroEmJanela";

type ModeloResumo = { id: number; nome: string; valorVendido: number; ativo: boolean };

type Kit = {
  id: number;
  nome: string;
  ativo: boolean;
  valorVendido: number;
  custoExtra: number;
  obsCustoExtra: string | null;
  itens: { id: number; modeloId: number; quantidade: number; modelo: ModeloResumo }[];
};

type ItemForm = { modeloId: string; quantidade: string };

type FormState = {
  nome: string;
  valorVendido: string;
  custoExtra: string;
  obsCustoExtra: string;
  ativo: boolean;
  itens: ItemForm[];
};

const novoFormulario = (): FormState => ({
  nome: "",
  valorVendido: "",
  custoExtra: "",
  obsCustoExtra: "",
  ativo: true,
  itens: [
    { modeloId: "", quantidade: "1" },
    { modeloId: "", quantidade: "1" },
  ],
});

const formatCurrency = (amount: number) =>
  amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatPercent = (value: number) =>
  `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

async function lerErro(res: Response, padrao: string) {
  try {
    const data = await res.json();
    return typeof data?.error === "string" ? data.error : padrao;
  } catch {
    return padrao;
  }
}

/** Resumo financeiro de 1 kit (tabela e prévia do formulário). */
function resumoKit(
  componentes: Array<{ modeloId: number; quantidade: number; precoReferencia: number }>,
  valorVendido: number,
  custoExtra: number,
  custosModelos: Record<number, number>,
) {
  const custo = componentes.length ? custoDoKit({ custoExtra, componentes }, custosModelos) : null;
  const lucro = custo == null ? null : valorVendido - custo;
  const margem = lucro == null || valorVendido <= 0 ? null : (lucro / valorVendido) * 100;
  const avulso = precoAvulso(componentes);
  const descontoAvulso = avulso > 0 && valorVendido > 0 ? ((avulso - valorVendido) / avulso) * 100 : null;
  return { custo, lucro, margem, avulso, descontoAvulso };
}

// ---------------------------------------------------------------------------
// Estilos (mesmo padrão de Modelos)
// ---------------------------------------------------------------------------
const cardStyle: React.CSSProperties = {
  background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
  padding: 22,
  borderRadius: 16,
  boxShadow: COLORS.cardShadowLarge,
  border: COLORS.cardBorder,
  minWidth: 0,
};

const sectionCardStyle: React.CSSProperties = {
  padding: 14,
  borderRadius: 12,
  border: "1px solid rgba(166, 116, 71, 0.24)",
  background: "rgba(255, 255, 255, 0.58)",
  boxShadow: "0 8px 24px rgba(120, 70, 31, 0.08)",
};

const fieldLabelStyle: React.CSSProperties = {
  display: "block",
  fontWeight: 600,
  color: COLORS.primaryDark,
  fontSize: 13,
};

const fieldStyle = (disabled: boolean): React.CSSProperties => ({
  width: "100%",
  marginTop: 6,
  padding: "8px 10px",
  background: disabled ? COLORS.grayLight : COLORS.white,
  border: "1px solid rgb(166, 116, 71)",
  borderRadius: 8,
  fontSize: 13,
  boxSizing: "border-box",
});

const hintStyle: React.CSSProperties = {
  display: "block",
  marginTop: 4,
  fontSize: 12,
  fontWeight: 400,
  color: COLORS.grayText,
};

const thStyle: React.CSSProperties = {
  padding: "10px 8px",
  textAlign: "center",
  whiteSpace: "nowrap",
};

const tdStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderTop: "1px solid rgb(167, 117, 75)",
  textAlign: "center",
  verticalAlign: "middle",
};

const badgeStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 4,
  padding: "4px 8px",
  borderRadius: 999,
  fontWeight: 700,
  lineHeight: 1.2,
  whiteSpace: "nowrap",
};

const priceBadgeStyle: React.CSSProperties = {
  ...badgeStyle,
  background: "rgba(59, 130, 246, 0.10)",
  color: "#1d4ed8",
};

const marginBadgeStyle: React.CSSProperties = {
  ...badgeStyle,
  padding: "4px 10px",
  background: "rgba(34, 197, 94, 0.12)",
  color: "#166534",
  fontWeight: 800,
};

const smallButton = (background: string): React.CSSProperties => ({
  padding: "5px 8px",
  background,
  color: "white",
  border: "none",
  borderRadius: 6,
  cursor: "pointer",
});

/** Interruptor verde Ativo/Inativo (igual ao de Modelos). */
function Interruptor({
  ligado,
  onClick,
  rotulo,
}: {
  ligado: boolean;
  onClick: () => void;
  rotulo: string;
}) {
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

export default function Kits() {
  const { canEdit, canDelete } = useAuth();
  const { pedirExclusao, janelaExclusao } = useExclusao(authFetch);
  const [kits, setKits] = useState<Kit[]>([]);
  const [modelos, setModelos] = useState<ModeloResumo[]>([]);
  const [custosModelos, setCustosModelos] = useState<Record<number, number>>({});
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [mostrarAtivos, setMostrarAtivos] = useState(true);
  const cadastro = useCadastroEmJanela<FormState>(novoFormulario);
  const { form, setForm, editandoId } = cadastro;
  const [mensagem, setMensagem] = useState<{ texto: string; erro: boolean } | null>(null);
  const nomeRef = useRef<HTMLInputElement>(null);

  async function carregar() {
    try {
      const [kitsRes, modelosRes] = await Promise.all([
        authFetch("/api/kits"),
        authFetch("/api/modelos"),
      ]);
      if (!kitsRes.ok) throw new Error(await lerErro(kitsRes, "Falha ao carregar kits."));
      if (!modelosRes.ok) throw new Error(await lerErro(modelosRes, "Falha ao carregar modelos."));
      const kitsData = await kitsRes.json();
      const modelosData: ModeloResumo[] = await modelosRes.json();
      setKits(kitsData.kits ?? []);
      setCustosModelos(kitsData.custosModelos ?? {});
      setModelos([...modelosData].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
    } catch (error) {
      setMensagem({ texto: error instanceof Error ? error.message : "Falha ao carregar.", erro: true });
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  const modeloPorId = useMemo(() => new Map(modelos.map((m) => [m.id, m])), [modelos]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return kits
      .filter((kit) => kit.ativo === mostrarAtivos)
      .filter(
        (kit) =>
          !termo ||
          kit.nome.toLowerCase().includes(termo) ||
          kit.itens.some((item) => item.modelo.nome.toLowerCase().includes(termo)),
      );
  }, [kits, busca, mostrarAtivos]);

  // Prévia ao vivo do formulário.
  const componentesForm = form.itens
    .map((item) => ({
      modeloId: Number(item.modeloId),
      quantidade: Math.max(Math.round(Number(item.quantidade) || 0), 0),
    }))
    .filter((item) => item.modeloId > 0 && item.quantidade > 0)
    .map((item) => ({ ...item, precoReferencia: modeloPorId.get(item.modeloId)?.valorVendido ?? 0 }));
  const previa = resumoKit(
    componentesForm,
    parseCurrencyInput(form.valorVendido),
    parseCurrencyInput(form.custoExtra),
    custosModelos,
  );

  function novo() {
    cadastro.abrirNovo();
    setMensagem(null);
    requestAnimationFrame(() => nomeRef.current?.focus());
  }

  function editar(kit: Kit) {
    cadastro.abrirEdicao(kit.id, {
      nome: kit.nome,
      valorVendido: formatCurrencyInput(kit.valorVendido, 2),
      custoExtra: kit.custoExtra ? formatCurrencyInput(kit.custoExtra, 2) : "",
      obsCustoExtra: kit.obsCustoExtra ?? "",
      ativo: kit.ativo,
      itens: kit.itens.map((item) => ({
        modeloId: String(item.modeloId),
        quantidade: String(item.quantidade),
      })),
    });
    setMensagem(null);
  }

  function cancelar() {
    cadastro.fechar();
  }

  function alterarItem(index: number, campo: keyof ItemForm, valor: string) {
    setForm((prev) => ({
      ...prev,
      itens: prev.itens.map((item, i) => (i === index ? { ...item, [campo]: valor } : item)),
    }));
  }

  function salvar(event: FormEvent) {
    event.preventDefault();
    void cadastro.salvar(async () => {
      const res = await authFetch(editandoId ? `/api/kits?id=${editandoId}` : "/api/kits", {
        method: editandoId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: form.nome,
          valorVendido: parseCurrencyInput(form.valorVendido),
          custoExtra: parseCurrencyInput(form.custoExtra),
          obsCustoExtra: form.obsCustoExtra,
          ativo: form.ativo,
          itens: componentesForm.map(({ modeloId, quantidade }) => ({ modeloId, quantidade })),
        }),
      });
      if (!res.ok) return erroDaResposta(res, "Não foi possível salvar o kit.");
      setMensagem({ texto: editandoId ? "Kit atualizado com sucesso." : "Kit cadastrado com sucesso.", erro: false });
      await carregar();
      return null;
    });
  }

  function excluir(kit: Kit) {
    pedirExclusao({
      alvo: {
        titulo: "Excluir kit",
        descricao: `Kit nº ${kit.id} · ${kit.nome} · ${kit.itens.map((item) => `${item.quantidade}x ${item.modelo.nome}`).join(" + ")}`,
        aviso: "As vendas já feitas com este kit não mudam.",
        botao: "Excluir kit",
      },
      url: `/api/kits?id=${kit.id}`,
      aoExcluir: async () => {
        if (editandoId === kit.id) cancelar();
        setMensagem({ texto: "Kit excluído.", erro: false });
        await carregar();
      },
    });
  }

  const moedaProps = (chave: "valorVendido" | "custoExtra") => ({
    value: form[chave],
    inputMode: "decimal" as const,
    placeholder: "0,00",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((prev) => ({ ...prev, [chave]: sanitizeCurrencyInput(e.target.value, 2) })),
    onBlur: () =>
      setForm((prev) => ({
        ...prev,
        [chave]: prev[chave] ? formatCurrencyInput(prev[chave], 2) : "",
      })),
    style: fieldStyle(false),
  });

  const totalAtivos = kits.filter((kit) => kit.ativo).length;

  return (
    <div>
      {janelaExclusao}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h2>Kits</h2>
        {canEdit && (
          <button
            type="button"
            onClick={novo}
            style={{ padding: "10px 18px", background: COLORS.newButtonGradient, color: "white", border: "none", borderRadius: 999, cursor: "pointer", fontWeight: 700 }}
          >
            + Novo kit
          </button>
        )}
      </div>
      <p>
        Monte kits com os modelos já cadastrados. Na venda, o kit é separado nos
        modelos com o preço dividido, e os relatórios por produto continuam certos.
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

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 20, marginTop: 20 }}>
        {cadastro.aberto && (
          <JanelaCadastro
            titulo={editandoId ? `Editar kit nº ${editandoId}` : "Novo kit"}
            subtitulo="Escolha os modelos, o preço do kit e o custo extra da embalagem."
            formId="form-kit"
            salvando={cadastro.salvando}
            alterado={cadastro.alterado}
            onFechar={cancelar}
            textoSalvar={editandoId ? "Atualizar kit" : "Salvar kit"}
          >
            {cadastro.erro && <ErroNaJanela texto={cadastro.erro} />}
            <form id="form-kit" onSubmit={salvar} style={{ display: "grid", gap: 14 }}>
              {/* Dados do kit */}
              <div style={sectionCardStyle}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
                  <label style={fieldLabelStyle}>
                    Nome do kit
                    <input
                      ref={nomeRef}
                      required
                      value={form.nome}
                      onChange={(e) => setForm((prev) => ({ ...prev, nome: e.target.value }))}
                      placeholder="Ex.: Kit Momento Meu"
                      style={fieldStyle(false)}
                    />
                  </label>
                  <label style={fieldLabelStyle}>
                    Preço de venda (R$)
                    <input required {...moedaProps("valorVendido")} />
                  </label>
                  <label style={fieldLabelStyle}>
                    Custo extra do kit (R$)
                    <input {...moedaProps("custoExtra")} />
                    <span style={hintStyle}>Caixa, fita, cartão… o que não está nos modelos.</span>
                  </label>
                  <label style={fieldLabelStyle}>
                    O que é o custo extra
                    <input
                      value={form.obsCustoExtra}
                      onChange={(e) => setForm((prev) => ({ ...prev, obsCustoExtra: e.target.value }))}
                      placeholder="Ex.: caixa MDF + fita"
                      style={fieldStyle(false)}
                    />
                  </label>
                </div>
              </div>

              {/* Modelos do kit */}
              <div style={sectionCardStyle}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 10,
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <strong style={{ color: COLORS.primaryDark, fontSize: 14 }}>Modelos do kit</strong>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, itens: [...prev.itens, { modeloId: "", quantidade: "1" }] }))
                    }
                    style={{
                      padding: "6px 14px",
                      background: COLORS.newButtonGradient,
                      color: "white",
                      border: "none",
                      borderRadius: 999,
                      cursor: "pointer",
                      fontWeight: 600,
                    }}
                  >
                    + Adicionar modelo
                  </button>
                </div>

                <div style={{ display: "grid", gap: 8 }}>
                  {form.itens.map((item, index) => (
                    <div
                      key={index}
                      style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}
                    >
                      <label style={{ ...fieldLabelStyle, flex: "0 1 380px", minWidth: 220 }}>
                        Modelo
                        <select
                          value={item.modeloId}
                          onChange={(e) => alterarItem(index, "modeloId", e.target.value)}
                          style={fieldStyle(false)}
                        >
                          <option value="">Escolha</option>
                          {modelos
                            .filter((m) => m.ativo || String(m.id) === item.modeloId)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.nome} — {formatCurrency(m.valorVendido)}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label style={{ ...fieldLabelStyle, width: 80 }}>
                        Qtd
                        <input
                          type="number"
                          min={1}
                          value={item.quantidade}
                          onChange={(e) => alterarItem(index, "quantidade", e.target.value)}
                          style={fieldStyle(false)}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={form.itens.length <= 1}
                        onClick={() =>
                          setForm((prev) => ({ ...prev, itens: prev.itens.filter((_, i) => i !== index) }))
                        }
                        style={{
                          ...smallButton(
                            form.itens.length <= 1 ? COLORS.gray : COLORS.dangerLight,
                          ),
                          padding: "8px 12px",
                          cursor: form.itens.length <= 1 ? "not-allowed" : "pointer",
                        }}
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Prévia */}
              <div
                style={{
                  ...sectionCardStyle,
                  display: "flex",
                  gap: 10,
                  flexWrap: "wrap",
                  alignItems: "center",
                  fontSize: 13,
                }}
              >
                <span>
                  Avulso sairia <span style={priceBadgeStyle}>{formatCurrency(previa.avulso)}</span>
                </span>
                {previa.descontoAvulso != null && previa.descontoAvulso > 0 && (
                  <span style={{ color: COLORS.grayText }}>
                    (kit {formatPercent(previa.descontoAvulso)} mais barato)
                  </span>
                )}
                <span>
                  · Custo <span style={priceBadgeStyle}>{previa.custo == null ? "—" : formatCurrency(previa.custo)}</span>
                </span>
                <span>
                  · Lucro <span style={priceBadgeStyle}>{previa.lucro == null ? "—" : formatCurrency(previa.lucro)}</span>
                </span>
                <span>
                  · Margem <span style={marginBadgeStyle}>{previa.margem == null ? "—" : formatPercent(previa.margem)}</span>
                </span>
              </div>

              {/* Status disponível no cadastro e na edição (kit novo começa ativo). */}
              <label style={{ display: "block" }}>
                  Status do kit
                  <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8 }}>
                    <Interruptor
                      ligado={form.ativo}
                      rotulo={form.ativo ? "Kit ativo" : "Kit inativo"}
                      onClick={() => setForm((prev) => ({ ...prev, ativo: !prev.ativo }))}
                    />
                    <span>{form.ativo ? "Ativo" : "Inativo"}</span>
                    <span style={{ ...hintStyle, marginTop: 0 }}>
                      Inativo não aparece no lançamento de venda.
                    </span>
                  </div>
                </label>

            </form>
          </JanelaCadastro>
        )}

        {/* Lista */}
        <div style={{ ...cardStyle, padding: 20, boxShadow: COLORS.cardShadow }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 16,
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div>
              <h3 style={{ marginBottom: 4 }}>Kits cadastrados</h3>
              <div style={{ color: COLORS.grayText, fontSize: 14 }}>Total de kits: {totalAtivos}</div>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, color: "rgb(120, 53, 15)" }}>
              <span>{mostrarAtivos ? "Ativos" : "Inativos"}</span>
              <Interruptor
                ligado={mostrarAtivos}
                rotulo={mostrarAtivos ? "Filtro em ativos" : "Filtro em inativos"}
                onClick={() => setMostrarAtivos((prev) => !prev)}
              />
            </label>
          </div>

          <div style={{ marginBottom: 16 }}>
            <input
              type="text"
              placeholder="Buscar kit ou modelo..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              style={{
                width: "100%",
                padding: 10,
                border: "1px solid rgb(167, 117, 75)",
                borderRadius: 6,
                background: COLORS.white,
              }}
            />
          </div>

          {carregando ? (
            <p>Carregando…</p>
          ) : filtrados.length === 0 ? (
            <p>
              {busca
                ? "Nenhum kit encontrado para essa busca."
                : mostrarAtivos
                  ? "Nenhum kit ativo cadastrado ainda."
                  : "Nenhum kit inativo."}
            </p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 800, fontSize: 11.5 }}>
                <thead style={{ background: "rgba(255,255,255,0.35)" }}>
                  <tr>
                    <th style={{ ...thStyle, width: 48 }} title="Número do kit">Nº</th>
                    <th style={thStyle}>Ações</th>
                    <th style={thStyle}>Kit</th>
                    <th style={thStyle}>Modelos</th>
                    <th style={thStyle}>Avulso</th>
                    <th style={thStyle}>Preço do kit</th>
                    <th style={thStyle}>Custo</th>
                    <th style={thStyle}>Lucro</th>
                    <th style={thStyle}>Margem</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((kit, index) => {
                    const r = resumoKit(
                      kit.itens.map((item) => ({
                        modeloId: item.modeloId,
                        quantidade: item.quantidade,
                        precoReferencia: item.modelo.valorVendido,
                      })),
                      kit.valorVendido,
                      kit.custoExtra,
                      custosModelos,
                    );
                    return (
                      <tr
                        key={kit.id}
                        style={{
                          background: kit.ativo
                            ? index % 2 === 0
                              ? COLORS.tableRowEven
                              : COLORS.tableRowOdd
                            : index % 2 === 0
                              ? "#f3f4f6"
                              : "#e5e7eb",
                        }}
                      >
                        <td style={{ ...tdStyle, fontWeight: 700, color: COLORS.grayTextAlt }}>{kit.id}</td>
                        <td style={{ ...tdStyle, padding: 8, whiteSpace: "nowrap" }}>
                          <div style={{ display: "flex", justifyContent: "center", gap: 6 }}>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => editar(kit)}
                                aria-label={`Editar kit ${kit.nome}`}
                                style={smallButton(COLORS.primary)}
                              >
                                Editar
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => void excluir(kit)}
                                aria-label={`Excluir kit ${kit.nome}`}
                                style={smallButton(COLORS.dangerLight)}
                              >
                                Excluir
                              </button>
                            )}
                          </div>
                        </td>
                        <td style={{ ...tdStyle, fontWeight: 700 }}>{kit.nome}</td>
                        <td style={{ ...tdStyle, textAlign: "left" }}>
                          {kit.itens.map((item) => `${item.quantidade}x ${item.modelo.nome}`).join(" + ")}
                          {kit.custoExtra > 0 && (
                            <div style={{ fontSize: 11, color: COLORS.grayText }}>
                              + {formatCurrency(kit.custoExtra)} {kit.obsCustoExtra ? `(${kit.obsCustoExtra})` : "de custo extra"}
                            </div>
                          )}
                        </td>
                        <td style={tdStyle}>
                          <span style={priceBadgeStyle}>{formatCurrency(r.avulso)}</span>
                        </td>
                        <td style={tdStyle}>
                          <span style={priceBadgeStyle}>{formatCurrency(kit.valorVendido)}</span>
                        </td>
                        <td style={tdStyle}>
                          <span style={priceBadgeStyle}>{r.custo == null ? "—" : formatCurrency(r.custo)}</span>
                        </td>
                        <td style={tdStyle}>
                          <span style={priceBadgeStyle}>{r.lucro == null ? "—" : formatCurrency(r.lucro)}</span>
                        </td>
                        <td style={tdStyle}>
                          <span style={marginBadgeStyle}>{r.margem == null ? "—" : formatPercent(r.margem)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
