// components/ConfirmarExclusao.tsx
// Janela de exclusão usada em todas as telas: mostra o que vai ser excluído,
// pede o motivo (obrigatório) e só então exclui. O motivo fica registrado em
// Configurações › Exclusões, com quem excluiu e uma cópia dos dados.
import { useEffect, useRef, useState } from "react";
import { COLORS } from "../styles/theme";
import { MOTIVO_MINIMO, validarMotivo } from "../lib/exclusoes";

export type AlvoExclusao = {
  /** Ex.: "Excluir venda" */
  titulo: string;
  /** O que será excluído, ex.: "Venda de Grazi · 11/02/2026 · R$ 59,90" */
  descricao: string;
  /** Linha extra de detalhe, ex.: os itens da venda. */
  detalhe?: string;
  /** Consequência, ex.: "Os itens voltam ao estoque de produtos prontos." */
  aviso?: string;
  /** Texto do botão, ex.: "Excluir venda" (padrão: "Excluir") */
  botao?: string;
};

export default function ConfirmarExclusao({
  alvo,
  onConfirmar,
  onFechar,
}: {
  alvo: AlvoExclusao;
  /** Exclui de fato; devolve a mensagem de erro, ou null se deu certo. */
  onConfirmar: (motivo: string) => Promise<string | null>;
  onFechar: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const campoRef = useRef<HTMLTextAreaElement>(null);
  const valido = validarMotivo(motivo) != null;

  useEffect(() => {
    campoRef.current?.focus();
    function aoTeclar(event: KeyboardEvent) {
      if (event.key === "Escape" && !enviando) onFechar();
    }
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [enviando, onFechar]);

  async function confirmar() {
    const texto = validarMotivo(motivo);
    if (!texto || enviando) return;
    setEnviando(true);
    setErro("");
    const falha = await onConfirmar(texto);
    setEnviando(false);
    if (falha) setErro(falha);
  }

  return (
    <div
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !enviando) onFechar();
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
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmar-exclusao-titulo"
        style={{
          width: "100%",
          maxWidth: 460,
          background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
          border: COLORS.cardBorder,
          borderRadius: 16,
          boxShadow: COLORS.cardShadowLarge,
          padding: 20,
          display: "grid",
          gap: 14,
        }}
      >
        <h3 id="confirmar-exclusao-titulo" style={{ margin: 0, color: "#b91c1c" }}>
          🗑 {alvo.titulo}
        </h3>

        <div style={{ background: "rgba(255,255,255,0.7)", borderRadius: 10, padding: 12, lineHeight: 1.5 }}>
          <strong style={{ color: COLORS.primaryDark }}>{alvo.descricao}</strong>
          {alvo.detalhe && <div style={{ marginTop: 4, fontSize: 13, color: COLORS.grayTextAlt }}>{alvo.detalhe}</div>}
          {alvo.aviso && <div style={{ marginTop: 6, fontSize: 13, color: "#92400e" }}>{alvo.aviso}</div>}
        </div>

        <label style={{ display: "grid", gap: 6, fontWeight: 600, color: COLORS.primaryDark }}>
          Motivo da exclusão *
          <textarea
            ref={campoRef}
            rows={3}
            value={motivo}
            maxLength={500}
            disabled={enviando}
            placeholder="Ex.: lançada em duplicidade, cliente desistiu, cadastro de teste…"
            onChange={(e) => setMotivo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void confirmar();
            }}
            style={{
              padding: "8px 10px",
              border: "1px solid rgb(167, 117, 75)",
              borderRadius: 8,
              background: COLORS.white,
              font: "inherit",
              fontWeight: 400,
              resize: "vertical",
            }}
          />
          <span style={{ fontSize: 12, fontWeight: 400, color: COLORS.grayText }}>
            Obrigatório (mínimo {MOTIVO_MINIMO} letras). Fica registrado em Configurações › Exclusões, com quem
            excluiu e uma cópia dos dados.
          </span>
        </label>

        {erro && (
          <div role="alert" style={{ padding: 10, borderRadius: 8, background: "#fef2f2", color: COLORS.danger, fontWeight: 600 }}>
            {erro}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={onFechar}
            disabled={enviando}
            style={{
              padding: "9px 16px",
              borderRadius: 999,
              border: "1px solid rgb(167, 117, 75)",
              background: COLORS.white,
              color: COLORS.primaryDark,
              fontWeight: 600,
              cursor: enviando ? "not-allowed" : "pointer",
            }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void confirmar()}
            disabled={!valido || enviando}
            style={{
              padding: "9px 16px",
              borderRadius: 999,
              border: "none",
              background: !valido || enviando ? COLORS.gray : COLORS.dangerLight,
              color: COLORS.white,
              fontWeight: 700,
              cursor: !valido || enviando ? "not-allowed" : "pointer",
            }}
          >
            {enviando ? "Excluindo…" : alvo.botao ?? "Excluir"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Exclui pela API mandando o motivo. Devolve a mensagem de erro do servidor,
 * ou null se deu certo.
 */
export async function excluirComMotivo(
  fetcher: (url: string, init?: RequestInit) => Promise<Response>,
  url: string,
  motivo: string,
): Promise<string | null> {
  const res = await fetcher(url, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ motivo }),
  });
  if (res.ok) return null;
  try {
    const data = await res.json();
    return typeof data?.error === "string" ? data.error : "Não foi possível excluir.";
  } catch {
    return "Não foi possível excluir.";
  }
}

type PedidoExclusao = {
  alvo: AlvoExclusao;
  url: string;
  /** O que fazer depois de excluir (atualizar a lista, mensagem...). */
  aoExcluir: () => void | Promise<void>;
};

/**
 * Atalho para as telas: `pedirExclusao({ alvo, url, aoExcluir })` abre a
 * janela; `janelaExclusao` é o elemento a renderizar na página.
 */
export function useExclusao(fetcher: (url: string, init?: RequestInit) => Promise<Response>) {
  const [pedido, setPedido] = useState<PedidoExclusao | null>(null);
  const janelaExclusao = pedido ? (
    <ConfirmarExclusao
      alvo={pedido.alvo}
      onFechar={() => setPedido(null)}
      onConfirmar={async (motivo) => {
        const erro = await excluirComMotivo(fetcher, pedido.url, motivo);
        if (erro) return erro;
        setPedido(null);
        await pedido.aoExcluir();
        return null;
      }}
    />
  ) : null;
  return { pedirExclusao: setPedido, janelaExclusao };
}
