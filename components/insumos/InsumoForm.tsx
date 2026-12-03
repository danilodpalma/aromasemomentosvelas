import { RefObject } from "react";
import { formatCurrencyInput, sanitizeCurrencyInput } from "../../lib/currency";
import { COLORS } from "../../styles/theme";
import { CATEGORIAS_INSUMO, CONTROLES, type CategoriaInsumo, type ControleInsumo } from "../../lib/estoqueInsumos";

export type InsumoFormState = {
  name: string;
  unit: string;
  productTypes: string[];
  purchaseCost: string;
  purchasedQuantity: string;
  description: string;
  active: boolean;
  isBase: boolean;
  // Estoque e compra
  controle: ControleInsumo;
  categoria: CategoriaInsumo;
  /** true quando o usuário escolheu o controle (não sobrescrever pela sugestão do nome). */
  controleManual: boolean;
  conteudoEmbalagem: string;
  estoqueMinimo: string;
  quantidadeCompra: string;
  fornecedorId: string;
  /** Recipiente: comprimento de pavio sugerido (cm). */
  pavioSugeridoCm: string;
};

export const CAMPOS_ESTOQUE_VAZIOS = {
  controle: "sem_controle" as ControleInsumo,
  categoria: "insumo" as CategoriaInsumo,
  controleManual: false,
  conteudoEmbalagem: "",
  estoqueMinimo: "",
  quantidadeCompra: "",
  fornecedorId: "",
  pavioSugeridoCm: "",
};

type Parameter = {
  id: number;
  name: string;
  category: string;
};

type Props = {
  formMode: "create" | "edit" | "idle";
  editingId: number | null;
  form: InsumoFormState;
  setForm: React.Dispatch<React.SetStateAction<InsumoFormState>>;
  unitOptions: Parameter[];
  productTypeOptions: Parameter[];
  fornecedores: { id: number; nome: string }[];
  nameInputRef: RefObject<HTMLInputElement>;
  onSubmit: (event: React.FormEvent) => void;
  onStartNew: () => void;
  onCancel: () => void;
};

export default function InsumoForm({
  formMode,
  editingId,
  form,
  setForm,
  unitOptions,
  productTypeOptions,
  fornecedores,
  nameInputRef,
  onSubmit,
  onStartNew,
  onCancel,
}: Props) {
  return (
    <div
      style={{
        background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
        padding: 18,
        borderRadius: 14,
        boxShadow: COLORS.cardShadow,
        border: COLORS.cardBorder,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <h3 style={{ margin: 0, color: COLORS.primaryDark }}>
          {editingId ? "Editar insumo" : "Novo insumo"}
        </h3>
        <button
          type="button"
          onClick={onStartNew}
          style={{
            padding: "8px 16px",
            background: COLORS.newButtonGradient,
            color: "white",
            border: "none",
            borderRadius: 999,
            cursor: "pointer",
            fontWeight: 600,
          }}
        >
          + Novo
        </button>
      </div>
      <form onSubmit={onSubmit}>
        <label style={{ display: "block", marginBottom: 12 }}>
          Nome do Insumo
          <input
            ref={nameInputRef}
            required
            disabled={formMode === "idle"}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            style={{
              width: "100%",
              marginTop: 6,
              padding: 8,
              background: COLORS.white,
              borderColor: COLORS.primary,
              borderWidth: 1,
              borderStyle: "solid",
              borderRadius: 6,
            }}
          />
        </label>
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginBottom: 12,
          }}
        >
          <input
            type="checkbox"
            disabled={formMode === "idle"}
            checked={Boolean(form.isBase)}
            onChange={(e) => setForm({ ...form, isBase: e.target.checked })}
          />
          <span>Base</span>
        </label>

        <label style={{ display: "block", marginBottom: 12 }}>
          Unidade
          <select
            disabled={formMode === "idle"}
            value={form.unit}
            onChange={(e) => setForm({ ...form, unit: e.target.value })}
            style={{
              width: "100%",
              marginTop: 6,
              padding: 8,
              background: COLORS.white,
              borderColor: COLORS.primary,
              borderWidth: 1,
              borderStyle: "solid",
              borderRadius: 6,
            }}
          >
            <option value="">Escolha a unidade</option>
            {(Array.isArray(unitOptions) ? unitOptions : []).map((option) => (
              <option key={option.id} value={option.name}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: "block", marginBottom: 12 }}>
          Tipo de produto aplicável
          <div
            style={{
              marginTop: 8,
              display: "grid",
              gap: 8,
              padding: 10,
              border: "1px solid rgba(167, 117, 75, 0.25)",
              borderRadius: 8,
              background: "rgba(255, 255, 255, 0.7)",
            }}
          >
            {(Array.isArray(productTypeOptions) ? productTypeOptions : [])
              .length === 0 && (
              <span style={{ color: "#888", fontSize: "0.95em" }}>
                Nenhum tipo de produto cadastrado.
              </span>
            )}

            {(Array.isArray(productTypeOptions) ? productTypeOptions : []).map(
              (option) => {
                const checked =
                  Array.isArray(form.productTypes) &&
                  form.productTypes.includes(option.name);

                return (
                  <label
                    key={option.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 10px",
                      background: checked
                        ? COLORS.primarySoftAlt
                        : "transparent",
                      borderRadius: 6,
                      cursor: formMode === "idle" ? "not-allowed" : "pointer",
                      color: formMode === "idle" ? "#8a8a8a" : "inherit",
                    }}
                  >
                    <input
                      type="checkbox"
                      disabled={formMode === "idle"}
                      checked={checked}
                      onChange={() => {
                        const value = option.name;
                        setForm((prev) => {
                          const current = Array.isArray(prev.productTypes)
                            ? prev.productTypes
                            : [];
                          return {
                            ...prev,
                            productTypes: current.includes(value)
                              ? current.filter((t: string) => t !== value)
                              : [...current, value],
                          };
                        });
                      }}
                    />
                    <span style={{ fontSize: "0.95em" }}>{option.name}</span>
                  </label>
                );
              },
            )}
          </div>
        </label>
        <label style={{ display: "block", marginBottom: 12 }}>
          Custo da compra (R$)
          <input
            type="text"
            required
            disabled={formMode === "idle"}
            value={form.purchaseCost}
            onChange={(e) =>
              setForm({
                ...form,
                purchaseCost: sanitizeCurrencyInput(e.target.value),
              })
            }
            onBlur={() =>
              setForm((prev) => ({
                ...prev,
                purchaseCost: prev.purchaseCost
                  ? formatCurrencyInput(prev.purchaseCost, 3)
                  : "",
              }))
            }
            style={{
              width: "100%",
              marginTop: 5,
              padding: 8,
              background: COLORS.white,
              borderColor: COLORS.primary,
              borderWidth: 1,
              borderStyle: "solid",
              borderRadius: 6,
            }}
          />
        </label>
        <label style={{ display: "block", marginBottom: 12 }}>
          Quantidade comprada
          <input
            type="number"
            required
            disabled={formMode === "idle"}
            value={form.purchasedQuantity}
            onChange={(e) =>
              setForm({ ...form, purchasedQuantity: e.target.value })
            }
            style={{
              width: "100%",
              marginTop: 6,
              padding: 8,
              background: COLORS.white,
              borderColor: COLORS.primary,
              borderWidth: 1,
              borderStyle: "solid",
              borderRadius: 6,
            }}
          />
        </label>
        <label style={{ display: "block", marginBottom: 12 }}>
          Descrição
          <input
            disabled={formMode === "idle"}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            style={{
              width: "100%",
              marginTop: 6,
              padding: 8,
              background: COLORS.white,
              borderColor: COLORS.primary,
              borderWidth: 1,
              borderStyle: "solid",
              borderRadius: 6,
            }}
          />
        </label>
        <fieldset
          disabled={formMode === "idle"}
          style={{ border: "none", padding: 0, margin: "4px 0 12px", minWidth: 0 }}
        >
          <div
            style={{
              margin: "8px 0 12px",
              paddingTop: 12,
              borderTop: "1px solid rgba(166, 116, 71, 0.3)",
              fontWeight: 700,
              color: COLORS.primaryDark,
            }}
          >
            Estoque e compra
          </div>
          {/* Duas colunas alinhadas pelo topo: rótulo numa linha, campo, ajuda embaixo. */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              columnGap: 16,
              alignItems: "start",
            }}
          >
            <Campo rotulo="Categoria">
              <select
                value={form.categoria}
                onChange={(e) => setForm({ ...form, categoria: e.target.value as CategoriaInsumo })}
                style={campoEstoque}
              >
                {Object.entries(CATEGORIAS_INSUMO).map(([valor, rotulo]) => (
                  <option key={valor} value={valor}>
                    {rotulo}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="Controle de estoque" ajuda={CONTROLES[form.controle].ajuda}>
              <select
                value={form.controle}
                onChange={(e) => setForm({ ...form, controle: e.target.value as ControleInsumo, controleManual: true })}
                style={campoEstoque}
              >
                {Object.entries(CONTROLES).map(([valor, { rotulo }]) => (
                  <option key={valor} value={valor}>
                    {rotulo}
                  </option>
                ))}
              </select>
            </Campo>
            {form.controle === "embalagem" && (
              <Campo
                rotulo={`Conteúdo de 1 embalagem (${form.unit || "unidade"})`}
                ajuda="Na compra, a quantidade é convertida em embalagens."
              >
                <input
                  inputMode="decimal"
                  value={form.conteudoEmbalagem}
                  placeholder={form.unit === "g" ? "ex.: 7 (pote de 7 g)" : form.unit === "mt" ? "ex.: 50 (rolo de 50 m)" : "ex.: 7"}
                  onChange={(e) => setForm({ ...form, conteudoEmbalagem: e.target.value })}
                  style={campoEstoque}
                />
              </Campo>
            )}
            {form.controle !== "sem_controle" && (
              <Campo rotulo={`Estoque mínimo (${form.controle === "embalagem" ? "embalagens" : form.unit || "unidade"})`}>
                <input
                  inputMode="decimal"
                  value={form.estoqueMinimo}
                  placeholder={form.controle === "embalagem" ? "ex.: 1" : form.unit === "g" ? "ex.: 3 kg" : "ex.: 500"}
                  onChange={(e) => setForm({ ...form, estoqueMinimo: e.target.value })}
                  style={campoEstoque}
                />
              </Campo>
            )}
            <Campo
              rotulo={`Quantidade padrão de compra (${form.unit || "unidade"})`}
              ajuda="Usada na lista de compras. Aceita kg, L, m, cm."
            >
              <input
                inputMode="decimal"
                value={form.quantidadeCompra}
                placeholder={form.unit === "g" ? "ex.: 10 kg" : form.unit === "ml" ? "ex.: 1 L" : "ex.: 50"}
                onChange={(e) => setForm({ ...form, quantidadeCompra: e.target.value })}
                style={campoEstoque}
              />
            </Campo>
            {/\b(recipiente|vidro|lata|latinha|pote|gesso|molde)/i.test(form.name) && (
              <Campo rotulo="Pavio sugerido (cm)" ajuda="Ao escolher este recipiente num modelo, o comprimento do pavio já vem preenchido.">
                <input
                  inputMode="decimal"
                  value={form.pavioSugeridoCm}
                  placeholder="ex.: 12"
                  onChange={(e) => setForm({ ...form, pavioSugeridoCm: e.target.value })}
                  style={campoEstoque}
                />
              </Campo>
            )}
            <Campo rotulo="Fornecedor principal">
              <select
                value={form.fornecedorId}
                onChange={(e) => setForm({ ...form, fornecedorId: e.target.value })}
                style={campoEstoque}
              >
                <option value="">—</option>
                {fornecedores.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
              </select>
            </Campo>
          </div>
        </fieldset>
        {formMode === "edit" && (
          <label style={{ display: "block", marginBottom: 12 }}>
            Status do insumo
            <div
              style={{
                marginTop: 8,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <button
                type="button"
                onClick={() => setForm({ ...form, active: !form.active })}
                aria-label={form.active ? "Insumo ativo" : "Insumo inativo"}
                style={{
                  width: 46,
                  height: 26,
                  borderRadius: 13,
                  border: "none",
                  cursor: "pointer",
                  background: form.active
                    ? COLORS.success
                    : "rgb(156, 163, 175)",
                  position: "relative",
                  padding: 0,
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    top: 3,
                    left: form.active ? 23 : 3,
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: "white",
                    transition: "left 0.2s ease",
                  }}
                />
              </button>
              <span>{form.active ? "Ativo" : "Inativo"}</span>
            </div>
          </label>
        )}
        <div style={{ display: "flex", gap: 12, marginTop: 12 }}>
          <button
            type="submit"
            disabled={formMode === "idle"}
            style={{
              padding: "10px 16px",
              background:
                formMode === "idle"
                  ? COLORS.gray
                  : "linear-gradient(135deg, #a76f4b 0%, #8c5331 100%)",
              color: "white",
              border: "none",
              borderRadius: 999,
              cursor: formMode === "idle" ? "not-allowed" : "pointer",
              fontWeight: 600,
            }}
          >
            {editingId ? "Atualizar insumo" : "Salvar insumo"}
          </button>
          {(formMode === "create" || formMode === "edit") && (
            <button
              type="button"
              onClick={onCancel}
              style={{
                padding: "10px 16px",
                background: COLORS.cancelButtonBackground,
                color: "white",
                border: "none",
                borderRadius: 6,
                cursor: "pointer",
                fontWeight: 600,
                height: 40,
              }}
            >
              Cancelar
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

// Mesmo estilo dos campos de cima (Nome, Unidade…), com altura igual para select e input.
const campoEstoque: React.CSSProperties = {
  width: "100%",
  height: 38,
  marginTop: 6,
  padding: "0 8px",
  background: COLORS.white,
  borderColor: COLORS.primary,
  borderWidth: 1,
  borderStyle: "solid",
  borderRadius: 6,
  boxSizing: "border-box",
  font: "inherit",
};

/** Campo da seção Estoque e compra: rótulo em uma linha, campo e ajuda embaixo. */
function Campo({ rotulo, ajuda, children }: { rotulo: string; ajuda?: string; children: React.ReactNode }) {
  return (
    <label style={{ display: "block", marginBottom: 12, minWidth: 0 }}>
      <span style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={rotulo}>
        {rotulo}
      </span>
      {children}
      {ajuda && <span style={{ display: "block", marginTop: 4, fontSize: 11.5, color: COLORS.grayText }}>{ajuda}</span>}
    </label>
  );
}
