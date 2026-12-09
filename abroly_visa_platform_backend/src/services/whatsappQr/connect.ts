import QRCode from "qrcode";
import LeadIntegration from "../../model/LeadIntegration";
import WhatsappQrSession from "../../model/WhatsappQrSession";
import { generatePublicKey } from "../../helpers/crypto";
import { parseJsonValue } from "../../helpers/json";
import { assertSourceAllowed } from "../saas";
import { hasModule } from "../modules";
import { isAutoCreateEnabled } from "../whatsappPending";
import { hasSavedLogin } from "./authState";

/*
 * Agency side of "WhatsApp by QR code". The connection itself lives in one worker (runner.ts / session.ts);
 * these functions only change whatsapp_qr_sessions.desired and read what the runner reports.
 */

// the runner marks a live connection every minute; much older means no worker is running it
const STALE_MS = 3 * 60 * 1000;
// WhatsApp replaces the QR code about every 20 seconds
const QR_FRESH_MS = 60 * 1000;

const ensureAllowed = async (agencyUuid: string) => {
    if (!(await hasModule(agencyUuid, "whatsapp_qr"))) {
        return { ok: false as const, message: "WhatsApp by QR code is not enabled for your agency. Ask TechX to turn it on." };
    }
    try {
        // reuse the same plan source gate as Cloud API WhatsApp
        await assertSourceAllowed(agencyUuid, "whatsapp");
    } catch (e: any) {
        return { ok: false as const, message: e.message || "WhatsApp is not included in your plan" };
    }
    return { ok: true as const };
};

export const presentQrSession = async (session: any, opts?: { includeQrImage?: boolean }) => {
    const d = session?.dataValues || session || {};
    let qr_image: string | null = null;
    const qrFresh = d.qr && d.status === "pairing" && d.desired === "on" && d.qr_at && Date.now() - new Date(d.qr_at).getTime() < QR_FRESH_MS;
    const stale = d.status === "connected" && (!d.last_seen_at || Date.now() - new Date(d.last_seen_at).getTime() > STALE_MS);
    if (opts?.includeQrImage && qrFresh) {
        try {
            qr_image = await QRCode.toDataURL(String(d.qr), { margin: 1, width: 280 });
        } catch { qr_image = null; }
    }
    return {
        status: stale ? "connecting" : d.status || "idle",
        desired: d.desired || "off",
        phone: d.phone || null,
        profile_name: d.profile_name || null,
        connected_at: d.connected_at || null,
        last_message_at: d.last_message_at || null,
        last_seen_at: d.last_seen_at || null,
        last_error: d.last_error || null,
        qr_at: d.qr_at || null,
        has_qr: Boolean(qrFresh),
        qr_image,
        receive_only: true,
    };
};

/** Start (or resume) a QR WhatsApp link for this agency. Creates the integration row if needed. */
export const startWhatsappQr = async (agencyUuid: string) => {
    const gate = await ensureAllowed(agencyUuid);
    if (!gate.ok) return gate;

    let integration: any = await LeadIntegration.findOne({
        where: { agency_uuid: agencyUuid, type: "whatsapp_qr" },
        order: [["id", "ASC"]],
    });

    if (!integration) {
        integration = await LeadIntegration.create({
            agency_uuid: agencyUuid,
            type: "whatsapp_qr",
            name: "WhatsApp (QR)",
            public_key: generatePublicKey(),
            external_id: `pending_${generatePublicKey().slice(0, 12)}`,
            status: "active",
            // review first: a business WhatsApp gets many chats that are not leads; files from existing clients save either way
            settings: { auto_create_leads: false, receive_only: true, link_method: "qr" },
            credentials: null,
        });
    } else {
        await LeadIntegration.update({ status: "active", last_error: null }, { where: { id: integration.dataValues.id } });
        integration = await LeadIntegration.findByPk(integration.dataValues.id);
    }

    const id = integration.dataValues.id;
    let session: any = await WhatsappQrSession.findOne({ where: { integration_id: id } });
    if (!session) {
        session = await WhatsappQrSession.create({
            integration_id: id,
            agency_uuid: agencyUuid,
            desired: "on",
            status: "pairing",
            pairing_started_at: new Date(),
        });
    } else {
        // if already connected and desired on, just return status; otherwise request pairing/connect
        const alreadyOn = session.dataValues.desired === "on" && session.dataValues.status === "connected";
        if (!alreadyOn) {
            const saved = await hasSavedLogin(id);
            await WhatsappQrSession.update({
                desired: "on",
                status: saved ? "connecting" : "pairing",
                qr: null,
                last_error: null,
                // the QR code stops after 3 minutes unscanned (session.ts)
                pairing_started_at: saved ? null : new Date(),
            }, { where: { id: session.dataValues.id } });
            session = await WhatsappQrSession.findByPk(session.dataValues.id);
        }
    }

    return {
        ok: true as const,
        message: session.dataValues.status === "connected"
            ? "WhatsApp is already connected"
            : "Scan the QR code with WhatsApp → Linked devices",
        integration_uuid: integration.dataValues.uuid,
        session: await presentQrSession(session, { includeQrImage: true }),
        has_saved_login: await hasSavedLogin(id),
    };
};

export const whatsappQrStatus = async (agencyUuid: string) => {
    const allowed = await hasModule(agencyUuid, "whatsapp_qr");
    const integration: any = await LeadIntegration.findOne({
        where: { agency_uuid: agencyUuid, type: "whatsapp_qr" },
        order: [["id", "ASC"]],
    });
    if (!integration) {
        return {
            ok: true as const,
            enabled: allowed,
            connected: false,
            integration: null,
            session: null,
        };
    }
    const session: any = await WhatsappQrSession.findOne({ where: { integration_id: integration.dataValues.id } });
    return {
        ok: true as const,
        enabled: allowed,
        connected: session ? (await presentQrSession(session)).status === "connected" : false,
        integration: {
            uuid: integration.dataValues.uuid,
            name: integration.dataValues.name,
            status: integration.dataValues.status,
            settings: parseJsonValue(integration.dataValues.settings) || {},
            leads_received: integration.dataValues.leads_received,
            last_lead_at: integration.dataValues.last_lead_at,
            last_error: integration.dataValues.last_error,
            auto_create_leads: isAutoCreateEnabled((parseJsonValue(integration.dataValues.settings) || {}).auto_create_leads),
        },
        session: session ? await presentQrSession(session, { includeQrImage: true }) : null,
        has_saved_login: await hasSavedLogin(integration.dataValues.id),
    };
};

/** Soft stop: keep login keys so reconnecting does not need a new QR. */
export const pauseWhatsappQr = async (agencyUuid: string) => {
    const integration: any = await LeadIntegration.findOne({ where: { agency_uuid: agencyUuid, type: "whatsapp_qr" } });
    if (!integration) return { ok: false as const, message: "WhatsApp QR is not set up" };
    await WhatsappQrSession.update({
        desired: "off",
        status: "idle",
        qr: null,
        last_seen_at: new Date(),
    }, { where: { integration_id: integration.dataValues.id } });
    await LeadIntegration.update({ status: "inactive" }, { where: { id: integration.dataValues.id } });
    return { ok: true as const, message: "WhatsApp QR paused. Your login is kept — press Connect to resume." };
};

/** Full disconnect: the runner logs out of WhatsApp (gone from Linked devices) and wipes the saved login. */
export const disconnectWhatsappQr = async (agencyUuid: string) => {
    const integration: any = await LeadIntegration.findOne({ where: { agency_uuid: agencyUuid, type: "whatsapp_qr" } });
    if (!integration) return { ok: false as const, message: "WhatsApp QR is not set up" };
    await WhatsappQrSession.update({ desired: "logout", qr: null, last_error: null }, { where: { integration_id: integration.dataValues.id } });
    return { ok: true as const, message: "WhatsApp disconnected. Leads and documents already saved are kept." };
};

/** Lead source deleted: unlink from the phone too (the runner does the logout from this row). */
export const removeWhatsappQrIntegration = async (_agencyUuid: string, integrationId: number) => {
    await WhatsappQrSession.update({ desired: "logout", qr: null }, { where: { integration_id: integrationId } });
};
