import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import Head from "next/head";
import { useAuth } from "../context";
import { COLORS } from "../styles/theme";

type MenuLink = { href: string; label: string };
type MenuItem = MenuLink & { children?: MenuLink[] };

const menuItems: MenuItem[] = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/insumos", label: "Insumos" },
  { href: "/modelos", label: "Modelos" },
  { href: "/calculo", label: "Cálculo" },
  { href: "/compras", label: "Compras" },
  { href: "/estoque", label: "Estoque" },
  { href: "/producao", label: "Produção" },
  {
    href: "/vendas",
    label: "Vendas",
    children: [
      { href: "/vendas", label: "Lançamentos" },
      { href: "/vendas/clientes", label: "Clientes" },
      { href: "/vendas/relatorios", label: "Relatórios" },
    ],
  },
  { href: "/parametros", label: "Parâmetros" },
];

/** Todas as páginas do menu (itens e subitens), para montar o título da aba. */
const allMenuPages: MenuLink[] = menuItems.flatMap((item) =>
  item.children
    ? item.children.map((child) => ({
        href: child.href,
        label: `${item.label} - ${child.label}`,
      }))
    : [item],
);

function pillStyle(active: boolean): React.CSSProperties {
  return {
    textDecoration: "none",
    color: active ? COLORS.white : COLORS.primaryBorder,
    fontWeight: active ? 700 : 500,
    padding: "7px 12px",
    borderRadius: 999,
    background: active
      ? `linear-gradient(135deg, ${COLORS.buttonGradientFrom} 0%, ${COLORS.buttonGradientTo} 100%)`
      : "transparent",
  };
}

/** Item do menu com submenu: abre ao passar o mouse ou ao clicar/tocar. */
function MenuDropdown({ item, pathname }: { item: MenuItem; pathname: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const children = item.children ?? [];
  const active = children.some((child) => child.href === pathname);

  // Fecha ao trocar de página ou ao clicar fora.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    function handleClick(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div
      ref={ref}
      style={{ position: "relative" }}
      // Hover só com mouse; no celular o toque abre e tocar fora fecha.
      onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        style={{
          ...pillStyle(active),
          border: "none",
          cursor: "pointer",
          font: "inherit",
        }}
      >
        {item.label} <span style={{ fontSize: 10 }}>▾</span>
      </button>
      {open && (
        <div
          role="menu"
          style={{
            position: "absolute",
            top: "100%",
            left: "50%",
            transform: "translateX(-50%)",
            paddingTop: 6,
            zIndex: 200,
          }}
        >
          <div
            style={{
              minWidth: 170,
              background: COLORS.white,
              border: COLORS.cardBorder,
              borderRadius: 12,
              boxShadow: COLORS.cardShadowLarge,
              padding: 6,
              display: "grid",
              gap: 2,
            }}
          >
            {children.map((child) => {
              const childActive = child.href === pathname;
              return (
                <Link
                  key={child.href}
                  href={child.href}
                  role="menuitem"
                  style={{
                    textDecoration: "none",
                    padding: "8px 12px",
                    borderRadius: 8,
                    color: childActive ? COLORS.primaryDark : COLORS.primaryBorder,
                    fontWeight: childActive ? 700 : 500,
                    background: childActive ? COLORS.primarySoft : "transparent",
                    whiteSpace: "nowrap",
                  }}
                >
                  {child.label}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Layout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, isAuthenticated, isAdmin, isLoading, logout } = useAuth();
  const isLoginPage = router.pathname === "/login";
  const mustLogin = !isLoading && !isAuthenticated && !isLoginPage;

  // Todas as telas exigem login, exceto a própria tela de login.
  useEffect(() => {
    if (mustLogin) router.replace("/login");
  }, [mustLogin, router]);

  // Ao rolar a página, o cabeçalho fica fixo e compacto (logo menor).
  // Limites diferentes para recolher e expandir evitam que o cabeçalho
  // "pisque" quando a rolagem para perto do ponto de troca.
  const [compactHeader, setCompactHeader] = useState(false);
  useEffect(() => {
    function handleScroll() {
      const y = window.scrollY;
      setCompactHeader((compact) => (compact ? y > 10 : y > 80));
    }
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  function handleLogout() {
    logout();
    router.push("/login");
  }

  // Descobre qual item do menu corresponde à página aberta no momento
  const currentMenu = allMenuPages.find((item) => item.href === router.pathname);

  // Se encontrar o menu, monta "Aromas e Momentos | Nome". Se não encontrar (ex: home), deixa apenas "Aromas e Momentos"
  const pageTitle = currentMenu
    ? `Aromas e Momentos | ${currentMenu.label}`
    : "Aromas e Momentos";

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "rgb(255, 246, 235)",
        color: COLORS.primaryBorder,
      }}
    >
      {/* O componente Head agora utiliza a variável pageTitle para atualizar o título automaticamente */}
      <Head>
        <title>{pageTitle}</title>
        <link rel="icon" href="/favicon.png" type="image/png" />
      </Head>

      <header
        className="no-print"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 100,
          borderBottom: COLORS.cardBorder,
          background: `linear-gradient(135deg, ${COLORS.cardGradientFrom} 0%, ${COLORS.cardGradientTo} 100%)`,
          padding: compactHeader ? "10px 24px" : "24px 24px",
          boxShadow: compactHeader
            ? "0 6px 18px rgba(92, 54, 24, 0.16)"
            : "0 6px 18px rgba(92, 54, 24, 0.08)",
          transition: "padding 0.25s ease, box-shadow 0.25s ease",
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: "0 auto",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: compactHeader ? 6 : 20,
            transition: "gap 0.25s ease",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Link href="/">
              <img
                src="/Logo1.png"
                alt="Aromase Momentos"
                style={{
                  height: compactHeader ? 34 : 70,
                  width: "auto",
                  maxWidth: 600,
                  cursor: "pointer",
                  transition: "transform 0.2s ease, height 0.25s ease",
                }}
                onMouseOver={(e) =>
                  (e.currentTarget.style.transform = "scale(1.05)")
                }
                onMouseOut={(e) =>
                  (e.currentTarget.style.transform = "scale(1)")
                }
              />
            </Link>
          </div>
          <nav
            style={{
              display: "flex",
              gap: 12,
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {menuItems.map((item) =>
              item.children ? (
                <MenuDropdown
                  key={item.href}
                  item={item}
                  pathname={router.pathname}
                />
              ) : (
                <Link
                  key={item.href}
                  href={item.href}
                  style={pillStyle(router.pathname === item.href)}
                >
                  {item.label}
                </Link>
              ),
            )}
            {isAdmin && (
              <Link
                href="/usuarios"
                style={{
                  textDecoration: "none",
                  color:
                    router.pathname === "/usuarios"
                      ? COLORS.white
                      : COLORS.primaryBorder,
                  fontWeight: router.pathname === "/usuarios" ? 700 : 500,
                  padding: "7px 12px",
                  borderRadius: 999,
                  background:
                    router.pathname === "/usuarios"
                      ? `linear-gradient(135deg, ${COLORS.buttonGradientFrom} 0%, ${COLORS.buttonGradientTo} 100%)`
                      : "transparent",
                }}
              >
                Usuários
              </Link>
            )}
            {isAuthenticated ? (
              <button
                type="button"
                onClick={handleLogout}
                style={{
                  padding: "7px 14px",
                  borderRadius: 999,
                  border: "1px solid rgb(167, 117, 75)",
                  background: "transparent",
                  color: COLORS.primaryBorder,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
                title={user?.email}
              >
                Sair
              </button>
            ) : (
              <Link
                href="/login"
                style={{
                  textDecoration: "none",
                  padding: "7px 14px",
                  borderRadius: 999,
                  border: "1px solid rgb(167, 117, 75)",
                  color: COLORS.primaryBorder,
                  fontWeight: 600,
                }}
              >
                Entrar
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main
        style={{
          maxWidth: 1440,
          margin: "24px auto",
          padding: "0 24px 40px",
        }}
      >
        {isLoginPage || isAuthenticated ? children : null}
      </main>
    </div>
  );
}
