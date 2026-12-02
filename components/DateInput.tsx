// components/DateInput.tsx
// Campo de data sempre no formato brasileiro (dd/mm/aaaa), independente do
// idioma do navegador. O valor de entrada/saída continua "AAAA-MM-DD", igual
// ao <input type="date">, então substitui o campo nativo sem mudar o resto.
// O botão 📅 abre o calendário nativo do navegador.
import { useEffect, useRef, useState } from "react";

function isoToBr(iso: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

/** "dd/mm/aaaa" → "AAAA-MM-DD", ou null se a data não existir. */
function brToIso(text: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1900 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${yyyy}-${mm}-${dd}`;
}

function maskDigits(raw: string) {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length > 4) return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
  if (digits.length > 2) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return digits;
}

type DateInputProps = {
  value: string;
  onChange: (value: string) => void;
  style?: React.CSSProperties;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  "aria-label"?: string;
};

export default function DateInput({
  value,
  onChange,
  style,
  disabled,
  required,
  id,
  "aria-label": ariaLabel,
}: DateInputProps) {
  const [text, setText] = useState(isoToBr(value));
  const [invalid, setInvalid] = useState(false);
  const pickerRef = useRef<HTMLInputElement>(null);

  // Mantém o texto em sincronia quando o valor muda por fora (ex: limpar filtros).
  useEffect(() => {
    setText((current) => (brToIso(current) === value ? current : isoToBr(value)));
    setInvalid(false);
  }, [value]);

  function handleText(raw: string) {
    const masked = maskDigits(raw);
    setText(masked);
    if (masked === "") {
      setInvalid(false);
      if (value !== "") onChange("");
      return;
    }
    if (masked.length === 10) {
      const iso = brToIso(masked);
      setInvalid(iso === null);
      if (iso && iso !== value) onChange(iso);
    } else {
      setInvalid(false);
    }
  }

  function handleBlur() {
    // Data incompleta ou inválida volta para o último valor válido.
    if (text !== "" && brToIso(text) === null) {
      setText(isoToBr(value));
      setInvalid(false);
    }
  }

  function openPicker() {
    const picker = pickerRef.current;
    if (!picker) return;
    try {
      picker.showPicker();
    } catch {
      picker.focus();
      picker.click();
    }
  }

  return (
    <div style={{ position: "relative", display: "block", width: style?.width }}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/aaaa"
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        title={invalid ? "Data inválida" : undefined}
        value={text}
        disabled={disabled}
        required={required}
        onChange={(e) => handleText(e.target.value)}
        onBlur={handleBlur}
        style={{
          ...style,
          width: "100%",
          paddingRight: 34,
          ...(invalid ? { borderColor: "#dc2626", outlineColor: "#dc2626" } : null),
        }}
      />
      <button
        type="button"
        onClick={openPicker}
        disabled={disabled}
        aria-label="Abrir calendário"
        title="Abrir calendário"
        tabIndex={-1}
        style={{
          position: "absolute",
          right: 4,
          top: "50%",
          transform: "translateY(-50%)",
          border: "none",
          background: "transparent",
          cursor: disabled ? "default" : "pointer",
          fontSize: 15,
          lineHeight: 1,
          padding: 4,
          opacity: disabled ? 0.4 : 1,
        }}
      >
        📅
      </button>
      {/* Campo nativo invisível, só para mostrar o calendário. */}
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        style={{
          position: "absolute",
          right: 0,
          bottom: 0,
          width: 1,
          height: 1,
          opacity: 0,
          border: 0,
          padding: 0,
          pointerEvents: "none",
        }}
      />
    </div>
  );
}
