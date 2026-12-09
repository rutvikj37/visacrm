import { useEffect, useRef, useState } from "react";
import { Button, Card, CardBody, CardHeader, Checkbox, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Switch } from "@heroui/react";
import { Copy, Facebook, MessageCircle, RefreshCw, Trash2 } from "lucide-react";
import useApiCallUtils from "@/hooks/useApiCallUtils";
import { ErrorToast, SuccessToast } from "@/utils/Toaster";
import FormField from "./FormField";
import { formatDateTime, timeAgo } from "./crmShared";

import { appPath } from "@/utils/appBase";
interface CardProps {
    integrations: any[];
    configured: { facebook: boolean; webhook: boolean };
    busy: string | null;
    call: (key: string, url: string, body?: object) => Promise<any>;
    onRemove: (integration: any) => void;
    /** Set after Facebook OAuth returns so the agency can pick Pages. */
    pendingToken?: string | null;
    onPendingHandled?: () => void;
}

const copy = async (text: string) => {
    try {
        await navigator.clipboard.writeText(text);
        SuccessToast("Copied");
    } catch {
        ErrorToast("Could not copy - please select and copy it manually");
    }
};

const Stats = ({ i }: { i: any }) => (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-default-500">
        <span>Leads received: <b className="text-default-700">{i.leads_received || 0}</b></span>
        <span>Last lead: {i.last_lead_at ? timeAgo(i.last_lead_at) : "never"}</span>
        {i.type === "facebook" && <span>Last sync: {i.last_synced_at ? formatDateTime(i.last_synced_at) : "never"}</span>}
    </div>
);

type PendingPage = { id: string; name: string; already_connected: boolean; blocked: boolean; reason: string | null };
type LeadForm = { id: string; name: string; status: string | null; leads_count: number | null; selected: boolean };

const needsFormPick = (page: any) => Array.isArray(page?.settings?.selected_form_ids) && page.settings.selected_form_ids.length === 0;

const PageFormsPanel = ({
    page,
    busy,
    call,
    autoOpen = false,
}: {
    page: any;
    busy: string | null;
    call: (key: string, url: string, body?: object) => Promise<any>;
    autoOpen?: boolean;
}) => {
    const { commonGetAPICalls } = useApiCallUtils();
    const [forms, setForms] = useState<LeadForm[]>([]);
    const [allForms, setAllForms] = useState(false);
    const [autoSync, setAutoSync] = useState(false);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [loadingForms, setLoadingForms] = useState(false);
    const [savingForms, setSavingForms] = useState(false);
    const [open, setOpen] = useState(false);
    const autoOpened = useRef(false);
    const mustPick = needsFormPick(page);

    const loadForms = async () => {
        setLoadingForms(true);
        const { success, data, message } = await commonGetAPICalls(`/crm/meta/facebook/${page.uuid}/forms`);
        setLoadingForms(false);
        if (!success) {
            ErrorToast(message || "Could not load lead forms");
            return;
        }
        const list: LeadForm[] = data?.forms || [];
        setForms(list);
        setAllForms(Boolean(data?.all_forms));
        setAutoSync(data?.auto_sync !== false);
        setSelected(new Set(list.filter((f) => f.selected).map((f) => f.id)));
        setOpen(true);
    };

    useEffect(() => {
        if (autoOpened.current) return;
        if ((autoOpen || mustPick) && page.status === "active") {
            autoOpened.current = true;
            loadForms();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoOpen, page.uuid, mustPick, page.status]);

    const toggleForm = (id: string) => {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
        setAllForms(false);
    };

    const selectAll = () => {
        setSelected(new Set(forms.map((f) => f.id)));
        setAllForms(true);
    };

    const saveFormsAndReload = async () => {
        if (!allForms && selected.size === 0) {
            ErrorToast("Select at least one lead form (or Select all)");
            return;
        }
        setSavingForms(true);
        const body = {
            // null = keep syncing every form on the Page
            form_ids: allForms ? null : Array.from(selected),
            auto_sync: autoSync,
        };
        const result = await call(`forms-${page.uuid}`, `crm/meta/facebook/${page.uuid}/forms`, body);
        setSavingForms(false);
        if (result.success) setOpen(false);
    };

    const formSummary = () => {
        const ids = page.settings?.selected_form_ids;
        if (!Array.isArray(ids)) return "All lead forms";
        if (ids.length === 0) return "No forms selected — leads paused";
        return `${ids.length} form(s) selected`;
    };

    return (
        <div className="flex flex-col gap-2">
            {mustPick && (
                <div className="rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-sm text-warning-800">
                    Choose which Instant Forms to sync. Until you save a selection, new Facebook leads will not import.
                </div>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs text-default-500">
                <span>{formSummary()}</span>
                <span>·</span>
                <span>Auto-refresh: <b className="text-default-700">{page.settings?.auto_sync === false ? "Off" : "On"}</b></span>
            </div>
            <div className="flex flex-wrap gap-2">
                <Button
                    size="sm"
                    color={mustPick ? "primary" : "default"}
                    variant={mustPick ? "solid" : "flat"}
                    isLoading={loadingForms}
                    isDisabled={page.status !== "active"}
                    onPress={loadForms}
                >
                    Choose lead forms
                </Button>
                <Button size="sm" variant="flat" startContent={<RefreshCw size={14} />} isLoading={busy === `s${page.uuid}`}
                    isDisabled={page.status !== "active" || mustPick}
                    onPress={() => call(`s${page.uuid}`, `crm/integrations/${page.uuid}/sync`, { days: 7 })}>
                    Sync leads
                </Button>
            </div>

            <Modal isOpen={open} onOpenChange={setOpen} size="lg" scrollBehavior="inside" isDismissable={!mustPick}>
                <ModalContent>
                    <ModalHeader>Lead forms — {page.name}</ModalHeader>
                    <ModalBody className="gap-3">
                        <p className="text-sm text-default-500">
                            Pick which Instant Forms should send leads into CRM. Webhooks and Sync both respect this list.
                        </p>
                        <div className="flex flex-wrap items-center gap-3">
                            <Button size="sm" variant="flat" onPress={selectAll} isDisabled={!forms.length}>Select all</Button>
                            <div className="flex items-center gap-2 text-sm">
                                <Switch size="sm" isSelected={autoSync} onValueChange={setAutoSync} aria-label="Auto-refresh leads" />
                                <span>Auto-refresh every 15 min</span>
                            </div>
                        </div>
                        {!forms.length && !loadingForms && (
                            <div className="text-sm text-default-500 rounded-lg border border-default-200 p-3">
                                No lead forms found on this Page yet. Create an Instant Form in Meta Ads Manager, then open this again.
                            </div>
                        )}
                        <div className="flex flex-col gap-2">
                            {forms.map((f) => (
                                <label key={f.id} className="flex items-start gap-3 rounded-xl border border-default-200 p-3 cursor-pointer">
                                    <Checkbox isSelected={selected.has(f.id)} onValueChange={() => toggleForm(f.id)} aria-label={f.name} />
                                    <div className="min-w-0 flex-1">
                                        <div className="font-medium truncate">{f.name}</div>
                                        <div className="text-xs text-default-500 flex flex-wrap gap-x-3">
                                            {f.status && <span>Status: {f.status}</span>}
                                            {typeof f.leads_count === "number" && <span>Leads: {f.leads_count}</span>}
                                            <span className="font-mono">ID {f.id}</span>
                                        </div>
                                    </div>
                                </label>
                            ))}
                        </div>
                    </ModalBody>
                    <ModalFooter>
                        {!mustPick && <Button variant="light" onPress={() => setOpen(false)}>Cancel</Button>}
                        <Button color="primary" isLoading={savingForms || busy === `forms-${page.uuid}`} onPress={saveFormsAndReload}
                            isDisabled={forms.length > 0 && !allForms && selected.size === 0}>
                            Save selection
                        </Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>
        </div>
    );
};

export const FacebookSourceCard = ({ integrations, configured, busy, call, onRemove, pendingToken, onPendingHandled }: CardProps) => {
    const { commonPostAPICall } = useApiCallUtils();
    const pages = integrations.filter((i) => i.type === "facebook");
    const [connecting, setConnecting] = useState(false);
    const [showToken, setShowToken] = useState(false);
    const [tokenForm, setTokenForm] = useState({ page_id: "", page_access_token: "", page_name: "" });
    const setTok = (k: keyof typeof tokenForm) => (v: string) => setTokenForm((f) => ({ ...f, [k]: v }));

    const [pickerOpen, setPickerOpen] = useState(false);
    const [pending, setPending] = useState<string | null>(null);
    const [pendingPages, setPendingPages] = useState<PendingPage[]>([]);
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [loadingPending, setLoadingPending] = useState(false);
    const [savingPages, setSavingPages] = useState(false);
    const [openFormsFor, setOpenFormsFor] = useState<string | null>(null);

    const openPicker = async (token: string) => {
        setPending(token);
        setLoadingPending(true);
        setPickerOpen(true);
        const { success, data, message } = await commonPostAPICall({ pending: token }, "crm/meta/facebook/pending_pages", true);
        setLoadingPending(false);
        if (!success) {
            setPickerOpen(false);
            onPendingHandled?.();
            return;
        }
        const list: PendingPage[] = data?.pages || [];
        setPendingPages(list);
        setPicked(new Set(list.filter((p) => !p.blocked).map((p) => p.id)));
    };

    useEffect(() => {
        if (pendingToken) openPicker(pendingToken);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pendingToken]);

    const togglePage = (id: string, blocked: boolean) => {
        if (blocked) return;
        setPicked((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const connectSelected = async () => {
        if (!pending) return;
        setSavingPages(true);
        const result = await call("fb-pages", "crm/meta/facebook/connect_pages", {
            pending,
            page_ids: Array.from(picked),
        });
        setSavingPages(false);
        if (result.success) {
            setPickerOpen(false);
            setPending(null);
            setPendingPages([]);
            // After Pages connect, open form picker on the first selected Page
            const firstId = Array.from(picked)[0] || null;
            setOpenFormsFor(firstId);
            onPendingHandled?.();
        }
    };

    const connect = async () => {
        setConnecting(true);
        const returnUrl = `${window.location.origin}${appPath("/crm/sources")}`;
        const { success, data } = await commonPostAPICall({ return_url: returnUrl }, "crm/meta/facebook/connect_url");
        if (success && data?.url) {
            window.location.href = data.url;
            return;
        }
        setConnecting(false);
    };

    const savePageToken = async () => {
        const r = await call("fb-token", "crm/meta/facebook/page", tokenForm);
        if (r.success) {
            setTokenForm({ page_id: "", page_access_token: "", page_name: "" });
            setShowToken(false);
        }
    };

    return (
        <Card shadow="sm">
            <CardHeader className="flex items-center gap-2 font-semibold">
                <Facebook size={18} /> Facebook & Instagram Lead Ads
                {pages.length > 0 && <Chip size="sm" className="ml-auto" color="success" variant="flat">{pages.length} page(s)</Chip>}
            </CardHeader>
            <CardBody className="gap-3 pt-0">
                <p className="text-sm text-default-500">
                    Connect the Facebook Pages you run lead ads from, then choose which Instant Forms sync into CRM.
                    New form fills arrive in seconds; use <b>Sync leads</b> or keep auto-refresh on for anything missed.
                </p>

                {configured.facebook ? (
                    <Button color="primary" variant={pages.length ? "flat" : "solid"} className="self-start" startContent={<Facebook size={16} />} isLoading={connecting} onPress={connect}>
                        {pages.length ? "Add or refresh Pages" : "Connect Facebook Pages"}
                    </Button>
                ) : (
                    <div className="rounded-xl border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800 space-y-1">
                        <p className="font-medium">One-click Facebook Login is not switched on for this platform yet.</p>
                        <p>Your platform admin must add the Meta App ID and App secret under <b>SaaS → Meta / Facebook</b> (or set <code>META_APP_ID</code> / <code>META_APP_SECRET</code> on the server). You can still connect a Page with an access token below and sync leads.</p>
                    </div>
                )}

                {(showToken || !configured.facebook || pages.length === 0) && (
                    <div className="flex flex-col gap-3 rounded-xl border border-default-200 p-3">
                        <div className="flex items-center gap-2">
                            <span className="text-sm font-medium flex-1">Connect with Page access token</span>
                            {configured.facebook && showToken && (
                                <Button size="sm" variant="light" onPress={() => setShowToken(false)}>Hide</Button>
                            )}
                        </div>
                        <p className="text-xs text-default-500">
                            From Meta Business Suite / Graph API Explorer, copy the <b>Page ID</b> and a <b>Page access token</b> with
                            {" "}<code>leads_retrieval</code>, <code>pages_manage_metadata</code>, and <code>pages_show_list</code>.
                            Then choose lead forms and click <b>Sync leads</b>.
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <FormField label="Page ID"><Input aria-label="Page ID" inputMode="numeric" value={tokenForm.page_id} onValueChange={setTok("page_id")} /></FormField>
                            <FormField label="Page name (optional)"><Input aria-label="Page name" value={tokenForm.page_name} onValueChange={setTok("page_name")} /></FormField>
                            <FormField label="Page access token" className="sm:col-span-2">
                                <Input aria-label="Page access token" type="password" autoComplete="off" value={tokenForm.page_access_token} onValueChange={setTok("page_access_token")} />
                            </FormField>
                        </div>
                        <Button color="primary" variant="flat" className="self-start" isLoading={busy === "fb-token"} onPress={savePageToken}
                            isDisabled={!tokenForm.page_id.trim() || !tokenForm.page_access_token.trim()}>
                            Connect Page
                        </Button>
                    </div>
                )}

                {configured.facebook && !showToken && (
                    <Button size="sm" variant="light" className="self-start" onPress={() => setShowToken(true)}>
                        Or connect with a Page access token
                    </Button>
                )}

                {pages.map((p) => (
                    <div key={p.uuid} className="rounded-xl border border-default-200 p-3 flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium flex-1 min-w-0 truncate">{p.name}</span>
                            <Chip size="sm" color={p.status === "active" ? "success" : "default"} variant="flat">{p.status === "active" ? "Active" : "Off"}</Chip>
                            <Switch size="sm" isSelected={p.status === "active"} isDisabled={busy === p.uuid} onValueChange={() => call(p.uuid, `crm/integrations/${p.uuid}/toggle`)} aria-label="Turn on or off" />
                        </div>
                        <Stats i={p} />
                        {p.last_error && <div className="text-sm bg-danger-50 text-danger rounded-lg p-2 break-words">Last problem: {p.last_error}</div>}
                        <PageFormsPanel
                            page={p}
                            busy={busy}
                            call={call}
                            autoOpen={Boolean(openFormsFor && (p.settings?.page_id === openFormsFor || p.name === openFormsFor))}
                        />
                        <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="flat" color="danger" startContent={<Trash2 size={14} />} onPress={() => onRemove(p)}>Disconnect</Button>
                        </div>
                    </div>
                ))}
            </CardBody>

            <Modal isOpen={pickerOpen} onOpenChange={(open) => {
                setPickerOpen(open);
                if (!open) onPendingHandled?.();
            }} size="lg" scrollBehavior="inside" isDismissable={!savingPages}>
                <ModalContent>
                    <ModalHeader>Select Facebook Pages</ModalHeader>
                    <ModalBody className="gap-3">
                        <p className="text-sm text-default-500">
                            Choose which Pages should send Lead Ads into this CRM. After connecting, open each Page to pick Instant Forms.
                        </p>
                        {loadingPending && <div className="text-sm text-default-500">Loading Pages…</div>}
                        {!loadingPending && !pendingPages.length && (
                            <div className="text-sm text-default-500">No Pages found on this Facebook login.</div>
                        )}
                        <div className="flex flex-col gap-2">
                            {pendingPages.map((p) => (
                                <label key={p.id} className={`flex items-start gap-3 rounded-xl border border-default-200 p-3 ${p.blocked ? "opacity-60" : "cursor-pointer"}`}>
                                    <Checkbox
                                        isSelected={picked.has(p.id)}
                                        isDisabled={p.blocked}
                                        onValueChange={() => togglePage(p.id, p.blocked)}
                                        aria-label={p.name}
                                    />
                                    <div className="min-w-0 flex-1">
                                        <div className="font-medium truncate">{p.name}</div>
                                        <div className="text-xs text-default-500">
                                            {p.blocked ? p.reason
                                                : p.already_connected ? "Already connected — reconnect to refresh token"
                                                    : `Page ID ${p.id}`}
                                        </div>
                                    </div>
                                </label>
                            ))}
                        </div>
                    </ModalBody>
                    <ModalFooter>
                        <Button variant="light" isDisabled={savingPages} onPress={() => { setPickerOpen(false); onPendingHandled?.(); }}>Cancel</Button>
                        <Button color="primary" isLoading={savingPages || busy === "fb-pages"} onPress={connectSelected}
                            isDisabled={loadingPending || picked.size === 0}>
                            Connect selected
                        </Button>
                    </ModalFooter>
                </ModalContent>
            </Modal>
        </Card>
    );
};

const WhatsappQrPanel = ({
    integrations,
    busy,
    call,
    onRemove,
    onReload,
}: {
    integrations: any[];
    busy: string | null;
    call: CardProps["call"];
    onRemove: CardProps["onRemove"];
    onReload: () => void;
}) => {
    const { commonGetAPICalls } = useApiCallUtils();
    const qrRow = integrations.find((i) => i.type === "whatsapp_qr");
    const [session, setSession] = useState<any>(qrRow?.qr_session || null);
    const [qrImage, setQrImage] = useState<string | null>(null);
    const pollRef = useRef<number | null>(null);

    const applyStatus = (data: any) => {
        const s = data?.session || null;
        setSession(s);
        if (s?.qr_image) setQrImage(s.qr_image);
        else if (s?.status !== "pairing") setQrImage(null);
    };

    const refreshStatus = async () => {
        const r = await commonGetAPICalls("/crm/meta/whatsapp_qr/status");
        if (r.success) applyStatus(r.data);
        return r;
    };

    useEffect(() => {
        refreshStatus();
        return () => {
            if (pollRef.current) window.clearInterval(pollRef.current);
        };
    }, []);

    useEffect(() => {
        const pairing = session?.status === "pairing" || session?.status === "connecting";
        if (!pairing) {
            if (pollRef.current) window.clearInterval(pollRef.current);
            pollRef.current = null;
            return;
        }
        if (pollRef.current) return;
        pollRef.current = window.setInterval(async () => {
            const r = await refreshStatus();
            if (r?.data?.session?.status === "connected") {
                SuccessToast("WhatsApp connected by QR");
                onReload();
            }
        }, 2500);
        return () => {
            if (pollRef.current) window.clearInterval(pollRef.current);
            pollRef.current = null;
        };
    }, [session?.status]);

    const start = async () => {
        const r = await call("wa-qr-start", "crm/meta/whatsapp_qr/start", {});
        if (r.success) {
            applyStatus(r.data);
            onReload();
        }
    };

    const disconnect = async () => {
        if (session?.status === "connected" && !window.confirm("Disconnect WhatsApp? The CRM will be removed from Linked devices on your phone. Leads and documents already saved are kept.")) return;
        const r = await call("wa-qr-disc", "crm/meta/whatsapp_qr/disconnect", { wipe: true });
        if (r.success) {
            setQrImage(null);
            setSession((s: any) => ({ ...(s || {}), status: "logged_out", phone: null }));
            window.setTimeout(() => { refreshStatus(); onReload(); }, 4000);
        }
    };

    const status = session?.status || (qrRow ? "idle" : null);
    const connected = status === "connected";
    const raw = qrRow?.settings?.auto_create_leads;
    const autoCreate = !(raw === false || raw === "false" || raw === 0 || raw === "0");

    return (
        <div className="rounded-xl border border-default-200 p-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
                <div className="font-medium flex-1">Scan QR code (no Meta token)</div>
                {status && (
                    <Chip size="sm" color={connected ? "success" : status === "pairing" ? "warning" : "default"} variant="flat">
                        {connected ? "Connected" : status === "pairing" ? "Scan QR" : status === "connecting" ? "Connecting…" : status === "logged_out" ? "Logged out" : "Off"}
                    </Chip>
                )}
            </div>
            <p className="text-xs text-default-500">
                Open WhatsApp on your phone → <b>Linked devices</b> → <b>Link a device</b> and scan this code.
                Client documents and photos are saved on the matching lead automatically (and in their application once converted). <b>Receive only</b> — reply from your phone.
                Open WhatsApp on that phone at least once every 14 days, or WhatsApp unlinks the CRM.
            </p>
            {connected && (
                <div className="text-sm text-default-700">
                    Linked number: <b>{session?.phone || qrRow?.name || "WhatsApp"}</b>
                    {session?.profile_name ? ` (${session.profile_name})` : ""}
                </div>
            )}
            {qrRow && (
                <>
                    <Stats i={qrRow} />
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-default-50 px-2 py-1.5">
                        <div className="min-w-0 flex-1 text-xs text-default-600">
                            <b>Auto-create leads</b>
                            {" — "}
                            {autoCreate ? "ON: every new chat becomes a lead" : "OFF: new chats stay in WhatsApp inbox until you Add as lead"}
                        </div>
                        <Switch
                            size="sm"
                            isSelected={autoCreate}
                            isDisabled={busy === `mode-${qrRow.uuid}`}
                            onValueChange={(on) => call(`mode-${qrRow.uuid}`, `crm/integrations/${qrRow.uuid}/whatsapp_mode`, { auto_create_leads: on })}
                            aria-label="Auto-create leads"
                        />
                    </div>
                </>
            )}
            {(session?.last_error || qrRow?.last_error) && (
                <div className="text-sm bg-danger-50 text-danger rounded-lg p-2 break-words">
                    Last problem: {session?.last_error || qrRow?.last_error}
                </div>
            )}
            {status === "pairing" && qrImage && (
                <div className="flex flex-col sm:flex-row items-center gap-3">
                    <img src={qrImage} alt="WhatsApp QR code" className="w-[180px] h-[180px] rounded-lg border border-default-200 bg-white" />
                    <div className="text-xs text-default-500">QR refreshes automatically. Keep this page open until it says Connected.</div>
                </div>
            )}
            <div className="flex flex-wrap gap-2">
                {!connected && (
                    <Button size="sm" color="primary" variant="flat" isLoading={busy === "wa-qr-start"} onPress={start}>
                        {status === "pairing" ? "Refresh QR" : "Show QR code"}
                    </Button>
                )}
                {qrRow && status && !["idle", "logged_out"].includes(status) && (
                    <Button size="sm" variant="flat" color="danger" startContent={<Trash2 size={14} />} isLoading={busy === "wa-qr-disc"} onPress={disconnect}>
                        {connected ? "Disconnect" : "Cancel"}
                    </Button>
                )}
            </div>
        </div>
    );
};

export const WhatsappSourceCard = ({ integrations, busy, call, onRemove, qrEnabled, onReload }: CardProps & { qrEnabled?: boolean; onReload?: () => void }) => {
    // an agency can connect more than one WhatsApp number (e.g. sales and operations); replies go from the number the client wrote to
    const allNumbers = integrations.filter((i) => i.type === "whatsapp");
    const wa = allNumbers[0];
    const [showForm, setShowForm] = useState(false);
    const [addMode, setAddMode] = useState(false);
    const [tab, setTab] = useState<"qr" | "api">(qrEnabled ? "qr" : "api");
    const [form, setForm] = useState({ phone_number_id: "", waba_id: "", access_token: "", app_secret: "" });
    const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

    const save = async () => {
        const r = await call("wa-save", "crm/meta/whatsapp", { ...form, add_number: addMode });
        if (r.success) {
            setForm({ phone_number_id: "", waba_id: "", access_token: "", app_secret: "" });
            setShowForm(false);
            setAddMode(false);
        }
    };

    const formOpen = !wa || showForm;
    const anyConnected = allNumbers.some((i) => i.status === "active") || integrations.some((i) => i.type === "whatsapp_qr" && i.qr_session?.status === "connected");

    return (
        <Card shadow="sm">
            <CardHeader className="flex items-center gap-2 font-semibold">
                <MessageCircle size={18} /> WhatsApp Business
                {anyConnected && <Chip size="sm" className="ml-auto" color="success" variant="flat">Connected</Chip>}
            </CardHeader>
            <CardBody className="gap-3 pt-0">
                <p className="text-sm text-default-500">
                    WhatsApp chats can become leads automatically, or wait in the WhatsApp inbox until your team taps <b>Add as lead</b> (review first).
                    Messages show on the lead timeline.
                </p>

                {qrEnabled && (
                    <div className="flex gap-2">
                        <Button size="sm" variant={tab === "qr" ? "flat" : "light"} color={tab === "qr" ? "primary" : "default"} onPress={() => setTab("qr")}>Scan QR</Button>
                        <Button size="sm" variant={tab === "api" ? "flat" : "light"} color={tab === "api" ? "primary" : "default"} onPress={() => setTab("api")}>Meta Cloud API</Button>
                    </div>
                )}

                {qrEnabled && tab === "qr" && (
                    <WhatsappQrPanel
                        integrations={integrations}
                        busy={busy}
                        call={call}
                        onRemove={onRemove}
                        onReload={onReload || (() => undefined)}
                    />
                )}

                {(!qrEnabled || tab === "api") && (
                <>
                {allNumbers.map((wa) => {
                    // switch ON = auto-create; OFF = review-first (must match the label or the setting looks disabled when it is not)
                    const raw = wa.settings?.auto_create_leads;
                    const autoCreate = !(raw === false || raw === "false" || raw === 0 || raw === "0");
                    return (
                    <div key={wa.uuid} className="rounded-xl border border-default-200 p-3 flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium flex-1 min-w-0 truncate">{wa.name}</span>
                            <Switch size="sm" isSelected={wa.status === "active"} isDisabled={busy === wa.uuid} onValueChange={() => call(wa.uuid, `crm/integrations/${wa.uuid}/toggle`)} aria-label="Turn on or off" />
                        </div>
                        <Stats i={wa} />
                        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-default-50 px-2 py-1.5">
                            <div className="min-w-0 flex-1 text-xs text-default-600">
                                <b>Auto-create leads</b>
                                {" — "}
                                {autoCreate
                                    ? "ON: every new chat becomes a lead"
                                    : "OFF: new chats stay in WhatsApp inbox until you Add as lead"}
                            </div>
                            <Switch
                                size="sm"
                                isSelected={autoCreate}
                                isDisabled={busy === `mode-${wa.uuid}`}
                                onValueChange={(on) => call(`mode-${wa.uuid}`, `crm/integrations/${wa.uuid}/whatsapp_mode`, { auto_create_leads: on })}
                                aria-label="Auto-create leads"
                            />
                        </div>
                        {wa.last_error && <div className="text-sm bg-danger-50 text-danger rounded-lg p-2 break-words">Last problem: {wa.last_error}</div>}
                        <div className="text-xs text-default-500">
                            In your Meta app go to <b>WhatsApp → Configuration → Webhook</b>, paste this link and verify token, then subscribe to <b>messages</b>.
                            {!wa.app_secret_saved && " Add your App secret below if the token comes from your own Meta app."}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-2">
                            <div className="flex gap-2 items-center min-w-0">
                                <Input size="sm" readOnly value={wa.webhook_url || ""} aria-label="Webhook link" classNames={{ input: "text-xs" }} />
                                <Button size="sm" isIconOnly variant="flat" onPress={() => copy(wa.webhook_url)} aria-label="Copy link"><Copy size={14} /></Button>
                            </div>
                            <div className="flex gap-2 items-center min-w-0">
                                <Input size="sm" readOnly value={wa.verify_token || ""} aria-label="Verify token" classNames={{ input: "text-xs" }} />
                                <Button size="sm" isIconOnly variant="flat" onPress={() => copy(wa.verify_token)} aria-label="Copy token"><Copy size={14} /></Button>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {!showForm && wa === allNumbers[0] && <Button size="sm" variant="flat" onPress={() => { setAddMode(false); setShowForm(true); }}>Update details</Button>}
                            <Button size="sm" variant="flat" color="danger" startContent={<Trash2 size={14} />} className="ml-auto" onPress={() => onRemove(wa)}>Disconnect</Button>
                        </div>
                    </div>
                    );
                })}
                {allNumbers.length > 0 && !showForm && <Button size="sm" variant="light" className="self-start" onPress={() => { setAddMode(true); setShowForm(true); }}>+ Add another WhatsApp number</Button>}

                {formOpen && (
                    <div className="flex flex-col gap-3">
                        <ol className="text-sm text-default-500 list-decimal ml-5 space-y-1">
                            <li>Open <b>business.facebook.com</b> → WhatsApp Manager and add your business number (WhatsApp Cloud API).</li>
                            <li>In your Meta app: <b>WhatsApp → API Setup</b> — copy the <b>Phone number ID</b> and <b>WhatsApp Business Account ID</b> from that screen (do not reuse an old ID).</li>
                            <li>Business Settings → <b>Users → System users</b> → open the system user → <b>Assign assets</b> → add this <b>WhatsApp account</b> with <b>Manage</b> permission, then generate a <b>permanent token</b> with whatsapp_business_messaging and whatsapp_business_management.</li>
                            <li>Your app's <b>App secret</b> is in App settings → Basic. After connect, paste the webhook URL + verify token under WhatsApp → Configuration and subscribe to <b>messages</b>.</li>
                        </ol>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <FormField label="Phone number ID"><Input aria-label="Phone number ID" inputMode="numeric" value={form.phone_number_id} onValueChange={set("phone_number_id")} /></FormField>
                            <FormField label="WhatsApp Business Account ID"><Input aria-label="WhatsApp Business Account ID" inputMode="numeric" value={form.waba_id} onValueChange={set("waba_id")} /></FormField>
                            <FormField label="Permanent access token"><Input aria-label="Access token" type="password" autoComplete="off" value={form.access_token} onValueChange={set("access_token")} /></FormField>
                            <FormField label={wa?.app_secret_saved ? "App secret (saved - leave empty to keep)" : "App secret"}>
                                <Input aria-label="App secret" type="password" autoComplete="off" value={form.app_secret} onValueChange={set("app_secret")} />
                            </FormField>
                        </div>
                        <div className="flex gap-2">
                            <Button color="primary" variant="flat" isLoading={busy === "wa-save"} onPress={save}
                                isDisabled={!form.phone_number_id.trim() || !form.waba_id.trim() || !form.access_token.trim()}>
                                {addMode ? "Add number" : wa ? "Save" : "Connect WhatsApp"}
                            </Button>
                            {wa && <Button variant="light" onPress={() => { setShowForm(false); setAddMode(false); }}>Cancel</Button>}
                        </div>
                    </div>
                )}
                </>
                )}
            </CardBody>
        </Card>
    );
};
