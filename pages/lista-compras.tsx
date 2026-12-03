// pages/lista-compras.tsx
// Estoque → Lista de compras: insumos controlados abaixo do estoque mínimo,
// agrupados por fornecedor, com quantidade sugerida (editável), custo estimado
// e o pedido pronto para copiar, imprimir ou mandar pelo WhatsApp.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { authFetch } from "../lib/apiClient";
import { COLORS } from "../styles/theme";
import { whatsappDigits } from "../lib/clientes";
import { converterQuantidade } from "../lib/estoqueInsumos";
import {
  montarListaCompras,
  quantidadeLegivel,
  textoPedido,
  type GrupoCompra,
  type InsumoParaCompra,
} from "../lib/listaCompras";

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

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
const botao = (background: string): React.CSSProperties => ({
  padding: "7px 12px",
  background,
  color: "white",
  border: "none",
  borderRadius: 999,
  cursor: "pointer",
  fontWeight: 600,
  whiteSpace: "nowrap",
  textDecoration: "none",
  display: "inline-block",
});

export default function ListaCompras() {
  const [insumos, setInsumos] = useState<InsumoParaCompra[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  // Ajustes da tela: quantidade digitada e itens desmarcados (por insumo).
  const [quantidades, setQuantidades] = useState<Record<number, string>>({});
  const [fora, setFora] = useState<Set<number>>(new Set());
  const [copiado, setCopiado] = useState<string | null>(null);

  useEffect(() => {
    authFetch("/api/estoque-insumos")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Falha ao carregar.");
        setInsumos(data.insumos ?? []);
      })
      .catch((e) => setErro(e instanceof Error ? e.message : "Falha ao carregar."))
      .finally(() => setCarregando(false));
  }, []);

  const grupos = useMemo(() => montarListaCompras(insumos), [insumos]);

  /** Grupo com as quantidades ajustadas e sem os itens desmarcados. */
  function grupoAjustado(grupo: GrupoCompra): GrupoCompra {
    const itens = grupo.itens
      .filter((i) => !fora.has(i.insumoId))
      .map((i) => {
        const digitado = quantidades[i.insumoId];
        const valor = digitado != null ? converterQuantidade(digitado, i.unidade) : null;
        if (valor == null || valor <= 0) return i;
        const insumo = insumos.find((x) => x.id === i.insumoId);
        const conteudo = insumo?.controle === "embalagem" ? insumo.conteudoEmbalagem : null;
        return {
          ...i,
          sugerido: valor,
          embalagens: conteudo ? Math.ceil(valor / conteudo) : i.embalagens,
          custoEstimado: valor * (insumo?.unitCost || 0),
        };
      });
    return { ...grupo, itens, total: itens.reduce((s, i) => s + i.custoEstimado, 0) };
  }

  async function copiar(grupo: GrupoCompra) {
    const texto = textoPedido(grupoAjustado(grupo));
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(grupo.fornecedor);
      setTimeout(() => setCopiado(null), 2500);
    } catch {
      window.prompt("Copie o pedido:", texto);
    }
  }

  function linkWhatsapp(grupo: GrupoCompra) {
    const texto = encodeURIComponent(textoPedido(grupoAjustado(grupo)));
    const numero = whatsappDigits(grupo.contato);
    return numero ? `https://wa.me/${numero}?text=${texto}` : `https://wa.me/?text=${texto}`;
  }

  const totalGeral = grupos.reduce((s, g) => s + grupoAjustado(g).total, 0);
  const totalItens = grupos.reduce((s, g) => s + g.itens.length, 0);

  return (
    <div>
      <h2 className="no-print">Lista de compras</h2>
      <p className="no-print">
        Insumos controlados que estão <strong>abaixo do estoque mínimo</strong>, agrupados pelo fornecedor principal. A
        quantidade sugerida é a “quantidade padrão de compra” do insumo (ou o que falta para o mínimo) — dá para ajustar
        aqui antes de mandar o pedido.
      </p>

      {erro && (
        <div style={{ margin: "16px 0", padding: 14, background: "#fef2f2", border: "1px solid #fecaca", color: COLORS.danger }}>
          {erro}
        </div>
      )}

      {carregando ? (
        <p>Carregando…</p>
      ) : grupos.length === 0 ? (
        <div style={{ ...cardStyle, marginTop: 20 }}>
          <p style={{ margin: 0 }}>
            Nada para comprar agora. 🎉 Os insumos aparecem aqui quando ficam abaixo do estoque mínimo — defina o mínimo no
            cadastro do insumo ou em{" "}
            <Link href="/estoque" style={{ color: COLORS.primaryDark, fontWeight: 700 }}>
              Saldo de insumos
            </Link>
            .
          </p>
        </div>
      ) : (
        <>
          <div className="no-print" style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center", margin: "16px 0" }}>
            <span>
              <strong>{totalItens}</strong> insumo(s) · <strong>{grupos.length}</strong> fornecedor(es) · total estimado{" "}
              <strong>{reais(totalGeral)}</strong>
            </span>
            <button type="button" onClick={() => window.print()} style={botao(COLORS.primary)}>
              🖨 Imprimir lista
            </button>
          </div>

          <div style={{ display: "grid", gap: 20 }}>
            {grupos.map((grupo) => {
              const ajustado = grupoAjustado(grupo);
              return (
                <section key={grupo.fornecedor} style={cardStyle}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
                    <div>
                      <h3 style={{ margin: 0, color: COLORS.primaryDark }}>{grupo.fornecedor}</h3>
                      {grupo.contato && <div style={{ fontSize: 13, color: COLORS.grayText }}>{grupo.contato}</div>}
                    </div>
                    <div className="no-print" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button type="button" onClick={() => void copiar(grupo)} style={botao(COLORS.primary)}>
                        {copiado === grupo.fornecedor ? "✓ Copiado" : "Copiar pedido"}
                      </button>
                      <a href={linkWhatsapp(grupo)} target="_blank" rel="noreferrer" style={botao("#15803d")}>
                        💬 Enviar pelo WhatsApp
                      </a>
                    </div>
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead style={{ background: "rgba(255,255,255,0.35)" }}>
                        <tr>
                          <th className="no-print" style={thStyle}>Pedir</th>
                          <th style={{ ...thStyle, textAlign: "left" }}>Insumo</th>
                          <th style={thStyle}>Saldo</th>
                          <th style={thStyle}>Mínimo</th>
                          <th style={thStyle}>Comprar</th>
                          <th style={thStyle}>Custo estimado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {grupo.itens.map((item, index) => {
                          const insumo = insumos.find((i) => i.id === item.insumoId);
                          const porEmbalagem = insumo?.controle === "embalagem";
                          const unidadeControle = (v: number) =>
                            porEmbalagem ? `${v.toLocaleString("pt-BR")} emb.` : quantidadeLegivel(v, item.unidade);
                          const incluido = !fora.has(item.insumoId);
                          const final = ajustado.itens.find((i) => i.insumoId === item.insumoId);
                          return (
                            <tr
                              key={item.insumoId}
                              className={incluido ? undefined : "no-print"}
                              style={{
                                background: index % 2 === 0 ? COLORS.tableRowEven : COLORS.tableRowOdd,
                                opacity: incluido ? 1 : 0.45,
                              }}
                            >
                              <td className="no-print" style={tdStyle}>
                                <input
                                  type="checkbox"
                                  aria-label={`Incluir ${item.nome} no pedido`}
                                  checked={incluido}
                                  onChange={(e) =>
                                    setFora((prev) => {
                                      const next = new Set(prev);
                                      if (e.target.checked) next.delete(item.insumoId);
                                      else next.add(item.insumoId);
                                      return next;
                                    })
                                  }
                                />
                              </td>
                              <td style={{ ...tdStyle, textAlign: "left", fontWeight: 700 }}>{item.nome}</td>
                              <td style={{ ...tdStyle, color: item.saldo <= 0 ? "#b91c1c" : undefined }}>{unidadeControle(item.saldo)}</td>
                              <td style={tdStyle}>{unidadeControle(item.minimo)}</td>
                              <td style={tdStyle}>
                                <input
                                  className="no-print"
                                  inputMode="decimal"
                                  aria-label={`Quantidade de ${item.nome}`}
                                  value={quantidades[item.insumoId] ?? quantidadeLegivel(item.sugerido, item.unidade)}
                                  onChange={(e) => setQuantidades((prev) => ({ ...prev, [item.insumoId]: e.target.value }))}
                                  style={{ width: 110, padding: "4px 6px", border: "1px solid rgb(167, 117, 75)", borderRadius: 6, textAlign: "right" }}
                                />
                                <span className="so-impressao">{final ? quantidadeLegivel(final.sugerido, item.unidade) : ""}</span>
                                {final?.embalagens != null && (
                                  <div style={{ fontSize: 11, color: COLORS.grayText }}>{final.embalagens} emb.</div>
                                )}
                              </td>
                              <td style={tdStyle}>{final ? reais(final.custoEstimado) : "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ textAlign: "right", marginTop: 10, fontWeight: 700, color: COLORS.primaryDark }}>
                    Total estimado: {reais(ajustado.total)}
                  </div>
                </section>
              );
            })}
          </div>
          <p className="no-print" style={{ marginTop: 16, fontSize: 12.5, color: COLORS.grayText }}>
            Custo estimado = quantidade × custo médio atual do insumo. Ao receber, lance a compra em Estoque › Compras (com o
            fornecedor e a nota) para o estoque e o custo médio atualizarem.
          </p>
        </>
      )}
    </div>
  );
}
