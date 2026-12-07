import { useState, useEffect, useRef } from "react";
import { formatCurrencyInput, parseCurrencyInput } from "../lib/currency";
import { useAuth } from "../context";
import { authFetch } from "../lib/apiClient";
import { COLORS } from "../styles/theme";
import InsumoForm, {
  CAMPOS_ESTOQUE_VAZIOS,
  InsumoFormState,
  type OpcaoProduto,
} from "../components/insumos/InsumoForm";
import { converterQuantidade, sugerirControle, type CategoriaInsumo, type ControleInsumo } from "../lib/estoqueInsumos";
import InsumoTable from "../components/insumos/InsumoTable";
import { useExclusao } from "../components/ConfirmarExclusao";
import JanelaCadastro, { ErroNaJanela } from "../components/JanelaCadastro";
import { erroDaResposta, useCadastroEmJanela } from "../components/useCadastroEmJanela";

type Insumo = {
  id: number;
  name: string;
  active?: boolean;
  unit?: string;
  purchaseCost: number;
  purchasedQuantity: number;
  unitCost: number;
  description?: string;
  productTypes?: string[];
  isBase?: boolean;
  controle?: ControleInsumo;
  categoria?: CategoriaInsumo;
  conteudoEmbalagem?: number | null;
  estoqueMinimo?: number | null;
  quantidadeCompra?: number | null;
  fornecedorId?: number | null;
  pavioSugeridoCm?: number | null;
  embalagemProdutos?: { modeloId: number | null; kitId: number | null; quantidade: number }[];
};

type Parameter = {
  id: number;
  name: string;
  category: string;
};

const formularioVazio = (): InsumoFormState => ({
  name: "",
  unit: "",
  productTypes: [],
  purchaseCost: "",
  purchasedQuantity: "",
  description: "",
  active: true,
  isBase: false,
  ...CAMPOS_ESTOQUE_VAZIOS,
});

export default function Insumos() {
  const { canEdit, canDelete } = useAuth();
  const { pedirExclusao, janelaExclusao } = useExclusao(authFetch);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [unitOptions, setUnitOptions] = useState<Parameter[]>([]);
  const [productTypeOptions, setProductTypeOptions] = useState<Parameter[]>([]);
  const [fornecedores, setFornecedores] = useState<{ id: number; nome: string; ativo: boolean }[]>([]);
  const [produtosOpcoes, setProdutosOpcoes] = useState<OpcaoProduto[]>([]);

  // Modelos e kits ativos, para "Usada nos produtos" das embalagens.
  useEffect(() => {
    Promise.all([authFetch("/api/modelos"), authFetch("/api/kits")])
      .then(async ([modelosRes, kitsRes]) => {
        const modelos = modelosRes.ok ? await modelosRes.json() : [];
        const kits = kitsRes.ok ? (await kitsRes.json()).kits ?? [] : [];
        const opcoes: OpcaoProduto[] = [
          ...modelos
            .filter((m: { ativo: boolean }) => m.ativo)
            .map((m: { id: number; nome: string }) => ({ tipo: "modelo" as const, id: m.id, nome: m.nome })),
          ...kits
            .filter((k: { ativo: boolean }) => k.ativo)
            .map((k: { id: number; nome: string }) => ({ tipo: "kit" as const, id: k.id, nome: k.nome })),
        ];
        setProdutosOpcoes(opcoes.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
      })
      .catch((error) => console.error("Falha ao carregar produtos:", error));
  }, []);
  const cadastro = useCadastroEmJanela<InsumoFormState>(formularioVazio);
  const { form, setForm, editandoId: editingId } = cadastro;
  const criando = cadastro.aberto && editingId === null;

  // Fornecedores para o "fornecedor principal" do insumo.
  useEffect(() => {
    authFetch("/api/fornecedores")
      .then(async (res) => {
        const data = await res.json();
        if (res.ok && Array.isArray(data)) setFornecedores(data);
      })
      .catch((error) => console.error("Falha ao carregar fornecedores:", error));
  }, []);

  // Insumo novo: sugere controle/categoria pelo nome até o usuário escolher.
  useEffect(() => {
    if (!criando || form.controleManual || !form.name.trim()) return;
    const sugestao = sugerirControle(form.name);
    if (sugestao.controle !== form.controle || sugestao.categoria !== form.categoria) {
      setForm((prev) => ({ ...prev, ...sugestao }));
    }
  }, [criando, form.name, form.controleManual, form.controle, form.categoria]);
  const [message, setMessage] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const [showActiveOnly, setShowActiveOnly] = useState(true);

  function normalizeInsumoName(value: string) {
    return value.trim().toLowerCase().replace(/\s+/g, " ");
  }

  function getComputedUnitCost(
    name: string,
    purchaseCost: number,
    purchasedQuantity: number,
  ) {
    // Custo por unidade do insumo (pavio por metro = preço do metro; o modelo
    // informa o comprimento em cm). Antes o pavio era dividido por 10 aqui.
    void name;
    return purchasedQuantity > 0 ? purchaseCost / purchasedQuantity : 0;
  }
  // Filtrar e ordenar insumos por ordem alfabetica
  const filteredInsumos = insumos
    .filter((item) => (item.active ?? true) === showActiveOnly)
    .filter((item) =>
      item.name.toLowerCase().includes(searchTerm.toLowerCase()),
    )
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  async function deleteInsumo(id: number) {
    const item = insumos.find((i) => i.id === id);
    if (!item) return;

    pedirExclusao({
      alvo: {
        titulo: "Excluir insumo",
        descricao: `Insumo nº ${item.id} · ${item.name}`,
        aviso: "Insumo usado em modelos não pode ser excluído: desative-o.",
        botao: "Excluir insumo",
      },
      url: `/api/products?id=${id}`,
      aoExcluir: () => {
        setInsumos((prev) => prev.filter((i) => i.id !== id));
        if (editingId === id) cadastro.fechar();
        setMessage("Insumo excluído com sucesso.");
      },
    });
  }

  useEffect(() => {
    authFetch("/api/products")
      .then(async (res) => {
        const body = await res.text();
        const parsed = body ? JSON.parse(body) : null;

        if (!res.ok) {
          const message = parsed?.error || "Falha ao carregar insumos.";
          throw new Error(message);
        }

        if (!Array.isArray(parsed)) {
          throw new Error("Resposta inválida do servidor.");
        }

        return parsed;
      })
      .then(setInsumos)
      .catch((error) => {
        console.error("Falha ao buscar insumos:", error);
        setMessage(error.message || "Erro ao carregar insumos.");
      });

    authFetch("/api/productTypes?category=unit")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setUnitOptions(data);
        } else {
          console.warn("Resposta inválida para unidades de parâmetros.", data);
          setUnitOptions([]);
        }
      })
      .catch((error) => {
        console.warn("Falha ao carregar unidades de parâmetros.", error);
        setUnitOptions([]);
      });

    authFetch("/api/productTypes?category=productType")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setProductTypeOptions(data);
        } else {
          console.warn("Resposta inválida para tipos de produto.", data);
          setProductTypeOptions([]);
        }
      })
      .catch((error) => {
        console.warn("Falha ao carregar tipos de produto.", error);
        setProductTypeOptions([]);
      });
  }, []);

  useEffect(() => {
    if (cadastro.aberto) requestAnimationFrame(() => nameInputRef.current?.focus());
  }, [cadastro.aberto, editingId]);

  function startNew() {
    cadastro.abrirNovo();
    setMessage("");
  }

  function startEdit(item: Insumo) {
    cadastro.abrirEdicao(item.id, {
      name: item.name,
      unit: item.unit ?? "",
      productTypes: item.productTypes ?? [],
      purchaseCost: formatCurrencyInput(item.purchaseCost, 3),
      purchasedQuantity: item.purchasedQuantity.toString(),
      description: item.description ?? "",
      active: item.active ?? true,
      isBase: item.isBase ?? false,
      controle: item.controle ?? "sem_controle",
      categoria: item.categoria ?? "insumo",
      controleManual: true,
      conteudoEmbalagem: item.conteudoEmbalagem != null ? String(item.conteudoEmbalagem).replace(".", ",") : "",
      estoqueMinimo: item.estoqueMinimo != null ? String(item.estoqueMinimo).replace(".", ",") : "",
      quantidadeCompra: item.quantidadeCompra != null ? String(item.quantidadeCompra).replace(".", ",") : "",
      fornecedorId: item.fornecedorId ? String(item.fornecedorId) : "",
      pavioSugeridoCm: item.pavioSugeridoCm != null ? String(item.pavioSugeridoCm).replace(".", ",") : "",
      produtos: (item.embalagemProdutos ?? []).map((p) => ({
        tipo: p.kitId ? ("kit" as const) : ("modelo" as const),
        id: (p.kitId ?? p.modeloId) as number,
        quantidade: String(p.quantidade).replace(".", ","),
      })),
    });
    setMessage("");
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    void cadastro.salvar(async () => {
      // Já existe insumo com o mesmo nome?
      const nomeNormalizado = normalizeInsumoName(form.name);
      const existe = insumos.some(
        (i) =>
          normalizeInsumoName(i.name) === nomeNormalizado &&
          (editingId ? i.id !== editingId : true),
      );
      if (existe) return "Já existe um insumo cadastrado com este nome.";

      const method = editingId ? "PATCH" : "POST";
      const url = editingId ? `/api/products?id=${editingId}` : "/api/products";
      const purchaseCostNumber = parseCurrencyInput(form.purchaseCost);
      const purchasedQuantityNumber = Number(form.purchasedQuantity);
      const computedUnitCost = getComputedUnitCost(
        form.name,
        purchaseCostNumber,
        purchasedQuantityNumber,
      );

      const response = await authFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          unit: form.unit,
          productTypes: form.productTypes,
          purchaseCost: purchaseCostNumber,
          purchasedQuantity: purchasedQuantityNumber,
          unitCost: computedUnitCost,
          description: form.description,
          active: form.active,
          isBase: form.isBase,
          controle: form.controle,
          categoria: form.categoria,
          // Aceita "10 kg", "1 L", "50 m"… convertendo para a unidade do insumo.
          conteudoEmbalagem: converterQuantidade(form.conteudoEmbalagem, form.unit),
          estoqueMinimo:
            form.controle === "embalagem"
              ? converterQuantidade(form.estoqueMinimo, null)
              : converterQuantidade(form.estoqueMinimo, form.unit),
          quantidadeCompra: converterQuantidade(form.quantidadeCompra, form.unit),
          fornecedorId: form.fornecedorId ? Number(form.fornecedorId) : null,
          pavioSugeridoCm: converterQuantidade(form.pavioSugeridoCm, null),
          // Só embalagem tem produtos vinculados (outra categoria limpa os vínculos).
          produtos:
            form.categoria === "embalagem"
              ? form.produtos.map((p) => ({
                  modeloId: p.tipo === "modelo" ? p.id : null,
                  kitId: p.tipo === "kit" ? p.id : null,
                  quantidade: converterQuantidade(p.quantidade, null) ?? 1,
                }))
              : [],
        }),
      });

      if (!response.ok) return erroDaResposta(response, "Erro ao salvar insumo.");
      const saved = await response.json();
      setInsumos((prev) =>
        editingId ? prev.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...prev],
      );
      setMessage(editingId ? "Insumo atualizado com sucesso." : "Insumo cadastrado com sucesso.");
      return null;
    });
  }

  return (
    <div>
      {janelaExclusao}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h2>Insumos</h2>
        {canEdit && (
          <button
            type="button"
            onClick={startNew}
            style={{ padding: "10px 18px", background: COLORS.newButtonGradient, color: "white", border: "none", borderRadius: 999, cursor: "pointer", fontWeight: 700 }}
          >
            + Novo insumo
          </button>
        )}
      </div>
      <p>Cadastre seus insumos como na planilha.</p>

      {message && (
        <div
          style={{
            margin: "16px 0",
            padding: 14,
            background: COLORS.successBg,
            border: "1px solid #a7f3d0",
          }}
        >
          {message}
        </div>
      )}

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 20,
          marginTop: 20,
        }}
      >
        {cadastro.aberto && (
          <JanelaCadastro
            titulo={editingId ? `Editar insumo nº ${editingId}` : "Novo insumo"}
            formId="form-insumo"
            salvando={cadastro.salvando}
            alterado={cadastro.alterado}
            onFechar={cadastro.fechar}
            textoSalvar={editingId ? "Atualizar insumo" : "Salvar insumo"}
          >
            {cadastro.erro && <ErroNaJanela texto={cadastro.erro} />}
            <InsumoForm
              formId="form-insumo"
              editando={editingId !== null}
              form={form}
              setForm={setForm}
              fornecedores={fornecedores.filter((f) => f.ativo || String(f.id) === form.fornecedorId)}
              produtosOpcoes={produtosOpcoes}
              unitOptions={unitOptions}
              productTypeOptions={productTypeOptions}
              nameInputRef={nameInputRef}
              onSubmit={handleSubmit}
            />
          </JanelaCadastro>
        )}

        <InsumoTable
          items={filteredInsumos}
          totalCount={insumos.filter((insumo) => insumo.active !== false).length}
          isAuthenticated={canEdit}
          canDelete={canDelete}
          showActiveOnly={showActiveOnly}
          onToggleActiveFilter={() => {
            setShowActiveOnly((prev) => !prev);
          }}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          onEdit={startEdit}
          onDelete={deleteInsumo}
        />
      </div>
    </div>
  );
}
