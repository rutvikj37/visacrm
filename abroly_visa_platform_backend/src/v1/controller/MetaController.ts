import { Request, Response } from "express";
import { leadScope } from "../../helpers/access";
import { assertSourceAllowed } from "../../services/saas";
import { RequestWithUser } from "../../utils/types";
import { returnHelper } from "../../helpers/returnHelper";
import LeadIntegration from "../../model/LeadIntegration";
import { connectWhatsapp } from "../../services/whatsappConnect";
import CrmLead from "../../model/CrmLead";
import { decryptJson, encryptJson, generatePublicKey } from "../../helpers/crypto";
import { logActivity } from "../../services/leadIngestion";
import {
    MetaError, beginFacebookConnect, buildOAuthUrl, connectFacebookPageToken, connectSelectedFacebookPages, ensureMetaConfig,
    handleLeadgenChange, handleWhatsappChange, listFacebookLeadForms, listPendingFacebookPages, metaConfigured,
    readOAuthState, saveFacebookLeadForms, sendWhatsappText, sendInstagramText, handleInstagramEntry,
    verifyWebhookSignature, verifyWhatsapp, waCredentials, webhookVerifyToken,
} from "../../services/meta";

const ctx = (req: RequestWithUser) => {
    const user: any = req.user?.user || {};
    return { agencyUuid: user.agent_uuid as string, userId: Number(user.id), isOwner: user.role === "agent" };
};

/** Only send the browser back to an http(s) URL; append our result as query params. */
const backTo = (returnUrl: string, params: Record<string, string>) => {
    try {
        const url = new URL(returnUrl);
        if (!["http:", "https:"].includes(url.protocol)) return null;
        for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
        return url.toString();
    } catch {
        return null;
    }
};

const simplePage = (res: Response, title: string, text: string) =>
    res.status(200).type("html").send(
        `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
        `<div style="font-family:sans-serif;max-width:480px;margin:15vh auto;text-align:center;padding:16px"><h2>${title}</h2><p>${text}</p></div>`,
    );

const findWhatsappByKey = (key: string) =>
    /^[a-f0-9]{20,64}$/.test(key) ? LeadIntegration.findOne({ where: { public_key: key, type: "whatsapp" } }) : Promise.resolve(null);

class MetaController {
    // ------------------------------------------------ public

    // GET /public/meta/webhook  - Meta checks the URL when you save it in the app dashboard
    async webhookVerify(req: Request, res: Response) {
        await ensureMetaConfig();
        const mode = req.query["hub.mode"];
        const token = req.query["hub.verify_token"];
        const challenge = req.query["hub.challenge"];
        if (mode === "subscribe" && token && token === webhookVerifyToken()) {
            return res.status(200).send(String(challenge || ""));
        }
        return res.sendStatus(403);
    }

    // POST /public/meta/webhook  - leadgen (Pages) and messages (WhatsApp)
    async webhookReceive(req: Request, res: Response) {
        await ensureMetaConfig();
        if (!verifyWebhookSignature((req as any).rawBody, req.get("x-hub-signature-256"))) {
            return res.sendStatus(401);
        }
        const body = req.body || {};
        try {
            for (const entry of body.entry || []) {
                // Instagram DMs arrive as entry.messaging (not changes)
                if (body.object === "instagram" && Array.isArray(entry.messaging)) {
                    await handleInstagramEntry(entry);
                    continue;
                }
                for (const change of entry.changes || []) {
                    if (body.object === "page" && change.field === "leadgen") {
                        await handleLeadgenChange(change.value);
                    } else if (body.object === "whatsapp_business_account" && change.field === "messages") {
                        await handleWhatsappChange(change.value);
                    }
                }
            }
        } catch (error) {
            console.error("Meta webhook processing failed", error);
        }
        // always 200 once the signature is valid, otherwise Meta keeps retrying and may disable the webhook
        return res.sendStatus(200);
    }

    // GET /public/meta/whatsapp/:key  - verification for an agency's own WhatsApp webhook link
    async whatsappWebhookVerify(req: Request, res: Response) {
        const integration: any = await findWhatsappByKey(String(req.params.key || ""));
        const token = integration ? waCredentials(integration)?.verify_token : null;
        if (integration && token && req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === token) {
            return res.status(200).send(String(req.query["hub.challenge"] || ""));
        }
        return res.sendStatus(403);
    }

    // POST /public/meta/whatsapp/:key  - messages for one agency's number, signed with that agency's app secret
    async whatsappWebhookReceive(req: Request, res: Response) {
        const integration: any = await findWhatsappByKey(String(req.params.key || ""));
        if (!integration) return res.sendStatus(404);
        const appSecret = waCredentials(integration)?.app_secret || null;
        if (!verifyWebhookSignature((req as any).rawBody, req.get("x-hub-signature-256"), appSecret)) return res.sendStatus(401);
        try {
            for (const entry of req.body?.entry || []) {
                for (const change of entry.changes || []) {
                    if (change.field === "messages") await handleWhatsappChange(change.value, integration);
                }
            }
        } catch (error) {
            console.error("WhatsApp webhook processing failed", error);
        }
        return res.sendStatus(200);
    }

    // GET /public/meta/oauth/callback?code&state  - Facebook sends the browser here after "Connect"
    async oauthCallback(req: Request, res: Response) {
        await ensureMetaConfig();
        const state = readOAuthState(String(req.query.state || ""));
        if (!state) return simplePage(res, "Link expired", "Please go back to Lead Sources and click Connect Facebook again.");
        const finish = (params: Record<string, string>) => {
            const url = state.returnUrl ? backTo(state.returnUrl, params) : null;
            return url ? res.redirect(303, url) : simplePage(res, params.meta === "pick_pages" || params.meta === "connected" ? "Connected" : "Not connected", params.meta_message || "You can close this window.");
        };
        if (req.query.error || !req.query.code) {
            return finish({ meta: "cancelled", meta_message: String(req.query.error_description || "Facebook connection was cancelled") });
        }
        try {
            // Do not auto-connect every granted Page — agency picks Pages (and later Lead Forms) in the CRM.
            const started = await beginFacebookConnect(state.agencyUuid, String(req.query.code));
            if (!started.pages.length) {
                return finish({ meta: "failed", meta_message: "No Facebook Pages were available on this login" });
            }
            return finish({
                meta: "pick_pages",
                meta_pending: started.pending,
                meta_message: `Select which Pages to connect (${started.pages.length} available)`,
            });
        } catch (error: any) {
            console.error("Facebook connect failed", error?.message);
            return finish({ meta: "failed", meta_message: String(error?.message || "Facebook connection failed").slice(0, 300) });
        }
    }

    // ------------------------------------------------ agency

    // GET /crm/meta/status
    async status(req: RequestWithUser, res: Response) {
        await ensureMetaConfig();
        return returnHelper(res, 200, true, "Meta status", metaConfigured());
    }

    // POST /crm/meta/facebook/connect_url { return_url }
    async facebookConnectUrl(req: RequestWithUser, res: Response) {
        try {
            await ensureMetaConfig();
            const { agencyUuid, userId, isOwner } = ctx(req);
            if (!isOwner) return returnHelper(res, 200, false, "Only the agency owner can connect Facebook");
            try { await assertSourceAllowed(ctx(req).agencyUuid, "facebook"); } catch (e: any) { return returnHelper(res, 200, false, e.message); }

            const returnUrl = String(req.body?.return_url || req.get("origin") || "");
            if (!backTo(returnUrl, {})) return returnHelper(res, 200, false, "Invalid return address");
            return returnHelper(res, 200, true, "Redirecting to Facebook", { url: buildOAuthUrl(agencyUuid, userId, returnUrl) });
        } catch (error: any) {
            if (error instanceof MetaError) return returnHelper(res, 200, false, error.message);
            console.error("facebook connect url failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }

    // POST /crm/meta/facebook/page { page_id, page_access_token, page_name? }
    async saveFacebookPage(req: RequestWithUser, res: Response) {
        try {
            await ensureMetaConfig();
            const { agencyUuid, isOwner } = ctx(req);
            if (!isOwner) return returnHelper(res, 200, false, "Only the agency owner can connect Facebook");
            try { await assertSourceAllowed(agencyUuid, "facebook"); } catch (e: any) { return returnHelper(res, 200, false, e.message); }

            const result = await connectFacebookPageToken(
                agencyUuid,
                String(req.body?.page_id || ""),
                String(req.body?.page_access_token || ""),
                req.body?.page_name ? String(req.body.page_name) : undefined,
            );
            const msg = result.webhook_subscribed
                ? `Connected ${result.name}${result.instagram?.length ? ` (+ Instagram ${result.instagram.join(", ")})` : ""}`
                : `Connected ${result.name} for sync. Real-time webhooks: ${result.warning || "not subscribed yet"}`;
            return returnHelper(res, 200, true, msg, result);
        } catch (error: any) {
            if (error instanceof MetaError) return returnHelper(res, 200, false, error.message);
            console.error("save facebook page failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }

    // POST /crm/meta/facebook/pending_pages { pending }
    async pendingFacebookPages(req: RequestWithUser, res: Response) {
        try {
            await ensureMetaConfig();
            const { agencyUuid, isOwner } = ctx(req);
            if (!isOwner) return returnHelper(res, 200, false, "Only the agency owner can connect Facebook");
            const pages = await listPendingFacebookPages(agencyUuid, String(req.body?.pending || ""));
            return returnHelper(res, 200, true, "Facebook Pages", { pages });
        } catch (error: any) {
            if (error instanceof MetaError) return returnHelper(res, 200, false, error.message);
            console.error("pending facebook pages failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }

    // POST /crm/meta/facebook/connect_pages { pending, page_ids: string[] }
    async connectFacebookPagesSelected(req: RequestWithUser, res: Response) {
        try {
            await ensureMetaConfig();
            const { agencyUuid, isOwner } = ctx(req);
            if (!isOwner) return returnHelper(res, 200, false, "Only the agency owner can connect Facebook");
            try { await assertSourceAllowed(agencyUuid, "facebook"); } catch (e: any) { return returnHelper(res, 200, false, e.message); }

            const result = await connectSelectedFacebookPages(agencyUuid, String(req.body?.pending || ""), req.body?.page_ids);
            if (!result.connected.length) {
                const why = result.skipped.length ? result.skipped.map((s) => `${s.name}: ${s.reason}`).join("; ") : "No Pages connected";
                return returnHelper(res, 200, false, why.slice(0, 300), result);
            }
            const msg = `Connected: ${result.connected.join(", ")}${result.instagram?.length ? `. Instagram: ${result.instagram.join(", ")}` : ""}${result.skipped.length ? `. Skipped: ${result.skipped.map((s) => s.name).join(", ")}` : ""}`;
            return returnHelper(res, 200, true, msg.slice(0, 300), result);
        } catch (error: any) {
            if (error instanceof MetaError) return returnHelper(res, 200, false, error.message);
            console.error("connect facebook pages failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }

    // GET /crm/meta/facebook/:uuid/forms
    async facebookForms(req: RequestWithUser, res: Response) {
        try {
            await ensureMetaConfig();
            const { agencyUuid, isOwner } = ctx(req);
            if (!isOwner) return returnHelper(res, 200, false, "Only the agency owner can manage Facebook forms");
            const integration: any = await LeadIntegration.findOne({ where: { uuid: req.params.uuid, agency_uuid: agencyUuid, type: "facebook" } });
            if (!integration) return returnHelper(res, 200, false, "Facebook Page not found");
            const data = await listFacebookLeadForms(integration);
            return returnHelper(res, 200, true, "Lead forms", data);
        } catch (error: any) {
            if (error instanceof MetaError) return returnHelper(res, 200, false, error.message);
            console.error("list facebook forms failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }

    // POST /crm/meta/facebook/:uuid/forms { form_ids?: string[]|null, auto_sync?: boolean }
    async saveFacebookForms(req: RequestWithUser, res: Response) {
        try {
            await ensureMetaConfig();
            const { agencyUuid, isOwner } = ctx(req);
            if (!isOwner) return returnHelper(res, 200, false, "Only the agency owner can manage Facebook forms");
            const integration: any = await LeadIntegration.findOne({ where: { uuid: req.params.uuid, agency_uuid: agencyUuid, type: "facebook" } });
            if (!integration) return returnHelper(res, 200, false, "Facebook Page not found");
            const data = await saveFacebookLeadForms(integration, req.body?.form_ids, req.body?.auto_sync);
            return returnHelper(res, 200, true, "Lead form selection saved", data);
        } catch (error: any) {
            if (error instanceof MetaError) return returnHelper(res, 200, false, error.message);
            console.error("save facebook forms failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }

    // POST /crm/meta/whatsapp { access_token, phone_number_id, waba_id }
    async saveWhatsapp(req: RequestWithUser, res: Response) {
        try {
            const { agencyUuid, isOwner } = ctx(req);
            if (!isOwner) return returnHelper(res, 200, false, "Only the agency owner can connect WhatsApp");
            const result = await connectWhatsapp(agencyUuid, req.body);
            return returnHelper(res, 200, result.ok, result.message);
        } catch (error) {
            console.error("save whatsapp failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }

    // POST /crm/meta/whatsapp_qr/start  — show / refresh QR (Linked Devices)
    async startWhatsappQr(req: RequestWithUser, res: Response) {
        try {
            const { agencyUuid, isOwner } = ctx(req);
            if (!isOwner) return returnHelper(res, 200, false, "Only the agency owner can connect WhatsApp");
            const { startWhatsappQr } = await import("../../services/whatsappQr/connect");
            const result = await startWhatsappQr(agencyUuid);
            return returnHelper(res, 200, result.ok, result.message, result.ok ? result : undefined);
        } catch (error) {
            console.error("start whatsapp qr failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }

    // GET /crm/meta/whatsapp_qr/status  — poll while pairing / after connect
    async whatsappQrStatus(req: RequestWithUser, res: Response) {
        try {
            const { agencyUuid } = ctx(req);
            const { whatsappQrStatus } = await import("../../services/whatsappQr/connect");
            const result = await whatsappQrStatus(agencyUuid);
            return returnHelper(res, 200, true, "OK", result);
        } catch (error) {
            console.error("whatsapp qr status failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }

    // POST /crm/meta/whatsapp_qr/disconnect  { wipe?: true }
    async disconnectWhatsappQr(req: RequestWithUser, res: Response) {
        try {
            const { agencyUuid, isOwner } = ctx(req);
            if (!isOwner) return returnHelper(res, 200, false, "Only the agency owner can disconnect WhatsApp");
            const { disconnectWhatsappQr, pauseWhatsappQr } = await import("../../services/whatsappQr/connect");
            const wipe = !(req.body?.wipe === false || req.body?.wipe === "false" || req.body?.wipe === 0);
            const result = wipe ? await disconnectWhatsappQr(agencyUuid) : await pauseWhatsappQr(agencyUuid);
            return returnHelper(res, 200, result.ok, result.message);
        } catch (error) {
            console.error("disconnect whatsapp qr failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }

    // POST /crm/leads/:uuid/whatsapp { message }
    async sendWhatsapp(req: RequestWithUser, res: Response) {
        try {
            const { agencyUuid, userId, isOwner } = ctx(req);
            const message = String(req.body?.message || "").trim();
            if (!message) return returnHelper(res, 200, false, "Please write a message");
            if (message.length > 4000) return returnHelper(res, 200, false, "Message is too long (max 4000 characters)");
            const where: any = { ...leadScope(req), uuid: req.params.uuid };
            const lead: any = await CrmLead.findOne({ where });
            if (!lead) return returnHelper(res, 200, false, "Lead not found");

            const sent = await sendWhatsappText(agencyUuid, lead, message);
            await logActivity(lead.dataValues.id, agencyUuid, "whatsapp", `Sent: ${message}`, userId, { direction: "out", wamid: sent.message_id });
            if (lead.dataValues.status === "new") {
                await CrmLead.update({ status: "contacted" }, { where: { id: lead.dataValues.id } });
                await logActivity(lead.dataValues.id, agencyUuid, "status_change", "Status changed from New to Contacted", userId, { from: "new", to: "contacted" });
            }
            return returnHelper(res, 200, true, "WhatsApp message sent");
        } catch (error: any) {
            if (error instanceof MetaError) return returnHelper(res, 200, false, error.message);
            console.error("send whatsapp failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }

    // POST /crm/leads/:uuid/instagram { message }  - reply to an Instagram DM lead
    async sendInstagram(req: RequestWithUser, res: Response) {
        try {
            const { agencyUuid, userId } = ctx(req);
            const message = String(req.body?.message || "").trim();
            if (!message) return returnHelper(res, 200, false, "Please write a message");
            if (message.length > 1000) return returnHelper(res, 200, false, "Instagram messages can be up to 1000 characters");
            const lead: any = await CrmLead.findOne({ where: { ...leadScope(req), uuid: req.params.uuid } });
            if (!lead) return returnHelper(res, 200, false, "Lead not found");
            const sent = await sendInstagramText(agencyUuid, lead, message);
            await logActivity(lead.dataValues.id, agencyUuid, "instagram", `Sent: ${message}`, userId, { direction: "out", mid: sent.message_id });
            if (lead.dataValues.status === "new") {
                await CrmLead.update({ status: "contacted" }, { where: { id: lead.dataValues.id } });
                await logActivity(lead.dataValues.id, agencyUuid, "status_change", "Status changed from New to Contacted", userId, { from: "new", to: "contacted" });
            }
            return returnHelper(res, 200, true, "Instagram message sent");
        } catch (error: any) {
            if (error instanceof MetaError) return returnHelper(res, 200, false, error.message);
            console.error("send instagram failed", error);
            return returnHelper(res, 500, false, "Something went wrong");
        }
    }
}

export default new MetaController();
