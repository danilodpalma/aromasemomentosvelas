// Motivo obrigatório da exclusão (lib/exclusoes.ts).
import { describe, expect, it } from "vitest";
import { validarMotivo } from "../lib/exclusoes";

describe("motivo da exclusão", () => {
  it("aceita um motivo com pelo menos 3 letras, sem espaços sobrando", () => {
    expect(validarMotivo("  lançada   em duplicidade ")).toBe("lançada em duplicidade");
    expect(validarMotivo("teste")).toBe("teste");
  });

  it("recusa vazio, só espaços ou menos de 3 letras", () => {
    expect(validarMotivo("")).toBeNull();
    expect(validarMotivo("   ")).toBeNull();
    expect(validarMotivo("ok")).toBeNull();
    expect(validarMotivo(undefined)).toBeNull();
  });

  it("pontuação não conta como letra", () => {
    expect(validarMotivo("...")).toBeNull();
    expect(validarMotivo("a.b.")).toBeNull();
  });

  it("limita a 500 caracteres", () => {
    expect(validarMotivo("x".repeat(800))?.length).toBe(500);
  });
});
