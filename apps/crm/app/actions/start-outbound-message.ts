"use server";

import { revalidatePath } from "next/cache";
import {
  brazilPhoneE164Candidates,
  canonicalBrazilWhatsappE164,
} from "@crm/shared/phone";
import { claimLeadOwnerOnOutbound } from "@/lib/inbox/claim-lead-owner-on-outbound";
import { displayPersonName } from "@/lib/lead-identity";
import { crmTables as adminCrmTables, createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient, crmTables } from "@/lib/supabase/server";
import { registerZapiLidMapForPhoneDigits } from "@/lib/zapi/phone-exists";
import { sendZapiText } from "@/lib/zapi/send";

const MESSAGE_MAX = 4096;

type LeadRow = {
  id: string;
  phone_e164: string;
  owner_id: string | null;
  excluded_from_pipeline_at: string | null;
  contact_id: string | null;
};

type ConversationRow = {
  id: string;
  phone_e164: string;
  lead_id: string | null;
  conversation_kind: "lead" | "group";
};

function isUniqueViolation(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "23505" || /duplicate key|unique constraint/i.test(error.message ?? "");
}

function preferPhone<T extends { phone_e164: string }>(rows: T[], canonical: string): T | null {
  return rows.find((row) => row.phone_e164 === canonical) ?? rows[0] ?? null;
}

export async function startOutboundWhatsappMessage(input: { phone: string; message: string }) {
  const message = input.message.trim();
  if (!message) return { ok: false as const, error: "Escreva a mensagem." };
  if (message.length > MESSAGE_MAX) {
    return { ok: false as const, error: "A mensagem é longa demais para o WhatsApp." };
  }

  const canonical = canonicalBrazilWhatsappE164(input.phone);
  if (!canonical) {
    return {
      ok: false as const,
      error: "Telefone inválido. Use o DDD e o número, com ou sem +55.",
    };
  }
  const candidates = brazilPhoneE164Candidates(input.phone);
  if (!candidates.includes(canonical)) candidates.unshift(canonical);

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Não autenticado" };
  const crm = crmTables(supabase);

  const adminCrm = adminCrmTables(createAdminSupabaseClient());
  const { data: knownLeads, error: knownError } = await adminCrm
    .from("leads")
    .select("id, phone_e164, owner_id, excluded_from_pipeline_at, contact_id")
    .in("phone_e164", candidates);
  if (knownError) return { ok: false as const, error: knownError.message };

  const { data: visibleLeads, error: visibleError } = await crm
    .from("leads")
    .select("id, phone_e164, owner_id, excluded_from_pipeline_at, contact_id")
    .in("phone_e164", candidates);
  if (visibleError) return { ok: false as const, error: visibleError.message };

  if ((knownLeads?.length ?? 0) > 0 && (visibleLeads?.length ?? 0) === 0) {
    return {
      ok: false as const,
      error: "Esse número já é um lead e está com outra pessoa.",
    };
  }

  let lead = preferPhone((visibleLeads ?? []) as LeadRow[], canonical);
  let createdLead = false;
  if (!lead) {
    // INSERT ... RETURNING avalia a policy de SELECT. Em crm.leads ela chama
    // uma função STABLE que não enxerga a linha recém-inserida, então o
    // vendedor leva RLS mesmo com owner_id = auth.uid(). Sem .select() o
    // PostgREST faz INSERT puro (WITH CHECK) e a criação passa.
    const leadId = crypto.randomUUID();
    const { error: insertError } = await crm.from("leads").insert({
      id: leadId,
      phone_e164: canonical,
      source: "manual",
      status: "open",
      owner_id: user.id,
    });
    if (insertError) {
      if (isUniqueViolation(insertError)) {
        return {
          ok: false as const,
          error: "Esse número já é um lead e está com outra pessoa.",
        };
      }
      return { ok: false as const, error: insertError.message };
    }
    lead = {
      id: leadId,
      phone_e164: canonical,
      owner_id: user.id,
      excluded_from_pipeline_at: null,
      contact_id: null,
    };
    createdLead = true;
  }

  const phone = lead.phone_e164;
  const nowIso = new Date().toISOString();

  let contactName: string | null = null;
  if (lead.contact_id) {
    const { data: contact } = await crm
      .from("contacts")
      .select("full_name")
      .eq("id", lead.contact_id)
      .maybeSingle();
    contactName = contact?.full_name ?? null;
  } else {
    const { data: byPhone } = await crm
      .from("contacts")
      .select("id, full_name")
      .eq("phone_e164", phone)
      .maybeSingle();
    let contactId = byPhone?.id ?? null;
    contactName = byPhone?.full_name ?? null;
    if (!contactId) {
      const { data: insertedContact, error: contactError } = await crm
        .from("contacts")
        .insert({ phone_e164: phone })
        .select("id, full_name")
        .single();
      if (insertedContact) {
        contactId = insertedContact.id;
        contactName = insertedContact.full_name;
      } else if (isUniqueViolation(contactError)) {
        const { data: again } = await crm
          .from("contacts")
          .select("id, full_name")
          .eq("phone_e164", phone)
          .maybeSingle();
        contactId = again?.id ?? null;
        contactName = again?.full_name ?? null;
      }
    }
    if (contactId) {
      const { error: bindError } = await crm
        .from("leads")
        .update({ contact_id: contactId, updated_at: nowIso })
        .eq("id", lead.id);
      if (bindError) console.warn("[inbox] bind contact on outbound:", bindError.message);
    }
  }

  if (!lead.excluded_from_pipeline_at) {
    const { data: existingOpp, error: oppReadError } = await crm
      .from("opportunities")
      .select("id")
      .eq("lead_id", lead.id)
      .limit(1)
      .maybeSingle();
    if (oppReadError) return { ok: false as const, error: oppReadError.message };
    if (!existingOpp) {
      const { data: stage, error: stageError } = await crm
        .from("pipeline_stages")
        .select("id")
        .ilike("name", "LEADS")
        .order("sort_order", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (stageError) return { ok: false as const, error: stageError.message };
      if (!stage?.id) {
        return { ok: false as const, error: "Não encontrei a etapa inicial do funil." };
      }
      const { error: oppError } = await crm.from("opportunities").insert({
        lead_id: lead.id,
        stage_id: stage.id,
        title: `WhatsApp ${phone}`,
        owner_id: lead.owner_id ?? user.id,
      });
      if (oppError && !isUniqueViolation(oppError)) {
        return { ok: false as const, error: oppError.message };
      }
    }
  }

  const { data: conversations, error: conversationReadError } = await crm
    .from("conversations")
    .select("id, phone_e164, lead_id, conversation_kind")
    .eq("channel", "whatsapp")
    .in("phone_e164", candidates);
  if (conversationReadError) return { ok: false as const, error: conversationReadError.message };

  const leadConversations = ((conversations ?? []) as ConversationRow[]).filter(
    (row) => row.conversation_kind === "lead",
  );
  let conversation =
    leadConversations.find((row) => row.lead_id === lead.id) ??
    leadConversations.find((row) => row.phone_e164 === phone) ??
    null;

  if (!conversation) {
    const { data: insertedConversation, error: conversationError } = await crm
      .from("conversations")
      .insert({
        lead_id: lead.id,
        channel: "whatsapp",
        phone_e164: phone,
        conversation_kind: "lead",
        last_read_at: nowIso,
      })
      .select("id, phone_e164, lead_id, conversation_kind")
      .single();
    if (conversationError || !insertedConversation) {
      if (isUniqueViolation(conversationError)) {
        const { data: again } = await crm
          .from("conversations")
          .select("id, phone_e164, lead_id, conversation_kind")
          .eq("channel", "whatsapp")
          .eq("phone_e164", phone)
          .maybeSingle();
        if (!again || again.conversation_kind !== "lead") {
          return { ok: false as const, error: "Não foi possível abrir a conversa." };
        }
        conversation = again;
      } else {
        return {
          ok: false as const,
          error: conversationError?.message ?? "Não foi possível abrir a conversa.",
        };
      }
    } else {
      conversation = insertedConversation;
    }
  } else if (conversation.lead_id !== lead.id) {
    await crm
      .from("conversations")
      .update({ lead_id: lead.id, updated_at: nowIso })
      .eq("id", conversation.id);
  }

  if (!conversation) {
    return { ok: false as const, error: "Não foi possível abrir a conversa." };
  }

  const sendPhone = conversation.phone_e164;
  let providerMessageId: string | null = null;
  try {
    const sent = await sendZapiText(sendPhone, message);
    providerMessageId = sent.providerMessageId;
    try {
      await registerZapiLidMapForPhoneDigits(sendPhone);
    } catch (error) {
      console.warn("[inbox] registerZapiLidMapForPhoneDigits:", error);
    }
  } catch (error) {
    console.error("[inbox] outbound zapi:", error);
    return {
      ok: false as const,
      error: "Não foi possível enviar no WhatsApp. Confira o número e tente de novo.",
    };
  }

  const { error: messageError } = await crm.from("messages").insert({
    conversation_id: conversation.id,
    direction: "out",
    body: message,
    message_status: "sent",
    ...(providerMessageId ? { provider_message_id: providerMessageId } : {}),
  });
  if (messageError && !(isUniqueViolation(messageError) && providerMessageId)) {
    return {
      ok: false as const,
      error: "O WhatsApp recebeu a mensagem, mas o CRM não gravou. Confira a conversa antes de enviar de novo.",
    };
  }

  await crm.from("conversations").update({ updated_at: nowIso }).eq("id", conversation.id);

  await crm
    .from("tasks")
    .update({ done: true, updated_at: nowIso })
    .eq("lead_id", lead.id)
    .eq("done", false)
    .like("source_key", "whatsapp-call:%");

  const { error: logError } = await crm.from("activity_logs").insert({
    entity_type: "lead",
    entity_id: lead.id,
    action: createdLead ? "created_from_outbound" : "outbound_whatsapp",
    actor_id: user.id,
    payload: { message, phone: sendPhone },
  });
  if (logError) console.warn("[inbox] outbound activity:", logError.message);

  const claim = await claimLeadOwnerOnOutbound(crm, { leadId: lead.id, userId: user.id });
  if (!claim.ok) console.warn("[inbox] claimLeadOwnerOnOutbound after new chat:", claim.error);

  revalidatePath("/inbox");
  revalidatePath("/leads");
  revalidatePath("/pipeline");
  revalidatePath(`/leads/${lead.id}`);

  return {
    ok: true as const,
    conversationId: conversation.id,
    leadId: lead.id,
    phone: sendPhone,
    displayName: displayPersonName(contactName, sendPhone),
  };
}
