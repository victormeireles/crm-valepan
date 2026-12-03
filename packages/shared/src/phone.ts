/** Normaliza dígitos BR comum (11 dígitos com DDD) para E.164 +55. Retorna null se inválido. */
export function normalizeBrazilPhoneToE164(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) return null;
  let d = digits;
  if (d.startsWith("55") && d.length >= 12) {
    return `+${d}`;
  }
  if (d.length === 10 || d.length === 11) {
    return `+55${d}`;
  }
  return null;
}

function brazilNationalDigits(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (!digits) return null;
  digits = digits.replace(/^0+/, "");
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    return digits.slice(2);
  }
  if (digits.length === 10 || digits.length === 11) return digits;
  return null;
}

function addBrazilMobileNinthDigit(national: string): string {
  if (national.length === 10 && /[6-9]/.test(national[2] ?? "")) {
    return `${national.slice(0, 2)}9${national.slice(2)}`;
  }
  return national;
}

/**
 * Telefone brasileiro pronto para WhatsApp e para gravar no CRM.
 * Aceita máscara, DDI 55, zero de tronco e celular antigo sem o nono dígito.
 */
export function canonicalBrazilWhatsappE164(input: string): string | null {
  const national = brazilNationalDigits(input);
  if (!national || !/^[1-9]\d{9,10}$/.test(national)) return null;
  const withMobileDigit = addBrazilMobileNinthDigit(national);
  if (!/^[1-9]\d{9,10}$/.test(withMobileDigit)) return null;
  return `+55${withMobileDigit}`;
}

/** Formas E.164 do mesmo número, inclusive a versão histórica sem o nono dígito. */
export function brazilPhoneE164Candidates(input: string): string[] {
  const found = new Set<string>();
  const addNational = (national: string) => {
    if (!/^[1-9]\d{9,10}$/.test(national)) return;
    found.add(`+55${national}`);
  };

  const canonical = canonicalBrazilWhatsappE164(input);
  if (canonical) found.add(canonical);

  const national = brazilNationalDigits(input);
  if (!national) return [...found];
  addNational(national);
  if (national.length === 11 && national[2] === "9" && /[6-9]/.test(national[3] ?? "")) {
    addNational(`${national.slice(0, 2)}${national.slice(3)}`);
  } else if (national.length === 10 && /[6-9]/.test(national[2] ?? "")) {
    addNational(`${national.slice(0, 2)}9${national.slice(2)}`);
  }
  return [...found];
}

export function isValidE164(phone: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test(phone.trim());
}

/**
 * Formas numéricas equivalentes para busca de telefones brasileiros.
 *
 * Além de aceitar DDI/máscara, considera a representação histórica do WhatsApp
 * em que celulares brasileiros podem chegar sem o nono dígito após o DDD.
 * Os valores retornados contêm somente números e são seguros para filtros de banco.
 */
export function brazilPhoneSearchVariants(input: string): string[] {
  const digits = input.replace(/\D/g, "");
  if (!digits) return [];

  const variants = new Set<string>();
  const addNational = (national: string) => {
    if (!national) return;
    variants.add(national);
    variants.add(`55${national}`);
  };

  variants.add(digits);
  const national =
    digits.startsWith("55") && (digits.length === 12 || digits.length === 13)
      ? digits.slice(2)
      : digits;
  addNational(national);

  if (national.length === 11 && national[2] === "9" && /[6-9]/.test(national[3] ?? "")) {
    addNational(`${national.slice(0, 2)}${national.slice(3)}`);
  } else if (national.length === 10 && /[6-9]/.test(national[2] ?? "")) {
    addNational(`${national.slice(0, 2)}9${national.slice(2)}`);
  } else if (
    national.length === 9 &&
    national[0] === "9" &&
    /[6-9]/.test(national[1] ?? "")
  ) {
    variants.add(national.slice(1));
  } else if (national.length === 8 && /[6-9]/.test(national[0] ?? "")) {
    variants.add(`9${national}`);
  }

  return [...variants].filter((value) => value.length >= 4);
}
