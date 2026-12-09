import LeadIntegration from "../../model/LeadIntegration";
import WhatsappQrSession from "../../model/WhatsappQrSession";
import { leadRecipients, notifyLater } from "../notifications";
import { clearLogin, useDbAuthState } from "./authState";
import { ingestBaileysMessages } from "./inbound";
import { baileys } from "./lib";
import { qrLogger } from "./logger";

/**
 * The live WhatsApp connections (sockets) of the process that holds the runner lease (runner.ts).
 * Receive only: nothing is ever sent from these numbers, and the phone keeps its notifications.
 */

const PAIRING_TIMEOUT_MS = 3 * 60 * 1000;

type Live = { sock: any; integrationId: number; closing: boolean };

const live = new Map<number, Live>();
const starting = new Set<number>();
// back-off after a dropped connection: the runner waits until nextAttempt before reconnecting
const retries = new Map<number, number>();
const nextAttempt = new Map<number, number>();

const patchSession = (integrationId: number, values: Record<string, any>) =>
    WhatsappQrSession.update(values, { where: { integration_id: integrationId } }).catch((e) => console.error("WhatsApp QR session update failed", e));

const digitsOfMe = (sock: any) => {
    const id = sock?.user?.id || sock?.authState?.creds?.me?.id;
    if (!id) return null;
    return String(id).split(":")[0].split("@")[0].replace(/\D/g, "") || null;
};

const alertOwner = async (agencyUuid: string, title: string, body: string) => {
    notifyLater({
        agencyUuid,
        recipientIds: await leadRecipients(agencyUuid, null),
        type: "whatsapp_message",
        title,
        body,
        link: "/crm/sources",
        dedupeKey: `wa-qr:${agencyUuid}:${new Date().toISOString().slice(0, 13)}`,
    } as any);
};

export const isSessionLive = (integrationId: number) => live.has(integrationId) || starting.has(integrationId);

export const canRetryNow = (integrationId: number) => (nextAttempt.get(integrationId) || 0) <= Date.now();

export const liveSessionIds = () => [...live.keys()];

export const forgetRetry = (integrationId: number) => {
    retries.delete(integrationId);
    nextAttempt.delete(integrationId);
};

export const startSession = async (integrationId: number) => {
    if (isSessionLive(integrationId)) return;
    starting.add(integrationId);
    try {
        const integration: any = await LeadIntegration.findByPk(integrationId);
        if (!integration || integration.dataValues.type !== "whatsapp_qr" || integration.dataValues.status !== "active") return;
        const session: any = await WhatsappQrSession.findOne({ where: { integration_id: integrationId } });
        if (!session || session.dataValues.desired !== "on") return;
        const agencyUuid = integration.dataValues.agency_uuid;

        const B = await baileys();
        const { state, saveCreds } = await useDbAuthState(integrationId);
        const registered = () => Boolean(state.creds?.registered || state.creds?.me?.id);
        let version: any;
        try {
            version = (await B.fetchLatestBaileysVersion()).version;
        } catch { /* use the version bundled with Baileys */ }

        const sock = B.makeWASocket({
            ...(version && { version }),
            auth: { creds: state.creds, keys: B.makeCacheableSignalKeyStore(state.keys, qrLogger) },
            logger: qrLogger,
            // shown on the phone under Linked devices
            browser: ["TechX CRM", "Chrome", "1.0"],
            markOnlineOnConnect: false,
            syncFullHistory: false,
            shouldSyncHistoryMessage: () => false,
            generateHighQualityLinkPreview: false,
            getMessage: async () => undefined,
        });
        const entry: Live = { sock, integrationId, closing: false };
        live.set(integrationId, entry);
        await patchSession(integrationId, registered()
            ? { status: "connecting", qr: null }
            : { status: "pairing", ...(session.dataValues.pairing_started_at ? {} : { pairing_started_at: new Date() }) });

        sock.ev.on("creds.update", () => { saveCreds().catch((e: any) => console.error("WhatsApp QR save login failed", e)); });

        sock.ev.on("messages.upsert", async (ev: any) => {
            // "notify" = new messages; "append" = old ones synced from the phone, never imported
            if (entry.closing || ev?.type !== "notify") return;
            try {
                const fresh: any = await LeadIntegration.findByPk(integrationId);
                if (!fresh || fresh.dataValues.status !== "active") return;
                const count = await ingestBaileysMessages({ sock, integration: fresh, messages: ev.messages || [] });
                if (count) await patchSession(integrationId, { last_message_at: new Date() });
            } catch (error) {
                console.error("WhatsApp QR inbound failed", integrationId, error);
            }
        });

        sock.ev.on("connection.update", async (update: any) => {
            if (entry.closing || live.get(integrationId) !== entry) return;
            const { connection, lastDisconnect, qr } = update || {};

            if (qr) {
                await patchSession(integrationId, { status: "pairing", qr: String(qr), qr_at: new Date() });
                return;
            }

            if (connection === "open") {
                forgetRetry(integrationId);
                const phone = digitsOfMe(sock);
                const name = sock.user?.name || sock.user?.notify || null;
                if (phone) {
                    await LeadIntegration.update(
                        { external_id: phone, name: `WhatsApp QR (+${phone})`, last_error: null },
                        { where: { id: integrationId } },
                    );
                }
                await patchSession(integrationId, {
                    status: "connected", qr: null, phone, profile_name: name, pairing_started_at: null,
                    connected_at: new Date(), last_seen_at: new Date(), last_error: null,
                });
                return;
            }

            if (connection !== "close") return;
            live.delete(integrationId);
            const code = lastDisconnect?.error?.output?.statusCode ?? lastDisconnect?.error?.statusCode ?? null;
            const R = B.DisconnectReason;

            if (code === R.loggedOut || code === R.forbidden) {
                // unlinked from the phone (or blocked by WhatsApp): the saved login is useless now
                await clearLogin(integrationId);
                await patchSession(integrationId, {
                    desired: "off", status: "logged_out", qr: null, phone: null, connected_at: null,
                    last_error: "WhatsApp was logged out from the phone. Scan the QR code again to reconnect.",
                });
                await LeadIntegration.update({ last_error: "WhatsApp logged out - scan the QR code again" }, { where: { id: integrationId } });
                await alertOwner(agencyUuid, "WhatsApp disconnected", "WhatsApp was logged out from the phone. Open Lead sources and scan the QR code again so client documents keep saving.");
                return;
            }
            if (code === R.connectionReplaced) {
                // another process took over this login (during a deploy); it reports from now on
                return;
            }

            const fresh: any = await WhatsappQrSession.findOne({ where: { integration_id: integrationId }, attributes: ["desired", "pairing_started_at"] });
            if (!fresh || fresh.dataValues.desired !== "on") return;
            const pairingSince = fresh.dataValues.pairing_started_at ? new Date(fresh.dataValues.pairing_started_at).getTime() : Date.now();
            if (!registered() && code !== R.restartRequired && Date.now() - pairingSince > PAIRING_TIMEOUT_MS) {
                await clearLogin(integrationId);
                await patchSession(integrationId, {
                    desired: "off", status: "idle", qr: null, pairing_started_at: null,
                    last_error: "The QR code was not scanned in time. Tap Show QR code to get a new one.",
                });
                return;
            }

            // 515 right after scanning is normal: reconnect at once; anything else: back off up to 1 minute
            const tries = (retries.get(integrationId) || 0) + 1;
            retries.set(integrationId, tries);
            const restart = code === R.restartRequired;
            nextAttempt.set(integrationId, Date.now() + (restart ? 0 : Math.min(60_000, 2000 * 2 ** Math.min(tries, 5))));
            await patchSession(integrationId, {
                status: registered() ? "connecting" : "pairing",
                last_error: restart || !registered() ? null : `Connection lost (${code ?? "unknown"}), reconnecting…`,
            });
            if (restart) startSession(integrationId).catch((e) => console.error("WhatsApp QR reconnect failed", integrationId, e));
        });
    } catch (error: any) {
        console.error("WhatsApp QR start failed", integrationId, error);
        live.delete(integrationId);
        const tries = (retries.get(integrationId) || 0) + 1;
        retries.set(integrationId, tries);
        nextAttempt.set(integrationId, Date.now() + Math.min(60_000, 5000 * tries));
        await patchSession(integrationId, { status: "error", last_error: String(error?.message || error).slice(0, 900) });
    } finally {
        starting.delete(integrationId);
    }
};

/** Close the connection; with logout the CRM also disappears from the phone's Linked devices. */
export const stopSession = async (integrationId: number, opts?: { logout?: boolean; clearKeys?: boolean }) => {
    const cur = live.get(integrationId);
    if (cur) {
        cur.closing = true;
        live.delete(integrationId);
        try {
            if (opts?.logout) await cur.sock.logout();
            else cur.sock.end(undefined);
        } catch { /* already closed */ }
    }
    forgetRetry(integrationId);
    if (opts?.clearKeys) await clearLogin(integrationId);
};

export const stopAllSessions = async () => {
    for (const id of [...live.keys()]) await stopSession(id);
};
