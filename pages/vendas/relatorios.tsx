// pages/vendas/relatorios.tsx
// Vendas → Relatórios: filtros de período e situação no topo, valendo para
// todas as abas.
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { authFetch } from "../../lib/apiClient";
import { COLORS } from "../../styles/theme";
import {
  buildBase,
  ComposicaoKit,
  filterBase,
  ModeloRelatorio,
  monthsBetween,
  MONTHS,
  PaymentMethodParam,
  PeriodMode,
  resolvePeriod,
  Situacao,
  SITUACOES,
  todayDay,
  VendaRelatorio,
} from "../../lib/relatorios";
import {
  buttonStyle,
  cardStyle,
  inputStyle,
  labelStyle,
} from "../../components/relatorios/ui";
import ProdutosTab from "../../components/relatorios/ProdutosTab";
import KitsTab from "../../components/relatorios/KitsTab";
import MesAMesTab from "../../components/relatorios/MesAMesTab";
import ClientesTab from "../../components/relatorios/ClientesTab";
import PagamentosTab from "../../components/relatorios/PagamentosTab";
import CompararTab from "../../components/relatorios/CompararTab";
import ParadosTab from "../../components/relatorios/ParadosTab";
import DateInput from "../../components/DateInput";
import {
  AReceberRow,
  ConfirmarPagamentoModal,
} from "../../components/vendas/ConfirmarPagamento";
import { useAuth } from "../../context";

const TABS = [
  { key: "produtos", label: "Produtos" },
  { key: "kits", label: "Kits" },
  { key: "mes-a-mes", label: "Mês a mês" },
  { key: "clientes", label: "Clientes" },
  { key: "pagamentos", label: "Pagamentos" },
  { key: "comparar", label: "Comparar" },
  { key: "parados", label: "Produtos parados" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function isTabKey(value: unknown): value is TabKey {
  return TABS.some((tab) => tab.key === value);
}

export default function RelatoriosVendas() {
  const router = useRouter();
  const { canEdit } = useAuth();
  const hoje = new Date();

  const [vendas, setVendas] = useState<VendaRelatorio[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodParam[]>([]);
  const [saleStatuses, setSaleStatuses] = useState<{ name: string }[]>([]);
  const [confirmando, setConfirmando] = useState<AReceberRow | null>(null);
  const [modelos, setModelos] = useState<ModeloRelatorio[]>([]);
  const [composicoesKits, setComposicoesKits] = useState<ComposicaoKit[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [periodMode, setPeriodMode] = useState<PeriodMode>("ano");
  const [periodMonth, setPeriodMonth] = useState(hoje.getMonth() + 1);
  const [periodYear, setPeriodYear] = useState(hoje.getFullYear());
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [situacao, setSituacao] = useState<Situacao>("vendas");

  const tab: TabKey = isTabKey(router.query.aba) ? router.query.aba : "produtos";
  function selectTab(key: TabKey) {
    router.replace({ pathname: router.pathname, query: { aba: key } }, undefined, {
      shallow: true,
      scroll: false,
    });
  }

  // Composição atual dos kits (para contar quantos kits saíram em cada venda).
  useEffect(() => {
    authFetch("/api/kits")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !Array.isArray(data?.kits)) return;
        setComposicoesKits(
          data.kits.map((kit: { nome: string; itens: { quantidade: number; modelo: { nome: string } }[] }) => ({
            kit: kit.nome,
            itens: kit.itens.map((i) => ({ produto: i.modelo.nome, quantidade: i.quantidade })),
          })),
        );
      })
      .catch((error) => console.error("Falha ao carregar kits:", error));
  }, []);

  useEffect(() => {
    async function load() {
      try {
        const [vendasRes, paymentRes, modelosRes, statusRes] = await Promise.all([
          authFetch("/api/vendas"),
          authFetch("/api/productTypes?category=paymentMethod"),
          authFetch("/api/modelos"),
          authFetch("/api/productTypes?category=saleStatus"),
        ]);
        const [vendasData, paymentData, modelosData, statusData] = await Promise.all([
          vendasRes.json(),
          paymentRes.json(),
          modelosRes.json(),
          statusRes.json(),
        ]);
        setSaleStatuses(statusRes.ok && Array.isArray(statusData) ? statusData : []);
        if (!vendasRes.ok || !Array.isArray(vendasData)) {
          throw new Error("Não foi possível carregar as vendas.");
        }
        setVendas(vendasData);
        setPaymentMethods(paymentRes.ok && Array.isArray(paymentData) ? paymentData : []);
        setModelos(modelosRes.ok && Array.isArray(modelosData) ? modelosData : []);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : "Erro ao carregar dados.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const base = useMemo(() => buildBase(vendas, paymentMethods), [vendas, paymentMethods]);

  const periodo = resolvePeriod(periodMode, {
    month: periodMonth,
    year: periodYear,
    from: periodFrom,
    to: periodTo,
  });
  const filtrado = filterBase(base, periodo, situacao);
  const fileSuffix =
    periodo.from || periodo.to
      ? `${periodo.from ?? "inicio"}_a_${periodo.to ?? "hoje"}`
      : "todo-periodo";

  // Meses do relatório "Mês a mês": do início ao fim do período, sem passar de hoje.
  const today = todayDay();
  const primeiroDia = base.itens.reduce<string | null>(
    (min, item) => (min === null || item.dia < min ? item.dia : min),
    null,
  );
  const mesesFrom = periodo.from ?? primeiroDia ?? today;
  const mesesTo = periodo.to && periodo.to < today ? periodo.to : today;
  const meses = mesesFrom <= mesesTo ? monthsBetween(mesesFrom, mesesTo) : [];

  const availableYears = Array.from(
    new Set([hoje.getFullYear(), ...base.vendas.map((v) => Number(v.dia.slice(0, 4)))]),
  ).sort((a, b) => b - a);

  // Para "Produtos parados" e "Clientes para chamar de volta", vale só venda efetiva.
  const efetivasPeriodo = filterBase(base, periodo, "vendas");
  const efetivasHistorico = filterBase(base, { from: null, to: null }, "vendas");

  return (
    <div>
      <h2 style={{ marginBottom: 6, color: COLORS.primaryDark }}>Relatórios de vendas</h2>
      <p style={{ marginTop: 0, color: COLORS.primaryDarkAlt }}>
        Escolha o período e a situação; os filtros valem para todas as abas.
      </p>

      {/* ---------- Filtros ---------- */}
      <section
        className="no-print"
        style={{
          ...cardStyle,
          display: "flex",
          alignItems: "end",
          gap: 12,
          flexWrap: "wrap",
          marginTop: 16,
        }}
      >
        <label style={labelStyle}>
          Período
          <select
            value={periodMode}
            onChange={(e) => setPeriodMode(e.target.value as PeriodMode)}
            style={inputStyle}
          >
            <option value="mes">Mês</option>
            <option value="ultimos3">Últimos 3 meses</option>
            <option value="ano">Ano</option>
            <option value="tudo">Todo o período</option>
            <option value="personalizado">Personalizado</option>
          </select>
        </label>
        {periodMode === "mes" && (
          <label style={labelStyle}>
            Mês
            <select
              value={periodMonth}
              onChange={(e) => setPeriodMonth(Number(e.target.value))}
              style={inputStyle}
            >
              {MONTHS.map((month, index) => (
                <option key={month} value={index + 1}>
                  {month}
                </option>
              ))}
            </select>
          </label>
        )}
        {(periodMode === "mes" || periodMode === "ano") && (
          <label style={labelStyle}>
            Ano
            <select
              value={periodYear}
              onChange={(e) => setPeriodYear(Number(e.target.value))}
              style={inputStyle}
            >
              {availableYears.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
        )}
        {periodMode === "personalizado" && (
          <>
            <label style={labelStyle}>
              De
              <DateInput
                value={periodFrom}
                onChange={setPeriodFrom}
                style={{ ...inputStyle, width: 150 }}
              />
            </label>
            <label style={labelStyle}>
              Até
              <DateInput
                value={periodTo}
                onChange={setPeriodTo}
                style={{ ...inputStyle, width: 150 }}
              />
            </label>
          </>
        )}
        <label style={labelStyle}>
          Situação
          <select
            value={situacao}
            onChange={(e) => setSituacao(e.target.value as Situacao)}
            style={inputStyle}
          >
            {SITUACOES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <div
          style={{
            marginLeft: "auto",
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <span style={{ color: COLORS.primaryDark, fontWeight: 700 }}>{periodo.label}</span>
          <button type="button" onClick={() => window.print()} style={buttonStyle}>
            🖨 Imprimir
          </button>
        </div>
      </section>

      {situacao === "com_doacoes" && (
        <p style={{ margin: "8px 0 0", color: COLORS.grayText, fontSize: 12 }}>
          Doações contam nas unidades, mas não no faturamento (não geram receita).
        </p>
      )}

      {base.semTipo.pedidos > 0 && (
        <div
          className="no-print"
          style={{
            marginTop: 16,
            padding: 14,
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#b91c1c",
            borderRadius: 8,
          }}
        >
          {base.semTipo.pedidos} venda(s) estão fora dos relatórios porque a forma de
          pagamento não tem tipo: <strong>{base.semTipo.formas.join(", ")}</strong>.
          Defina o tipo em Parâmetros → Formas de pagamento.
        </div>
      )}

      {/* ---------- Abas ---------- */}
      <nav
        className="no-print"
        role="tablist"
        style={{
          display: "flex",
          gap: 6,
          flexWrap: "wrap",
          marginTop: 20,
          marginBottom: 20,
          borderBottom: `2px solid ${COLORS.primaryBorderSoft}`,
        }}
      >
        {TABS.map((item) => {
          const active = item.key === tab;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectTab(item.key)}
              style={{
                padding: "9px 16px",
                border: "none",
                borderBottom: active
                  ? `3px solid ${COLORS.buttonGradientTo}`
                  : "3px solid transparent",
                marginBottom: -2,
                background: active ? COLORS.primarySoft : "transparent",
                borderRadius: "8px 8px 0 0",
                color: active ? COLORS.primaryDark : COLORS.primaryDarkAlt,
                fontWeight: active ? 800 : 600,
                cursor: "pointer",
              }}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {loading ? (
        <p style={{ color: COLORS.grayText }}>Carregando vendas…</p>
      ) : loadError ? (
        <p style={{ color: COLORS.danger }}>{loadError}</p>
      ) : (
        <>
          {tab === "produtos" && (
            <ProdutosTab itens={filtrado.itens} periodoLabel={periodo.label} fileSuffix={fileSuffix} />
          )}
          {tab === "kits" && (
            <KitsTab
              itens={filtrado.itens}
              composicoes={composicoesKits}
              periodoLabel={periodo.label}
              fileSuffix={fileSuffix}
            />
          )}
          {tab === "mes-a-mes" && (
            <MesAMesTab
              itens={filtrado.itens}
              meses={meses}
              periodoLabel={periodo.label}
              fileSuffix={fileSuffix}
            />
          )}
          {tab === "clientes" && (
            <ClientesTab
              vendas={filtrado.vendas}
              todasVendas={efetivasHistorico.vendas}
              periodoLabel={periodo.label}
              fileSuffix={fileSuffix}
            />
          )}
          {tab === "pagamentos" && (
            <PagamentosTab
              vendas={filtrado.vendas}
              todasVendas={base.vendas}
              periodoLabel={periodo.label}
              fileSuffix={fileSuffix}
              canEdit={canEdit}
              onConfirm={setConfirmando}
            />
          )}
          {tab === "comparar" && (
            <CompararTab
              base={base}
              periodMode={periodMode}
              periodo={periodo}
              situacao={situacao}
              fileSuffix={fileSuffix}
            />
          )}
          {tab === "parados" && (
            <ParadosTab
              modelos={modelos}
              itens={efetivasPeriodo.itens}
              todosItens={efetivasHistorico.itens}
              periodoLabel={periodo.label}
              fileSuffix={fileSuffix}
            />
          )}
        </>
      )}

      {confirmando && (
        <ConfirmarPagamentoModal<VendaRelatorio>
          row={confirmando}
          paymentMethods={paymentMethods}
          saleStatuses={saleStatuses}
          onClose={() => setConfirmando(null)}
          onConfirmed={(updated) => {
            setVendas((list) => list.map((v) => (v.id === updated.id ? updated : v)));
            setConfirmando(null);
          }}
        />
      )}
    </div>
  );
}
