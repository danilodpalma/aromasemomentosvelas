// Regras do cadastro de clientes (lib/clientes.ts).
import { describe, expect, it } from "vitest";
import { chaveNome, instagramLink, limparNome, textoOpcional, whatsappLink } from "../lib/clientes";

describe("nome da cliente", () => {
  it("tira espaços sobrando", () => {
    expect(limparNome("  Gabi   Irmã \t")).toBe("Gabi Irmã");
  });

  it("compara sem acento, maiúsculas e espaços extras", () => {
    expect(chaveNome("Jacúta ")).toBe(chaveNome("jacuta"));
    expect(chaveNome("Zeni")).not.toBe(chaveNome("Zen"));
  });

  it("texto vazio vira null", () => {
    expect(textoOpcional("   ")).toBeNull();
    expect(textoOpcional(" Casa 18 ")).toBe("Casa 18");
  });
});

describe("links de contato", () => {
  it("WhatsApp com DDD ganha o 55 do Brasil", () => {
    expect(whatsappLink("(11) 98765-4321")).toBe("https://wa.me/5511987654321");
    expect(whatsappLink("24 9926-7667")).toBe("https://wa.me/552499267667");
  });

  it("WhatsApp já com 55 é mantido e número incompleto não gera link", () => {
    expect(whatsappLink("+55 11 98765-4321")).toBe("https://wa.me/5511987654321");
    expect(whatsappLink("98765")).toBeNull();
    expect(whatsappLink(null)).toBeNull();
  });

  it("Instagram aceita @usuario ou o link do perfil", () => {
    expect(instagramLink("@aromasemomentos")).toBe("https://instagram.com/aromasemomentos");
    expect(instagramLink("https://www.instagram.com/aromasemomentos/")).toBe("https://instagram.com/aromasemomentos");
    expect(instagramLink("")).toBeNull();
  });
});
