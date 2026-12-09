import os from "os";
import { Op } from "sequelize";
import sequelize from "../../config/dbconfig";
import LeadIntegration from "../../model/LeadIntegration";
import WhatsappQrSession from "../../model/WhatsappQrSession";
import WorkerLease from "../../model/WorkerLease";
import { canRetryNow, isSessionLive, liveSessionIds, startSession, stopAllSessions, stopSession } from "./session";

/**
 * WhatsApp allows one connection per linked device, but the API runs several workers (and a deploy
 * briefly runs two processes). Every worker calls startWhatsappQrRunner(); a database lease picks the
 * one that keeps all QR-linked numbers connected. API requests from any worker only change
 * whatsapp_qr_sessions.desired (on / off / logout); this loop applies it within a few seconds.
 * When the holder dies, its lease runs out and another worker reconnects with the saved login.
 */

const LEASE = "whatsapp_qr_runner";
const LEASE_MS = 30_000;
const TICK_MS = 3_000;
const HEARTBEAT_MS = 60_000;

const holder = `${os.hostname()}:${process.pid}`;
let timer: NodeJS.Timeout | null = null;
let leader = false;
let ticking = false;

/** Atomic take-or-renew: one UPDATE decides, so two workers can never both win. */
const acquireLease = async (): Promise<boolean> => {
    const now = new Date();
    await sequelize.query(
        "INSERT IGNORE INTO worker_leases (name, holder, expires_at, createdAt, updatedAt) VALUES (?, NULL, NULL, ?, ?)",
        { replacements: [LEASE, now, now], logging: false },
    );
    const [, meta]: any = await sequelize.query(
        "UPDATE worker_leases SET holder = ?, expires_at = ?, updatedAt = ? WHERE name = ? AND (holder = ? OR holder IS NULL OR expires_at IS NULL OR expires_at < ?)",
        { replacements: [holder, new Date(now.getTime() + LEASE_MS), now, LEASE, holder, now], logging: false },
    );
    const affected = typeof meta === "number" ? meta : meta?.affectedRows ?? 0;
    return affected > 0;
};

const releaseLease = async () => {
    await WorkerLease.update({ holder: null, expires_at: null }, { where: { name: LEASE, holder } }).catch(() => undefined);
};

const syncSessions = async () => {
    // runs every few seconds: keep these out of the SQL log
    const sessions: any[] = await WhatsappQrSession.findAll({ where: { desired: { [Op.in]: ["on", "logout"] } }, logging: false });
    const integrations: any[] = sessions.length
        ? await LeadIntegration.findAll({ where: { id: sessions.map((s) => s.dataValues.integration_id), type: "whatsapp_qr" }, attributes: ["id", "status"], logging: false })
        : [];
    const active = new Set(integrations.filter((i) => i.dataValues.status === "active").map((i) => i.dataValues.id));
    const wanted = new Set<number>();

    for (const s of sessions) {
        const id = s.dataValues.integration_id;
        if (s.dataValues.desired === "logout") {
            // unlink from the phone's Linked devices and forget the login
            await stopSession(id, { logout: true, clearKeys: true });
            await WhatsappQrSession.update(
                // a QR that was cancelled before scanning is just "off", not "logged out"
                { desired: "off", status: ["pairing", "idle"].includes(s.dataValues.status) ? "idle" : "logged_out", qr: null, phone: null, profile_name: null, connected_at: null, pairing_started_at: null, last_error: null },
                { where: { integration_id: id } },
            );
            continue;
        }
        if (!active.has(id)) continue;
        wanted.add(id);
        if (!isSessionLive(id)) {
            if (canRetryNow(id)) await startSession(id);
        } else if (s.dataValues.status === "connected") {
            // "still connected" mark for the status page
            const seen = s.dataValues.last_seen_at ? new Date(s.dataValues.last_seen_at).getTime() : 0;
            if (Date.now() - seen > HEARTBEAT_MS) await WhatsappQrSession.update({ last_seen_at: new Date() }, { where: { integration_id: id } });
        }
    }
    // paused, removed, or the lead source switched off
    for (const id of liveSessionIds()) {
        if (!wanted.has(id)) {
            await stopSession(id);
            await WhatsappQrSession.update({ status: "idle", qr: null }, { where: { integration_id: id, status: { [Op.ne]: "logged_out" } } });
        }
    }
};

const tick = async () => {
    if (ticking) return;
    ticking = true;
    try {
        const isLeader = await acquireLease();
        if (!isLeader) {
            if (leader) {
                console.warn("📱 WhatsApp QR: another process took over the connections");
                leader = false;
                await stopAllSessions();
            }
            return;
        }
        if (!leader) console.log(`📱 WhatsApp QR connections run in ${holder}`);
        leader = true;
        await syncSessions();
    } catch (error) {
        console.error("WhatsApp QR runner tick failed", error);
    } finally {
        ticking = false;
    }
};

export const startWhatsappQrRunner = () => {
    if (timer || process.env.DISABLE_WHATSAPP_QR === "true") return;
    // small random delay so workers starting together do not all race for the lease
    setTimeout(() => { void tick(); }, 3000 + Math.floor(Math.random() * 3000));
    timer = setInterval(() => { void tick(); }, TICK_MS);
    // no SIGTERM handler on purpose: it would keep the process from exiting
};

export const stopWhatsappQrRunner = async () => {
    if (timer) clearInterval(timer);
    timer = null;
    leader = false;
    await stopAllSessions();
    await releaseLease();
};
