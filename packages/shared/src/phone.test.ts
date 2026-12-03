import { describe, expect, it } from "vitest";
import {
  brazilPhoneE164Candidates,
  brazilPhoneSearchVariants,
  canonicalBrazilWhatsappE164,
  isValidE164,
  normalizeBrazilPhoneToE164,
} from "./phone";

describe("normalizeBrazilPhoneToE164", () => {
  it("normaliza celular com DDD", () => {
    expect(normalizeBrazilPhoneToE164("(11) 98765-4321")).toBe("+5511987654321");
  });
  it("aceita já com 55", () => {
    expect(normalizeBrazilPhoneToE164("5511987654321")).toBe("+5511987654321");
  });
});

describe("canonicalBrazilWhatsappE164", () => {
  it("aceita DDI, máscara, zero de tronco e número local", () => {
    const expected = "+5511999999999";
    expect(canonicalBrazilWhatsappE164("+5511999999999")).toBe(expected);
    expect(canonicalBrazilWhatsappE164("5511999999999")).toBe(expected);
    expect(canonicalBrazilWhatsappE164("11999999999")).toBe(expected);
    expect(canonicalBrazilWhatsappE164("+55 (11) 99999-9999")).toBe(expected);
    expect(canonicalBrazilWhatsappE164("011999999999")).toBe(expected);
  });

  it("inclui o nono dígito de celular antigo e preserva telefone fixo", () => {
    expect(canonicalBrazilWhatsappE164("1188887777")).toBe("+5511988887777");
    expect(canonicalBrazilWhatsappE164("(11) 3333-4444")).toBe("+551133334444");
  });

  it("rejeita número sem DDD", () => {
    expect(canonicalBrazilWhatsappE164("999999999")).toBeNull();
  });
});

describe("brazilPhoneE164Candidates", () => {
  it("encontra o número com e sem o nono dígito", () => {
    expect(brazilPhoneE164Candidates("11988887777")).toEqual(
      expect.arrayContaining(["+5511988887777", "+551188887777"]),
    );
    expect(brazilPhoneE164Candidates("11 3333-4444")).not.toContain("+5511933334444");
  });
});

describe("isValidE164", () => {
  it("valida formato E.164", () => {
    expect(isValidE164("+5511987654321")).toBe(true);
    expect(isValidE164("5511")).toBe(false);
  });
});

describe("brazilPhoneSearchVariants", () => {
  it("gera versões com e sem DDI", () => {
    expect(brazilPhoneSearchVariants("(21) 98885-5420")).toEqual(
      expect.arrayContaining(["21988855420", "5521988855420"]),
    );
  });

  it("considera a versão histórica sem o nono dígito", () => {
    expect(brazilPhoneSearchVariants("21 98885-5420")).toEqual(
      expect.arrayContaining(["2188855420", "552188855420"]),
    );
    expect(brazilPhoneSearchVariants("+55 21 8885-5420")).toEqual(
      expect.arrayContaining(["21988855420", "5521988855420"]),
    );
  });

  it("não insere nono dígito em telefone fixo", () => {
    expect(brazilPhoneSearchVariants("(21) 2345-6789")).not.toContain("21923456789");
  });
});
