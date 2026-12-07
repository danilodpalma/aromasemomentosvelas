// pages/usuarios.tsx
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useAuth } from "../context";
import { authFetch } from "../lib/apiClient";
import { COLORS } from "../styles/theme";
import { useExclusao } from "../components/ConfirmarExclusao";
import JanelaCadastro, { ErroNaJanela } from "../components/JanelaCadastro";
import { erroDaResposta, useCadastroEmJanela } from "../components/useCadastroEmJanela";

type UserRow = {
  id: number;
  name: string;
  email: string;
  role: string;
  createdAt: string;
};

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrador",
  EDITOR: "Editor",
  VIEWER: "Visualizador",
};

const thStyle: React.CSSProperties = {
  padding: "10px 8px",
  textAlign: "center",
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

const qtyBadgeStyle: React.CSSProperties = {
  ...badgeStyle,
  minWidth: 32,
  background: "rgba(167, 117, 75, 0.12)",
  color: "#5b3a22",
};

type FormState = { name: string; email: string; role: string };

const FORM_VAZIO: FormState = { name: "", email: "", role: "VIEWER" };

const campoStyle: React.CSSProperties = {
  width: "100%",
  marginTop: 6,
  padding: "8px 10px",
  border: "1px solid rgb(166, 116, 71)",
  borderRadius: 8,
  background: "#fff",
  boxSizing: "border-box",
};

const actionButtonStyle: React.CSSProperties = {
  padding: "5px 8px",
  color: "white",
  border: "none",
  borderRadius: 6,
  cursor: "pointer",
};

export default function Usuarios() {
  const { isAuthenticated, isAdmin, isLoading } = useAuth();
  const { pedirExclusao, janelaExclusao } = useExclusao(authFetch);
  const router = useRouter();

  const [users, setUsers] = useState<UserRow[]>([]);
  const cadastro = useCadastroEmJanela<FormState>(() => FORM_VAZIO);
  const { form, setForm, editandoId: editingId } = cadastro;
  const [message, setMessage] = useState("");
  const [loadingList, setLoadingList] = useState(true);

  useEffect(() => {
    if (!isLoading && (!isAuthenticated || !isAdmin)) {
      router.push("/dashboard");
    }
  }, [isLoading, isAuthenticated, isAdmin, router]);

  useEffect(() => {
    if (!isAuthenticated || !isAdmin) return;
    loadUsers();
  }, [isAuthenticated, isAdmin]);

  async function loadUsers() {
    setLoadingList(true);
    try {
      const res = await authFetch("/api/users");
      const data = await res.json();
      if (res.ok) {
        setUsers(Array.isArray(data) ? data : []);
      } else {
        setMessage(data.error || "Erro ao carregar usuários.");
      }
    } catch {
      setMessage("Erro ao carregar usuários.");
    } finally {
      setLoadingList(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void cadastro.salvar(async () => {
      const res = await authFetch(
        editingId ? `/api/users?id=${editingId}` : "/api/users",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        },
      );
      if (!res.ok) return erroDaResposta(res, "Erro ao salvar o usuário.");
      const data = await res.json();
      setUsers((prev) =>
        editingId
          ? prev.map((user) => (user.id === data.id ? data : user))
          : [...prev, data],
      );
      setMessage(
        editingId
          ? "Usuário atualizado com sucesso."
          : "Usuário cadastrado com sucesso.",
      );
      return null;
    });
  }

  function startNew() {
    cadastro.abrirNovo();
    setMessage("");
  }

  function startEdit(user: UserRow) {
    cadastro.abrirEdicao(user.id, { name: user.name, email: user.email, role: user.role });
    setMessage("");
  }

  function handleDelete(id: number) {
    const usuario = users.find((u) => u.id === id);
    pedirExclusao({
      alvo: {
        titulo: "Remover usuário",
        descricao: usuario ? `Usuário nº ${usuario.id} · ${usuario.name} (${usuario.email})` : "Usuário",
        aviso: "A pessoa perde o acesso ao sistema.",
        botao: "Remover acesso",
      },
      url: `/api/users?id=${id}`,
      aoExcluir: () => {
        setUsers((prev) => prev.filter((u) => u.id !== id));
        if (editingId === id) cadastro.fechar();
        setMessage("Usuário removido.");
      },
    });
  }

  if (isLoading || !isAuthenticated || !isAdmin) {
    return null;
  }

  return (
    <div>
      {janelaExclusao}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ marginBottom: 6, color: COLORS.primaryDark }}>Usuários</h2>
        <button
          type="button"
          onClick={startNew}
          style={{ padding: "10px 18px", background: COLORS.newButtonGradient, color: "white", border: "none", borderRadius: 999, cursor: "pointer", fontWeight: 700 }}
        >
          + Novo usuário
        </button>
      </div>
      <p style={{ marginTop: 0, color: COLORS.primaryDarkAlt }}>
        Cadastre quem pode acessar o sistema. O acesso é feito por e-mail e
        código, sem senha — basta a pessoa estar cadastrada aqui.
      </p>

      {message && (
        <div
          style={{
            margin: "16px 0",
            padding: 14,
            background:
              message.includes("sucesso") || message.includes("removido")
                ? COLORS.successBg
                : "#fef2f2",
            border: COLORS.cardBorder,
            borderRadius: 8,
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
            titulo={editingId ? `Editar usuário nº ${editingId}` : "Novo usuário"}
            subtitulo="O acesso é por e-mail e código, sem senha."
            formId="form-usuario"
            salvando={cadastro.salvando}
            alterado={cadastro.alterado}
            onFechar={cadastro.fechar}
            textoSalvar={editingId ? "Atualizar" : "Cadastrar"}
          >
            {cadastro.erro && <ErroNaJanela texto={cadastro.erro} />}
            <form
              id="form-usuario"
              onSubmit={handleSubmit}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: 12,
              }}
            >
              <label style={{ fontWeight: 600, color: COLORS.primaryDark }}>
                Nome
                <input
                  autoFocus
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  required
                  style={campoStyle}
                />
              </label>
              <label style={{ fontWeight: 600, color: COLORS.primaryDark }}>
                E-mail
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                  required
                  style={campoStyle}
                />
              </label>
              <label style={{ fontWeight: 600, color: COLORS.primaryDark }}>
                Perfil
                <select
                  value={form.role}
                  onChange={(e) => setForm((prev) => ({ ...prev, role: e.target.value }))}
                  style={campoStyle}
                >
                  <option value="VIEWER">Visualizador</option>
                  <option value="EDITOR">Editor</option>
                  <option value="ADMIN">Administrador</option>
                </select>
              </label>
            </form>
          </JanelaCadastro>
        )}

        <section
          style={{
            background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
            padding: 20,
            borderRadius: 14,
            boxShadow: COLORS.cardShadow,
            border: COLORS.cardBorder,
          }}
        >
          <h3 style={{ margin: "0 0 12px", color: COLORS.primaryDark }}>
            Usuários cadastrados
          </h3>
          {loadingList ? (
            <p>Carregando...</p>
          ) : (
            <table
              style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}
            >
              <thead style={{ background: "rgba(255,255,255,0.35)" }}>
                <tr>
                  <th style={{ ...thStyle, width: 48 }} title="Número do usuário">Nº</th>
                  <th style={thStyle}>Nome</th>
                  <th style={thStyle}>E-mail</th>
                  <th style={thStyle}>Perfil</th>
                  <th style={thStyle}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      style={{ ...tdStyle, padding: 16 }}
                    >
                      Nenhum usuário cadastrado ainda.
                    </td>
                  </tr>
                ) : (
                  users.map((u, index) => (
                    <tr
                      key={u.id}
                      style={{
                        background:
                          index % 2 === 0
                            ? COLORS.tableRowEven
                            : COLORS.tableRowOdd,
                      }}
                    >
                      <td style={{ ...tdStyle, fontWeight: 700, color: COLORS.grayTextAlt }}>{u.id}</td>
                      <td
                        style={tdStyle}
                      >
                        {u.name}
                      </td>
                      <td
                        style={tdStyle}
                      >
                        {u.email}
                      </td>
                      <td
                        style={tdStyle}
                      >
                        <span style={qtyBadgeStyle}>
                          {ROLE_LABELS[u.role] || u.role}
                        </span>
                      </td>
                      <td style={{ ...tdStyle, padding: 8, whiteSpace: "nowrap" }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "center",
                            gap: 6,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => startEdit(u)}
                            style={{
                              ...actionButtonStyle,
                              background: COLORS.primary,
                            }}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(u.id)}
                            style={{
                              ...actionButtonStyle,
                              background: COLORS.dangerLight,
                            }}
                          >
                            Remover
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
