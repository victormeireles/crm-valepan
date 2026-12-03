import { describe, expect, it } from "vitest";
import { writeMissError } from "./write-miss-error";

describe("writeMissError", () => {
  it("diz que não encontrou quando a linha nem aparece na leitura", () => {
    expect(
      writeMissError({
        rowVisible: false,
        notFound: "Resposta rápida não encontrada.",
        denied: "Sem permissão para alterar esta resposta rápida.",
      }),
    ).toBe("Resposta rápida não encontrada.");
  });

  it("diz falta de permissão quando a linha existe mas o UPDATE não pegou", () => {
    expect(
      writeMissError({
        rowVisible: true,
        notFound: "Resposta rápida não encontrada.",
        denied: "Sem permissão para alterar esta resposta rápida.",
      }),
    ).toBe("Sem permissão para alterar esta resposta rápida.");
  });
});
