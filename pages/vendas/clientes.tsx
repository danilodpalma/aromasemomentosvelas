// pages/vendas/clientes.tsx
// Vendas → Clientes: cadastro (dados de contato e origem) e histórico de compras.
import { FormEvent, useEffect, useMemo, useState } from "react";
import { authFetch } from "../../lib/apiClient";
import { COLORS } from "../../styles/theme";
import { useAuth } from "../../context";
import { chaveNome, instagramLink, whatsappLink } from "../../lib/clientes";
import {
  buttonStyle,
  cardStyle,
  EmptyRow,
  formatCurrency,
  hintStyle,
  inputStyle,
  labelStyle,
  rowStyle,
  tableStyle,
  tdStyle,
  thStyle,
  totalBadgeStyle,
} from "../../components/relatorios/ui";
import { useExclusao } from "../../components/ConfirmarExclusao";

type Cliente = {
  id: number;
  nome: string;
  whatsapp: string | null;
  instagram: string | null;
  endereco: string | null;
  origem: string | null;
  observacao: string | null;
  createdAt: string;
  compras: number;
  totalGasto: number;
  ultimaCompra: string | null;
};

type VendaHistorico = {
  id: number;
  dataVenda: string;
  total: number;
  formaPagamento: string;
  status: string;
  itens: { id: number; modeloVela: string; quantidade: number }[];
  modeloVela: string;
  quantidade: number;
};

type ClienteDetalhe = Omit<Cliente, "compras" | "totalGasto" | "ultimaCompra"> & {
  vendas: VendaHistorico[];
};

type FormState = {
  nome: string;
  whatsapp: string;
  instagram: string;
  origem: string;
  endereco: string;
  observacao: string;
};

const FORM_VAZIO: FormState = {
  nome: "",
  whatsapp: "",
  instagram: "",
  origem: "",
  endereco: "",
  observacao: "",
};

const formatDia = (dia: string | null) =>
  dia ? dia.slice(0, 10).split("-").reverse().join("/") : "—";

async function lerErro(res: Response, padrao: string) {
  try {
    const data = await res.json();
    return typeof data?.error === "string" ? data.error : padrao;
  } catch {
    return padrao;
  }
}

export default function Clientes() {
  const { canEdit, canDelete } = useAuth();
  const { pedirExclusao, janelaExclusao } = useExclusao(authFetch);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [origemFiltro, setOrigemFiltro] = useState("");
  const [form, setForm] = useState<FormState>(FORM_VAZIO);
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [formAberto, setFormAberto] = useState(false);
  const [detalhe, setDetalhe] = useState<ClienteDetalhe | null>(null);
  const [mensagem, setMensagem] = useState<{ texto: string; erro: boolean } | null>(null);

  async function carregar() {
    try {
      const res = await authFetch("/api/clientes");
      if (!res.ok) throw new Error(await lerErro(res, "Falha ao carregar clientes."));
      setClientes(await res.json());
    } catch (error) {
      setMensagem({ texto: error instanceof Error ? error.message : "Falha ao carregar clientes.", erro: true });
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  const origens = useMemo(
    () =>
      Array.from(new Set(clientes.map((c) => c.origem).filter((o): o is string => !!o))).sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [clientes],
  );

  const filtrados = useMemo(() => {
    const termo = chaveNome(busca);
    const digitos = busca.replace(/\D/g, "");
    return clientes.filter((c) => {
      if (origemFiltro && c.origem !== origemFiltro) return false;
      if (!termo) return true;
      return (
        chaveNome(c.nome).includes(termo) ||
        chaveNome(c.instagram).includes(termo) ||
        (digitos.length >= 3 && (c.whatsapp ?? "").replace(/\D/g, "").includes(digitos))
      );
    });
  }, [clientes, busca, origemFiltro]);

  function novo() {
    setForm(FORM_VAZIO);
    setEditandoId(null);
    setFormAberto(true);
    setMensagem(null);
  }

  function editar(cliente: Pick<Cliente, "id" | "nome" | "whatsapp" | "instagram" | "origem" | "endereco" | "observacao">) {
    setForm({
      nome: cliente.nome,
      whatsapp: cliente.whatsapp ?? "",
      instagram: cliente.instagram ?? "",
      origem: cliente.origem ?? "",
      endereco: cliente.endereco ?? "",
      observacao: cliente.observacao ?? "",
    });
    setEditandoId(cliente.id);
    setFormAberto(true);
    setMensagem(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function fecharForm() {
    setFormAberto(false);
    setEditandoId(null);
    setForm(FORM_VAZIO);
  }

  async function salvar(event: FormEvent) {
    event.preventDefault();
    if (!form.nome.trim()) {
      setMensagem({ texto: "Informe o nome da cliente.", erro: true });
      return;
    }
    const res = await authFetch(editandoId ? `/api/clientes?id=${editandoId}` : "/api/clientes", {
      method: editandoId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      setMensagem({ texto: await lerErro(res, "Não foi possível salvar a cliente."), erro: true });
      return;
    }
    const salvo = await res.json();
    setMensagem({ texto: editandoId ? "Cliente atualizada." : "Cliente cadastrada.", erro: false });
    fecharForm();
    await carregar();
    if (detalhe && detalhe.id === salvo.id) void abrirDetalhe(salvo.id);
  }

  function excluir(cliente: Cliente) {
    pedirExclusao({
      alvo: {
        titulo: "Excluir cliente",
        descricao: `Cliente ${cliente.nome}${cliente.origem ? ` · ${cliente.origem}` : ""}`,
        botao: "Excluir cliente",
      },
      url: `/api/clientes?id=${cliente.id}`,
      aoExcluir: async () => {
        if (detalhe?.id === cliente.id) setDetalhe(null);
        setMensagem({ texto: "Cliente excluída.", erro: false });
        await carregar();
      },
    });
  }

  async function abrirDetalhe(id: number) {
    const res = await authFetch(`/api/clientes?id=${id}`);
    if (!res.ok) {
      setMensagem({ texto: await lerErro(res, "Não foi possível abrir a cliente."), erro: true });
      return;
    }
    setDetalhe(await res.json());
  }

  const campo = (chave: keyof FormState) => ({
    value: form[chave],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [chave]: e.target.value })),
    style: { ...inputStyle, width: "100%", boxSizing: "border-box" as const },
  });

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          {janelaExclusao}
          <h2 style={{ margin: 0, color: COLORS.primaryDark }}>Clientes</h2>
          <span style={hintStyle}>
            Clientes digitadas numa venda nova são cadastradas automaticamente. Aqui você completa os dados.
          </span>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={novo}
            style={solidButton(COLORS.newButtonGradient)}
          >
            + Nova cliente
          </button>
        )}
      </div>

      {mensagem && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            background: mensagem.erro ? "#fef2f2" : COLORS.successBg,
            color: mensagem.erro ? COLORS.danger : "#166534",
            fontWeight: 600,
          }}
        >
          {mensagem.texto}
        </div>
      )}

      {formAberto && (
        <form onSubmit={salvar} style={{ ...cardStyle, display: "grid", gap: 14 }}>
          <h3 style={{ margin: 0 }}>{editandoId ? "Editar cliente" : "Nova cliente"}</h3>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
            <label style={labelStyle}>
              Nome *
              <input required autoFocus {...campo("nome")} />
            </label>
            <label style={labelStyle}>
              WhatsApp
              <input placeholder="(11) 99999-9999" inputMode="tel" {...campo("whatsapp")} />
            </label>
            <label style={labelStyle}>
              Instagram
              <input placeholder="@usuario" {...campo("instagram")} />
            </label>
            <label style={labelStyle}>
              Origem
              <input list="origens-clientes" placeholder="Onde conheceu: feira, espaço, Instagram…" {...campo("origem")} />
              <datalist id="origens-clientes">
                {origens.map((origem) => (
                  <option key={origem} value={origem} />
                ))}
              </datalist>
            </label>
          </div>
          <label style={labelStyle}>
            Endereço
            <textarea rows={2} placeholder="Rua, número, bairro, cidade, CEP" {...campo("endereco")} />
          </label>
          <label style={labelStyle}>
            Observação
            <textarea rows={2} {...campo("observacao")} />
          </label>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={fecharForm}
              style={solidButton(COLORS.cancelButtonBackground)}
            >
              Cancelar
            </button>
            <button type="submit" style={buttonStyle}>
              Salvar
            </button>
          </div>
        </form>
      )}

      {detalhe && (
        <DetalheCliente
          cliente={detalhe}
          canEdit={canEdit}
          onEditar={() => editar(detalhe)}
          onFechar={() => setDetalhe(null)}
        />
      )}

      <div style={{ ...cardStyle, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
        <label style={{ ...labelStyle, flex: "1 1 260px" }}>
          Buscar
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Nome, Instagram ou WhatsApp"
            style={inputStyle}
          />
        </label>
        <label style={{ ...labelStyle, flex: "0 1 220px" }}>
          Origem
          <select value={origemFiltro} onChange={(e) => setOrigemFiltro(e.target.value)} style={inputStyle}>
            <option value="">Todas</option>
            {origens.map((origem) => (
              <option key={origem} value={origem}>
                {origem}
              </option>
            ))}
          </select>
        </label>
        <span style={{ ...hintStyle, paddingBottom: 8 }}>
          {filtrados.length} de {clientes.length} cliente(s)
        </span>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={{ ...thStyle, textAlign: "left" }}>Nome</th>
              <th style={thStyle}>WhatsApp</th>
              <th style={thStyle}>Instagram</th>
              <th style={thStyle}>Origem</th>
              <th style={thStyle}>Compras</th>
              <th style={thStyle}>Total gasto</th>
              <th style={thStyle}>Última compra</th>
              <th style={thStyle}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {carregando ? (
              <EmptyRow colSpan={8}>Carregando…</EmptyRow>
            ) : filtrados.length === 0 ? (
              <EmptyRow colSpan={8}>
                {clientes.length === 0
                  ? "Nenhuma cliente cadastrada ainda. Elas aparecem aqui ao lançar vendas novas ou pelo botão + Nova cliente."
                  : "Nenhuma cliente encontrada com esse filtro."}
              </EmptyRow>
            ) : (
              filtrados.map((cliente, index) => {
                const wa = whatsappLink(cliente.whatsapp);
                const ig = instagramLink(cliente.instagram);
                return (
                  <tr key={cliente.id} style={rowStyle(index)}>
                    <td style={{ ...tdStyle, textAlign: "left", fontWeight: 600 }}>
                      <button
                        type="button"
                        onClick={() => void abrirDetalhe(cliente.id)}
                        style={linkButtonStyle}
                        title="Ver histórico"
                      >
                        {cliente.nome}
                      </button>
                    </td>
                    <td style={tdStyle}>
                      {wa ? (
                        <a href={wa} target="_blank" rel="noreferrer" style={linkStyle}>
                          {cliente.whatsapp}
                        </a>
                      ) : (
                        cliente.whatsapp ?? "—"
                      )}
                    </td>
                    <td style={tdStyle}>
                      {ig ? (
                        <a href={ig} target="_blank" rel="noreferrer" style={linkStyle}>
                          {cliente.instagram}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td style={tdStyle}>{cliente.origem ?? "—"}</td>
                    <td style={tdStyle}>{cliente.compras}</td>
                    <td style={tdStyle}>
                      <span style={totalBadgeStyle}>{formatCurrency(cliente.totalGasto)}</span>
                    </td>
                    <td style={tdStyle}>{formatDia(cliente.ultimaCompra)}</td>
                    <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>
                      <button type="button" onClick={() => void abrirDetalhe(cliente.id)} style={acaoStyle}>
                        Ver
                      </button>
                      {canEdit && (
                        <button type="button" onClick={() => editar(cliente)} style={acaoStyle}>
                          Editar
                        </button>
                      )}
                      {canDelete && cliente.compras === 0 && (
                        <button
                          type="button"
                          onClick={() => void excluir(cliente)}
                          style={{ ...acaoStyle, color: COLORS.danger }}
                        >
                          Excluir
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DetalheCliente({
  cliente,
  canEdit,
  onEditar,
  onFechar,
}: {
  cliente: ClienteDetalhe;
  canEdit: boolean;
  onEditar: () => void;
  onFechar: () => void;
}) {
  const validas = cliente.vendas.filter((v) => !v.status.toLowerCase().includes("cancel"));
  const total = validas.reduce((sum, v) => sum + v.total, 0);
  const wa = whatsappLink(cliente.whatsapp);
  const ig = instagramLink(cliente.instagram);
  const dados: [string, React.ReactNode][] = [
    ["WhatsApp", wa ? <a href={wa} target="_blank" rel="noreferrer" style={linkStyle}>{cliente.whatsapp}</a> : cliente.whatsapp],
    ["Instagram", ig ? <a href={ig} target="_blank" rel="noreferrer" style={linkStyle}>{cliente.instagram}</a> : null],
    ["Origem", cliente.origem],
    ["Endereço", cliente.endereco],
    ["Observação", cliente.observacao],
    ["Cadastrada em", formatDia(cliente.createdAt)],
  ];

  return (
    <section style={{ ...cardStyle, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <h3 style={{ margin: 0, color: COLORS.primaryDark }}>{cliente.nome}</h3>
        <div style={{ display: "flex", gap: 8 }}>
          {canEdit && (
            <button type="button" onClick={onEditar} style={buttonStyle}>
              Editar dados
            </button>
          )}
          <button type="button" onClick={onFechar} style={solidButton(COLORS.grayTextAlt)}>
            Fechar
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        {dados.map(([rotulo, valor]) => (
          <div key={rotulo}>
            <div style={hintStyle}>{rotulo}</div>
            <div style={{ whiteSpace: "pre-wrap" }}>{valor || "—"}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontWeight: 600 }}>
        <span>Compras: {validas.length}</span>
        <span>Total gasto: {formatCurrency(total)}</span>
        <span>Ticket médio: {formatCurrency(validas.length ? total / validas.length : 0)}</span>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>Data</th>
              <th style={{ ...thStyle, textAlign: "left" }}>Itens</th>
              <th style={thStyle}>Pagamento</th>
              <th style={thStyle}>Status</th>
              <th style={thStyle}>Total</th>
            </tr>
          </thead>
          <tbody>
            {cliente.vendas.length === 0 ? (
              <EmptyRow colSpan={5}>Nenhuma venda ligada a esta cliente ainda.</EmptyRow>
            ) : (
              cliente.vendas.map((venda, index) => (
                <tr key={venda.id} style={rowStyle(index)}>
                  <td style={tdStyle}>{formatDia(venda.dataVenda)}</td>
                  <td style={{ ...tdStyle, textAlign: "left" }}>
                    {(venda.itens.length
                      ? venda.itens
                      : [{ id: 0, modeloVela: venda.modeloVela, quantidade: venda.quantidade }]
                    )
                      .map((item) => `${item.quantidade}x ${item.modeloVela}`)
                      .join(", ")}
                  </td>
                  <td style={tdStyle}>{venda.formaPagamento}</td>
                  <td style={tdStyle}>{venda.status}</td>
                  <td style={tdStyle}>{formatCurrency(venda.total)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Botão com fundo colorido (texto branco para contraste). */
const solidButton = (background: string): React.CSSProperties => ({
  ...buttonStyle,
  background,
  color: COLORS.white,
  border: "none",
});

const linkStyle: React.CSSProperties = { color: COLORS.primaryDark, fontWeight: 600 };

const linkButtonStyle: React.CSSProperties = {
  background: "none",
  border: "none",
  padding: 0,
  cursor: "pointer",
  color: COLORS.primaryDark,
  fontWeight: 700,
  textAlign: "left",
};

const acaoStyle: React.CSSProperties = {
  background: "none",
  border: "none",
  cursor: "pointer",
  color: COLORS.primaryDark,
  fontWeight: 600,
  padding: "2px 6px",
};
