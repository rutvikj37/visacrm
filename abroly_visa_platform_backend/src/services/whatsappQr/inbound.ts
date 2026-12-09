import { handleWhatsappChange } from "../meta";
import { baileys } from "./lib";
import { qrLogger } from "./logger";

/**
 * Turn Baileys messages into the WhatsApp Cloud API webhook shape that handleWhatsappChange already
 * understands: known client → timeline + file saved on the lead (and copied into their visa case),
 * new number → lead or review inbox. Media bytes ride on `_bytes` so whatsappLeadMedia saves them
 * without asking Meta.
 */

const MAX_MEDIA_BYTES = 25 * 1024 * 1024;

const phoneDigits = (jid?: string | null) => {
    if (!jid || !String(jid).endsWith("@s.whatsapp.net")) return null;
    const digits = String(jid).split("@")[0].split(":")[0].replace(/\D/g, "");
    return digits.length >= 7 ? digits : null;
};

/**
 * The sender's phone number. Newer accounts arrive as a private id (…@lid) whose digits are NOT a
 * phone number; then use the number WhatsApp sends alongside, or Baileys' id → number map.
 */
const senderPhone = async (sock: any, key: any): Promise<string | null> => {
    const jid = String(key?.remoteJid || "");
    if (jid.endsWith("@s.whatsapp.net")) return phoneDigits(jid);
    if (!jid.endsWith("@lid")) return null;
    const alt = phoneDigits(key?.remoteJidAlt) || phoneDigits(key?.senderPn);
    if (alt) return alt;
    try {
        const pn = await sock?.signalRepository?.lidMapping?.getPNForLID?.(jid);
        return phoneDigits(pn);
    } catch {
        return null;
    }
};

/** Only one-to-one chats from clients: not our own messages, groups, status updates, channels or broadcasts. */
const isClientChat = (msg: any) => {
    const jid = String(msg?.key?.remoteJid || "");
    return Boolean(msg?.message) && !msg.key.fromMe && (jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid"));
};

const toCloudMessage = async (sock: any, msg: any, from: string): Promise<any | null> => {
    const B = await baileys();
    // unwraps view-once, disappearing-message and "document with caption" wrappers
    const content = B.normalizeMessageContent(msg.message);
    if (!content) return null;
    const kind = B.getContentType(content);
    const id = String(msg.key?.id || "").slice(0, 120);
    if (!id) return null;
    const base: any = { from, id, timestamp: String(msg.messageTimestamp || Math.floor(Date.now() / 1000)) };

    const download = async (part: any): Promise<Buffer | null> => {
        const size = Number(part?.fileLength || 0);
        if (size > MAX_MEDIA_BYTES) return null;
        try {
            const buffer: Buffer = await B.downloadMediaMessage({ ...msg, message: content }, "buffer", {}, { logger: qrLogger, reuploadRequest: sock.updateMediaMessage });
            return buffer && buffer.length <= MAX_MEDIA_BYTES ? buffer : null;
        } catch (error: any) {
            console.error("WhatsApp QR media download failed", id, error?.message || error);
            return null;
        }
    };

    switch (kind) {
        case "conversation":
            return { ...base, type: "text", text: { body: String(content.conversation || "").slice(0, 4000) } };
        case "extendedTextMessage":
            return { ...base, type: "text", text: { body: String(content.extendedTextMessage?.text || "").slice(0, 4000) } };
        case "documentMessage":
        case "imageMessage": {
            const isDoc = kind === "documentMessage";
            const part = content[kind];
            const bytes = await download(part);
            const filename = isDoc ? part?.fileName || part?.title || null : null;
            const media: any = {
                id,
                mime_type: part?.mimetype || null,
                ...(filename && { filename: String(filename).slice(0, 255) }),
                ...(part?.caption && { caption: String(part.caption).slice(0, 1000) }),
                // without bytes the timeline still gets "Document: name" (see handleWhatsappChange)
                ...(bytes && { _bytes: bytes }),
            };
            return { ...base, type: isDoc ? "document" : "image", [isDoc ? "document" : "image"]: media };
        }
        case "videoMessage":
            return { ...base, type: "video", video: { caption: content.videoMessage?.caption || null } };
        case "audioMessage":
            return { ...base, type: "audio", audio: {} };
        case "stickerMessage":
            return { ...base, type: "sticker", sticker: {} };
        case "locationMessage":
        case "liveLocationMessage":
            return { ...base, type: "location", location: {} };
        case "contactMessage":
        case "contactsArrayMessage":
            return { ...base, type: "contacts", contacts: [] };
        case "buttonsResponseMessage":
            return { ...base, type: "button", button: { text: content.buttonsResponseMessage?.selectedDisplayText || "[button]" } };
        case "listResponseMessage":
            return { ...base, type: "interactive", interactive: { list_reply: { title: content.listResponseMessage?.title || "[list]" } } };
        // reactions, edits, deletes, polls, protocol messages: nothing worth a timeline entry
        default:
            return null;
    }
};

/** Returns how many messages were passed on. */
export const ingestBaileysMessages = async (opts: { sock: any; integration: any; messages: any[] }) => {
    let count = 0;
    const phoneNumberId = String(opts.integration.dataValues.external_id);
    for (const msg of opts.messages || []) {
        try {
            if (!isClientChat(msg)) continue;
            const from = await senderPhone(opts.sock, msg.key);
            if (!from) continue;
            const message = await toCloudMessage(opts.sock, msg, from);
            if (!message) continue;
            // one message at a time, so two files sent together never race to create the same lead
            await handleWhatsappChange({
                metadata: { phone_number_id: phoneNumberId },
                contacts: [{ wa_id: from, profile: { name: msg.pushName || null } }],
                messages: [message],
            }, opts.integration);
            count += 1;
        } catch (error) {
            console.error("WhatsApp QR inbound message failed", opts.integration.dataValues.id, error);
        }
    }
    return count;
};
