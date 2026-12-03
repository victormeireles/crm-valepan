"use client";

import { startOutboundWhatsappMessage } from "@/app/actions/start-outbound-message";
import { CrmIcon } from "@/components/crm-icon";
import { formatBrazilPhoneForDisplay } from "@/lib/lead-identity";
import { canonicalBrazilWhatsappE164 } from "@crm/shared/phone";
import { useEffect, useId, useRef, useState } from "react";

export type OutboundMessageResult = {
  conversationId: string;
  leadId: string;
  phone: string;
  displayName: string;
};

export function NewOutboundMessageButton({
  onSent,
}: {
  onSent: (result: OutboundMessageResult) => void;
}) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const titleId = useId();
  const phoneRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const frame = requestAnimationFrame(() => phoneRef.current?.focus());
    return () => {
      window.removeEventListener("keydown", onKey);
      cancelAnimationFrame(frame);
    };
  }, [open, loading]);

  function close() {
    if (loading) return;
    setOpen(false);
    setError(null);
  }

  function formatPhoneField() {
    const canonical = canonicalBrazilWhatsappE164(phone);
    if (!canonical) return;
    setPhone(formatBrazilPhoneForDisplay(canonical) ?? canonical);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const result = await startOutboundWhatsappMessage({ phone, message });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPhone("");
      setMessage("");
      setOpen(false);
      onSent(result);
    } catch (submitError) {
      console.error("[inbox] new outbound message:", submitError);
      setError("Não foi possível enviar a mensagem. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label="Nova mensagem"
        title="Nova mensagem"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-[var(--vp-wine)] text-[var(--vp-paper-pure)] shadow-[var(--sh-sm)] transition-opacity hover:opacity-90 max-md:size-11"
      >
        <CrmIcon name="chat" className="text-[18px]" />
      </button>
      {open ? (
        <div className="fixed inset-0 z-[80] flex items-end justify-center p-3 sm:items-center">
          <button
            type="button"
            aria-label="Fechar"
            className="absolute inset-0 bg-[rgba(35,0,4,0.35)]"
            onClick={close}
          />
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onSubmit={onSubmit}
            className="relative flex w-full max-w-md flex-col gap-3 rounded-3xl bg-[var(--vp-paper-pure)] p-4 shadow-[0_18px_50px_rgba(35,0,4,0.18)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id={titleId} className="text-[19px] font-extrabold leading-tight text-[var(--vp-ink-body)]">
                  Nova mensagem
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--vp-ink-muted)]">
                  Vale para quem ainda não está nos contatos. Se o lead não tiver responsável, ele fica com você.
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Fechar"
                className="grid size-11 shrink-0 cursor-pointer place-items-center text-[var(--vp-wine)]"
              >
                <CrmIcon name="close" className="text-[22px]" />
              </button>
            </div>
            <label className="block text-xs font-bold text-[var(--vp-ink-muted)]">
              Telefone
              <input
                ref={phoneRef}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                onBlur={formatPhoneField}
                inputMode="tel"
                autoComplete="tel"
                placeholder="11 99999-9999"
                className="mt-1 min-h-11 w-full rounded-2xl border border-[var(--vp-ink-line)] bg-[var(--vp-paper)] px-3 text-[15px] font-semibold text-[var(--vp-ink-body)] outline-none placeholder:font-normal placeholder:text-[var(--vp-ink-soft)]"
              />
            </label>
            <p className="text-[11px] leading-relaxed text-[var(--vp-ink-soft)]">
              Aceita +55 11 99999-9999, 5511999999999 ou 11999999999.
            </p>
            <label className="block text-xs font-bold text-[var(--vp-ink-muted)]">
              Mensagem
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                rows={4}
                placeholder="Escreva a mensagem"
                className="mt-1 w-full resize-none rounded-2xl border border-[var(--vp-ink-line)] bg-[var(--vp-paper)] px-3 py-2 text-[15px] text-[var(--vp-ink-body)] outline-none placeholder:text-[var(--vp-ink-soft)]"
              />
            </label>
            {error ? (
              <p role="alert" className="text-xs font-semibold text-[var(--vp-error)]">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={close}
                className="min-h-11 cursor-pointer rounded-full px-4 text-sm font-bold text-[var(--vp-ink-muted)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[var(--vp-wine)] px-4 text-sm font-bold text-[var(--vp-paper-pure)] disabled:cursor-default disabled:opacity-60"
              >
                <CrmIcon name="send" className="text-[16px]" />
                {loading ? "Enviando..." : "Enviar"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
