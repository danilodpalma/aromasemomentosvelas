import { useEffect, useRef, useState } from "react";
import { formatCurrencyInput, parseCurrencyInput } from "../lib/currency";
import { useAuth } from "../context";
import { authFetch } from "../lib/apiClient";
import { ordenarPorDataVenda } from "../lib/vendas";
import { chaveNome } from "../lib/clientes";
import { COLORS } from "../styles/theme";
import VendaForm, {
  ClienteOpcao,
  KitOpcao,
  VendaFormState,
} from "../components/vendas/VendaForm";
import { explodirKit } from "../lib/kits";
import VendaTable, { VendaFilters } from "../components/vendas/VendaTable";
import { useExclusao } from "../components/ConfirmarExclusao";
import JanelaCadastro from "../components/JanelaCadastro";

const diaBr = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const reaisBr = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type Venda = {
  id: number;
  dataVenda: string;
  cliente: string;
  modeloVela: string;
  quantidade: number;
  precoUnitario: number;
  total: number;
  desconto?: number;
  obsDesconto?: string;
  frete?: number;
  obsCliente?: string;
  formaPagamento: string;
  status: string;
  observacao?: string;
  itens?: Array<{
    id: number;
    modeloVela: string;
    quantidade: number;
    precoUnitario: number;
    total: number;
    observacao?: string;
    kitNome?: string | null;
  }>;
};

type Modelo = {
  id: number;
  nome: string;
  tipoProduto?: string;
  baseNome?: string;
  ceraGr: number;
  esenciaMl: number;
  essenciaNome?: string;
  pavio?: string;
  coranteNome?: string;
  coranteGr: number;
  recipiente?: string;
  pedra?: string;
  extrato?: string;
  extratoGr: number;
  lauril?: string;
  laurilGr: number;
  embalagem: number;
  maoDeObra: number;
  margemLucro: number;
  tampa?: string;
};

type Parameter = {
  id: number;
  name: string;
  category: string;
};

type MessageKind = "success" | "error" | "info";

export default function Vendas() {
  const { canEdit, canDelete } = useAuth();
  const { pedirExclusao, janelaExclusao } = useExclusao(authFetch);
  const [vendas, setVendas] = useState<Venda[]>([]);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [clientes, setClientes] = useState<ClienteOpcao[]>([]);
  const [kits, setKits] = useState<KitOpcao[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formMode, setFormMode] = useState<"idle" | "new" | "edit">("idle");
  // Salvar travado enquanto o servidor responde (evita venda duplicada no clique repetido).
  const [salvando, setSalvando] = useState(false);
  const salvandoRef = useRef(false);
  // Formulário como estava ao abrir a janela (para perguntar antes de descartar).
  const [formInicial, setFormInicial] = useState("");
  // Erro mostrado dentro da janela (a mensagem da página fica atrás dela).
  const [erroJanela, setErroJanela] = useState("");
  const [filters, setFilters] = useState<VendaFilters>({
    dataInicio: "",
    dataFim: "",
    cliente: "",
    modeloVela: "",
    status: "",
    formaPagamento: "",
  });
  const [form, setForm] = useState<VendaFormState>({
    dataVenda: "",
    cliente: "",
    formaPagamento: "",
    status: "",
    observacao: "",
    desconto: "0.00",
    observacaoDesconto: "",
    frete: "0.00",
    obsCliente: "",
    itens: [
      { modeloVela: "", quantidade: "", precoUnitario: "", observacao: "" },
    ],
  });
  const [message, setMessage] = useState<string>("");
  const [messageKind, setMessageKind] = useState<MessageKind>("info");
  const [paymentMethods, setPaymentMethods] = useState<Parameter[]>([]);
  const [saleStatuses, setSaleStatuses] = useState<Parameter[]>([]);
  const dataVendaInputRef = useRef<HTMLInputElement>(null);
  const vendasLista = Array.isArray(vendas) ? vendas : [];
  const formModeRef = useRef(formMode);
  formModeRef.current = formMode;

  function showMessage(text: string, kind: MessageKind = "success") {
    if (kind === "error" && formModeRef.current !== "idle") {
      setErroJanela(text);
      return;
    }
    setMessage(text);
    setMessageKind(kind);
  }

  // Lista do cadastro para sugerir no campo Cliente (falha aqui não bloqueia a tela).
  async function loadClientes() {
    try {
      const res = await authFetch("/api/clientes");
      const data = await res.json();
      if (res.ok && Array.isArray(data)) setClientes(data as ClienteOpcao[]);
    } catch (error) {
      console.error("Falha ao carregar clientes:", error);
    }
  }

  useEffect(() => {
    void loadClientes();
    // Kits para o campo Produto (falha aqui não bloqueia a tela).
    authFetch("/api/kits")
      .then(async (res) => {
        const data = await res.json();
        if (res.ok && Array.isArray(data?.kits)) setKits(data.kits as KitOpcao[]);
      })
      .catch((error) => console.error("Falha ao carregar kits:", error));
  }, []);

  useEffect(() => {
    async function load() {
      try {
        const [vendasRes, modelosRes, paymentRes, statusRes] =
          await Promise.all([
            authFetch("/api/vendas"),
            authFetch("/api/modelos"),
            authFetch("/api/productTypes?category=paymentMethod"),
            authFetch("/api/productTypes?category=saleStatus"),
          ]);
        const [vendasData, modelosData, paymentData, statusData]: unknown[] =
          await Promise.all([
            vendasRes.json(),
            modelosRes.json(),
            paymentRes.json(),
            statusRes.json(),
          ]);

        const responses = [
          { name: "vendas", response: vendasRes, data: vendasData },
          { name: "modelos", response: modelosRes, data: modelosData },
          {
            name: "formas de pagamento",
            response: paymentRes,
            data: paymentData,
          },
          { name: "status", response: statusRes, data: statusData },
        ];
        const failedResponse = responses.find(
          ({ response, data }) => !response.ok || !Array.isArray(data),
        );

        setVendas(Array.isArray(vendasData) ? (vendasData as Venda[]) : []);
        setModelos(Array.isArray(modelosData) ? (modelosData as Modelo[]) : []);
        setPaymentMethods(
          Array.isArray(paymentData) ? (paymentData as Parameter[]) : [],
        );
        setSaleStatuses(
          Array.isArray(statusData) ? (statusData as Parameter[]) : [],
        );

        if (failedResponse) {
          const errorData = failedResponse.data;
          const detail =
            typeof errorData === "object" &&
            errorData !== null &&
            "error" in errorData &&
            typeof errorData.error === "string"
              ? errorData.error
              : "resposta inválida da API";
          showMessage(
            `Erro ao carregar ${failedResponse.name}: ${detail}`,
            "error",
          );
        }
      } catch {
        setVendas([]);
        showMessage(
          "Não foi possível carregar as vendas. Verifique a conexão e tente novamente.",
          "error",
        );
      }
    }

    load();
  }, []);

  useEffect(() => {
    if (formMode === "new" || formMode === "edit") {
      requestAnimationFrame(() => {
        dataVendaInputRef.current?.focus();
      });
    }
  }, [formMode, editingId]);

  function formularioVazio(): VendaFormState {
    return {
      dataVenda: "",
      cliente: "",
      formaPagamento: "",
      status: "",
      observacao: "",
      desconto: "0.00",
      observacaoDesconto: "",
      frete: "0.00",
      obsCliente: "",
      itens: [{ modeloVela: "", quantidade: "", precoUnitario: "", observacao: "" }],
    };
  }

  /** Fecha a janela. limparMensagem=false mantém o aviso de "salvo" na página. */
  function resetForm(limparMensagem = true) {
    setEditingId(null);
    setFormMode("idle");
    setForm(formularioVazio());
    setErroJanela("");
    if (limparMensagem) setMessage("");
  }

  function startNew() {
    const vazio = formularioVazio();
    setEditingId(null);
    setFormMode("new");
    setForm(vazio);
    setFormInicial(JSON.stringify(vazio));
    setErroJanela("");
    setMessage("");
  }

  function startEdit(venda: Venda) {
    setEditingId(venda.id);
    setFormMode("edit");
    const itemRows =
      venda.itens && venda.itens.length > 0
        ? venda.itens.map((item) => ({
            modeloVela: item.modeloVela,
            quantidade: item.quantidade.toString(),
            precoUnitario: formatCurrencyInput(item.precoUnitario, 2),
            observacao: item.observacao ?? "",
            kitNome: item.kitNome ?? null,
          }))
        : [
            {
              modeloVela: venda.modeloVela,
              quantidade: venda.quantidade.toString(),
              precoUnitario: formatCurrencyInput(venda.precoUnitario, 2),
              observacao: venda.observacao ?? "",
            },
          ];

    const preenchido: VendaFormState = {
      dataVenda: venda.dataVenda.split("T")[0],
      cliente: venda.cliente,
      formaPagamento: venda.formaPagamento,
      status: venda.status,
      observacao: venda.observacao ?? "",
      desconto: formatCurrencyInput(venda.desconto ?? 0, 2),
      observacaoDesconto: venda.obsDesconto ?? "",
      frete: formatCurrencyInput(venda.frete ?? 0, 2),
      obsCliente: venda.obsCliente ?? "",
      itens: itemRows,
    };
    setForm(preenchido);
    setFormInicial(JSON.stringify(preenchido));
    setErroJanela("");
    setMessage("");
  }

  function editVenda(id: number) {
    const venda = vendasLista.find((item) => item.id === id);
    if (venda) startEdit(venda);
  }

  function deleteVenda(id: number) {
    const venda = vendasLista.find((item) => item.id === id);
    if (!venda) return;
    pedirExclusao({
      alvo: {
        titulo: "Excluir venda",
        descricao: `Venda nº ${venda.id} · ${venda.cliente} · ${diaBr(venda.dataVenda)} · ${reaisBr(venda.total)}`,
        detalhe: (venda.itens && venda.itens.length > 0
          ? venda.itens
          : [{ quantidade: venda.quantidade, modeloVela: venda.modeloVela }]
        )
          .map((item) => `${item.quantidade}x ${item.modeloVela}`)
          .join(", "),
        aviso: "Se a venda baixou o estoque de produtos prontos, as unidades voltam ao estoque.",
        botao: "Excluir venda",
      },
      url: `/api/vendas?id=${id}`,
      aoExcluir: () => {
        setVendas((prev) => (Array.isArray(prev) ? prev.filter((v) => v.id !== id) : []));
        showMessage("Venda excluída com sucesso.");
      },
    });
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (formMode === "idle" || salvandoRef.current) return;
    salvandoRef.current = true;
    setSalvando(true);
    setErroJanela("");
    try {

    const itemRows = form.itens.filter(
      (item) => (item.modeloVela || item.kitId) && Number(item.quantidade || 0) > 0,
    );

    if (itemRows.length === 0) {
      showMessage(
        "Adicione pelo menos um item com quantidade válida.",
        "error",
      );
      return;
    }

    const method = editingId ? "PATCH" : "POST";
    const url = editingId ? `/api/vendas?id=${editingId}` : "/api/vendas";

    // Linhas de kit são separadas nos modelos do kit (preço dividido entre eles).
    const kitAusente = itemRows.find(
      (item) => item.kitId && !kits.some((kit) => String(kit.id) === item.kitId),
    );
    if (kitAusente) {
      showMessage("Um dos kits escolhidos não existe mais. Escolha de novo.", "error");
      return;
    }
    const normalizedItens = itemRows.flatMap((item) => {
      const quantidade = Number(item.quantidade || 0);
      const precoUnitario = parseCurrencyInput(item.precoUnitario || "0");
      const kit = item.kitId ? kits.find((k) => String(k.id) === item.kitId) : undefined;
      if (kit) {
        return explodirKit(
          {
            nome: kit.nome,
            custoExtra: kit.custoExtra,
            componentes: kit.itens.map((i) => ({
              modeloId: i.modelo.id,
              modeloNome: i.modelo.nome,
              quantidade: i.quantidade,
              precoReferencia: i.modelo.valorVendido,
            })),
          },
          quantidade,
          precoUnitario,
        ).map((parte) => ({ ...parte, observacao: item.observacao || "" }));
      }
      return [
        {
          modeloVela: item.modeloVela,
          quantidade,
          precoUnitario,
          observacao: item.observacao || "",
          kitNome: item.kitNome ?? null,
        },
      ];
    });

    const firstItem = normalizedItens[0];
    const subtotalPedido = normalizedItens.reduce(
      (sum, item) => sum + item.quantidade * item.precoUnitario,
      0,
    );
    const descontoValor = Number(parseCurrencyInput(form.desconto || "0"));
    const freteValor = Number(parseCurrencyInput(form.frete || "0"));
    const totalPedido = Math.max(subtotalPedido - descontoValor, 0) + freteValor;

    const clienteCadastro = clientes.find(
      (cliente) => chaveNome(cliente.nome) === chaveNome(form.cliente),
    );

    const payload = {
      dataVenda: form.dataVenda,
      cliente: form.cliente,
      clienteId: clienteCadastro?.id,
      modeloVela: firstItem.modeloVela,
      quantidade: normalizedItens.reduce(
        (sum, item) => sum + item.quantidade,
        0,
      ),
      precoUnitario: firstItem.precoUnitario,
      total: totalPedido,
      desconto: descontoValor,
      obsDesconto: form.observacaoDesconto,
      frete: freteValor,
      obsCliente: form.obsCliente,
      formaPagamento: form.formaPagamento,
      status: form.status,
      observacao: form.observacao,
      itens: normalizedItens,
    };

    const response = await authFetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      const saved = await response.json();
      if (saved?.duplicadaEvitada) {
        resetForm(false);
        showMessage("Essa venda já tinha sido registrada há instantes — não foi duplicada.", "info");
        return;
      }
      if (editingId) {
        setVendas((prev) =>
          Array.isArray(prev)
            ? prev.map((item) => (item.id === saved.id ? saved : item))
            : [saved],
        );
      } else {
        setVendas((prev) => [saved, ...(Array.isArray(prev) ? prev : [])]);
      }
      // A venda pode ter cadastrado uma cliente nova.
      void loadClientes();
      resetForm(false);
      showMessage(
        editingId
          ? "Venda atualizada com sucesso."
          : "Venda registrada com sucesso.",
      );
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    } else {
      const error = await response.json().catch(() => ({}));
      showMessage(error.error || "Erro ao salvar venda.", "error");
    }
    } catch {
      showMessage("Não foi possível salvar: verifique a conexão e tente de novo.", "error");
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  }

  const filteredVendas = getFilteredVendas();

  function getFilteredVendas() {
    return ordenarPorDataVenda(vendasLista).filter((venda) => {
      const vendaDate = new Date(venda.dataVenda);
      const inicio = filters.dataInicio ? new Date(filters.dataInicio) : null;
      const fim = filters.dataFim ? new Date(filters.dataFim) : null;

      if (inicio && vendaDate < inicio) return false;
      if (fim && vendaDate > fim) return false;
      if (
        filters.cliente &&
        !venda.cliente.toLowerCase().includes(filters.cliente.toLowerCase()) &&
        // "245" ou "#245" busca pelo número da venda.
        !(/^#?\d+$/.test(filters.cliente.trim()) && String(venda.id) === filters.cliente.trim().replace("#", ""))
      )
        return false;
      if (filters.modeloVela) {
        const modelosDaVenda =
          venda.itens && venda.itens.length > 0
            ? venda.itens.map((item) => item.modeloVela)
            : [venda.modeloVela];
        if (!modelosDaVenda.includes(filters.modeloVela)) return false;
      }
      if (filters.status && venda.status !== filters.status) return false;
      if (
        filters.formaPagamento &&
        venda.formaPagamento !== filters.formaPagamento
      )
        return false;

      return true;
    });
  }

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div>
          {janelaExclusao}
          <h2>Vendas</h2>
          <p>Registre vendas de velas. O resumo financeiro fica no Dashboard.</p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={startNew}
            style={{
              padding: "10px 18px",
              background: COLORS.newButtonGradient,
              color: "white",
              border: "none",
              borderRadius: 999,
              cursor: "pointer",
              fontWeight: 700,
              whiteSpace: "nowrap",
            }}
          >
            + Nova venda
          </button>
        )}
      </div>
      {message && (
        <div
          style={{
            margin: "16px 0",
            padding: 14,
            background: messageKind === "error" ? "#fef2f2" : COLORS.successBg,
            border:
              messageKind === "error"
                ? "1px solid #fecaca"
                : "1px solid #a7f3d0",
            color: messageKind === "error" ? "#b91c1c" : "#166534",
            borderRadius: 8,
          }}
        >
          {message}
        </div>
      )}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr",
          gap: 24,
          marginTop: 24,
        }}
      >
        {canEdit && formMode !== "idle" && (
          <JanelaCadastro
            titulo={formMode === "edit" ? `Editar venda nº ${editingId}` : "Nova venda"}
            formId="form-venda"
            salvando={salvando}
            alterado={JSON.stringify(form) !== formInicial}
            onFechar={() => resetForm()}
            textoSalvar={formMode === "edit" ? "Atualizar venda" : "Registrar venda"}
            largura="larga"
          >
            {erroJanela && (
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
                {erroJanela}
              </div>
            )}
            <VendaForm
              emJanela
              formId="form-venda"
              formMode={formMode}
              editingId={editingId}
              form={form}
              setForm={setForm}
              modelos={modelos}
              clientes={clientes}
              kits={kits}
              paymentMethods={paymentMethods}
              saleStatuses={saleStatuses}
              dataVendaInputRef={dataVendaInputRef}
              onSubmit={handleSubmit}
              onStartNew={startNew}
              onCancel={() => resetForm()}
            />
          </JanelaCadastro>
        )}
        {!canEdit && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              flexWrap: "wrap",
              padding: 16,
              background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
              border: COLORS.cardBorder,
              borderRadius: 10,
            }}
          >
            <span>
              Seu perfil é de visualização: você pode consultar as vendas, mas
              não lançar ou editar.
            </span>
          </div>
        )}

        <VendaTable
          vendas={filteredVendas}
          isAuthenticated={canEdit}
          canDelete={canDelete}
          onEdit={editVenda}
          onDelete={deleteVenda}
          filters={filters}
          setFilters={setFilters}
          modelos={modelos}
          saleStatuses={saleStatuses}
          paymentMethods={paymentMethods}
          onClearFilters={() =>
            setFilters({
              dataInicio: "",
              dataFim: "",
              cliente: "",
              modeloVela: "",
              status: "",
              formaPagamento: "",
            })
          }
        />
      </div>
    </div>
  );
}
