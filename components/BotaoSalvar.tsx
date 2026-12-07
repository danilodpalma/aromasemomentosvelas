// components/BotaoSalvar.tsx
// Botão de salvar padrão do sistema: enquanto salva fica travado (não aceita
// outro clique) e mostra "Salvando…" com um indicador girando. Evita o envio
// duplicado quando o servidor demora a responder.
import { COLORS } from "../styles/theme";

export default function BotaoSalvar({
  salvando,
  children,
  textoSalvando = "Salvando…",
  form,
  disabled = false,
  onClick,
  type = "submit",
}: {
  salvando: boolean;
  children: React.ReactNode;
  textoSalvando?: string;
  /** id do <form> que este botão envia (quando fica fora dele, ex.: rodapé da janela). */
  form?: string;
  disabled?: boolean;
  onClick?: () => void;
  type?: "submit" | "button";
}) {
  const bloqueado = salvando || disabled;
  return (
    <button
      type={type}
      form={form}
      onClick={onClick}
      disabled={bloqueado}
      aria-busy={salvando}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        minWidth: 150,
        padding: "10px 18px",
        background: bloqueado ? COLORS.gray : `linear-gradient(135deg, ${COLORS.buttonGradientFrom} 0%, ${COLORS.buttonGradientTo} 100%)`,
        color: "white",
        border: "none",
        borderRadius: 999,
        cursor: bloqueado ? "not-allowed" : "pointer",
        fontWeight: 700,
        fontSize: 14,
      }}
    >
      {salvando && <span className="girando" aria-hidden="true" />}
      {salvando ? textoSalvando : children}
    </button>
  );
}
