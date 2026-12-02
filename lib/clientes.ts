// lib/clientes.ts
// Regras do cadastro de clientes compartilhadas entre API e telas (sem
// dependências de servidor: pode ser importado pelas páginas).

/** Nome como será gravado: sem espaços sobrando. */
export function limparNome(nome: unknown): string {
  return String(nome ?? "").replace(/\s+/g, " ").trim();
}

/** Chave de comparação: ignora maiúsculas, acentos e espaços extras. */
export function chaveNome(nome: unknown): string {
  return limparNome(nome)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Texto opcional: vazio vira null. */
export function textoOpcional(valor: unknown): string | null {
  const texto = String(valor ?? "").trim();
  return texto ? texto : null;
}

/** Só os dígitos do WhatsApp; com DDD (10/11 dígitos) ganha o 55 do Brasil. */
export function whatsappDigits(whatsapp: string | null | undefined): string | null {
  const digits = String(whatsapp ?? "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if (digits.length >= 12) return digits;
  return null;
}

export function whatsappLink(whatsapp: string | null | undefined): string | null {
  const digits = whatsappDigits(whatsapp);
  return digits ? `https://wa.me/${digits}` : null;
}

export function instagramLink(instagram: string | null | undefined): string | null {
  const user = String(instagram ?? "").trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "");
  return user ? `https://instagram.com/${user}` : null;
}
