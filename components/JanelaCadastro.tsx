// components/JanelaCadastro.tsx
// Janela padrão de cadastro/edição: escurece o fundo, rola por dentro e mantém
// Cancelar/Salvar sempre visíveis no rodapé. Se houver alterações não salvas,
// fechar (Esc, clique fora ou Cancelar) pergunta antes de descartar.
import { useEffect, useState } from "react";
import { COLORS } from "../styles/theme";
import BotaoSalvar from "./BotaoSalvar";

export default function JanelaCadastro({
  titulo,
  subtitulo,
  formId,
  salvando,
  alterado,
  onFechar,
  textoSalvar = "Salvar",
  largura = "media",
  children,
}: {
  titulo: string;
  subtitulo?: string;
  /** id do <form> que está dentro da janela (o botão Salvar o envia). */
  formId: string;
  salvando: boolean;
  /** true se há algo digitado que ainda não foi salvo. */
  alterado: boolean;
  onFechar: () => void;
  textoSalvar?: string;
  /** media ≈ 720px · larga ≈ 1100px (formulários grandes como Vendas e Modelos). */
  largura?: "media" | "larga";
  children: React.ReactNode;
}) {
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);

  function pedirFechar() {
    if (salvando) return;
    if (alterado) setConfirmarDescarte(true);
    else onFechar();
  }

  useEffect(() => {
    function aoTeclar(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (confirmarDescarte) setConfirmarDescarte(false);
      else pedirFechar();
    }
    document.addEventListener("keydown", aoTeclar);
    // Trava a rolagem da página atrás da janela.
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      document.body.style.overflow = anterior;
    };
  });

  return (
    <div
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) pedirFechar();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 900,
        background: "rgba(40, 24, 10, 0.45)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "24px 12px",
        overflowY: "auto",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${formId}-titulo`}
        className="janela-cadastro"
        style={{
          width: "100%",
          maxWidth: largura === "larga" ? 1100 : 720,
          maxHeight: "calc(100vh - 48px)",
          display: "flex",
          flexDirection: "column",
          background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
          border: COLORS.cardBorder,
          borderRadius: 16,
          boxShadow: "0 24px 60px rgba(40, 24, 10, 0.35)",
          overflow: "hidden",
        }}
      >
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
            padding: "16px 20px 12px",
            borderBottom: "1px solid rgba(166, 116, 71, 0.2)",
          }}
        >
          <div>
            <h3 id={`${formId}-titulo`} style={{ margin: 0, color: COLORS.primaryDark }}>
              {titulo}
            </h3>
            {subtitulo && <p style={{ margin: "4px 0 0", fontSize: 13, color: COLORS.primaryDarkAlt }}>{subtitulo}</p>}
          </div>
          <button
            type="button"
            onClick={pedirFechar}
            aria-label="Fechar"
            disabled={salvando}
            style={{
              background: "none",
              border: "none",
              fontSize: 22,
              lineHeight: 1,
              cursor: salvando ? "not-allowed" : "pointer",
              color: COLORS.primaryDark,
              padding: 4,
            }}
          >
            ×
          </button>
        </header>

        <div style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}>{children}</div>

        <footer
          style={{
            display: "flex",
            justifyContent: "flex-end",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            padding: "12px 20px",
            borderTop: "1px solid rgba(166, 116, 71, 0.2)",
            background: "rgba(255,255,255,0.45)",
          }}
        >
          {confirmarDescarte ? (
            <>
              <span style={{ fontWeight: 600, color: "#92400e", marginRight: "auto" }}>
                Descartar as alterações não salvas?
              </span>
              <button
                type="button"
                onClick={() => setConfirmarDescarte(false)}
                style={botaoSecundario}
              >
                Continuar editando
              </button>
              <button
                type="button"
                onClick={onFechar}
                style={{ ...botaoSecundario, background: COLORS.dangerLight, color: "white", border: "none" }}
              >
                Descartar
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={pedirFechar} disabled={salvando} style={botaoSecundario}>
                Cancelar
              </button>
              <BotaoSalvar salvando={salvando} form={formId}>
                {textoSalvar}
              </BotaoSalvar>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}

const botaoSecundario: React.CSSProperties = {
  padding: "9px 16px",
  borderRadius: 999,
  border: "1px solid rgb(167, 117, 75)",
  background: COLORS.white,
  color: COLORS.primaryDark,
  fontWeight: 600,
  cursor: "pointer",
};

/** Erro mostrado no topo da janela (a mensagem da página fica atrás dela). */
export function ErroNaJanela({ texto }: { texto: string }) {
  return (
    <div
      role="alert"
      style={{
        marginBottom: 12,
        padding: 12,
        borderRadius: 8,
        background: "#fef2f2",
        border: "1px solid #fecaca",
        color: "#b91c1c",
        fontWeight: 600,
      }}
    >
      {texto}
    </div>
  );
}
