// Shared constants and helpers for the Lead CRM screens
import { useEffect, useState } from "react";

export type LeadStatus =
    | "new" | "contacted" | "follow_up" | "interested" | "counselling" | "converted" | "lost" | "junk";

export type LeadSource =
    | "manual" | "website" | "portal" | "csv" | "indiamart" | "facebook" | "whatsapp" | "google" | "other"
    | "instagram" | "justdial" | "sulekha";

export const LEAD_STATUSES: { key: LeadStatus; label: string; color: "default" | "primary" | "secondary" | "success" | "warning" | "danger" }[] = [
    { key: "new", label: "New", color: "primary" },
    { key: "contacted", label: "Contacted", color: "secondary" },
    { key: "follow_up", label: "Follow-up", color: "warning" },
    { key: "interested", label: "Interested", color: "secondary" },
    { key: "counselling", label: "Counselling", color: "primary" },
    { key: "converted", label: "Converted", color: "success" },
    { key: "lost", label: "Lost", color: "danger" },
    { key: "junk", label: "Junk", color: "default" },
];

/** Statuses set via the status API (Converted uses the convert-to-case modal). */
export const SELECTABLE_STATUSES = LEAD_STATUSES.filter((s) => s.key !== "converted");

/** Status menu items including Converted (opens convert → visa case flow). */
export const STATUS_MENU_STATUSES = [...LEAD_STATUSES];

const DEFAULT_LABELS: Record<string, string> = Object.fromEntries(LEAD_STATUSES.map((s) => [s.key, s.label]));
/**
 * The agency's own stage names and hidden stages (Travel settings → Lead stages; travel agencies default to
 * New, Contacted, Quoted, Negotiation, Confirmed, Lost). Called at login; relabels in place so every screen follows.
 */
export const applyLeadStages = (stages?: { key: string; label: string | null; hidden?: boolean }[] | null) => {
    for (const s of LEAD_STATUSES) {
        const given = (stages || []).find((x) => x.key === s.key);
        s.label = given?.label || DEFAULT_LABELS[s.key];
    }
    const hidden = new Set((stages || []).filter((x) => x.hidden).map((x) => x.key));
    const keep = (list: typeof LEAD_STATUSES, base: typeof LEAD_STATUSES) => { list.splice(0, list.length, ...base.filter((s) => !hidden.has(s.key))); };
    keep(SELECTABLE_STATUSES, LEAD_STATUSES.filter((s) => s.key !== "converted"));
    keep(STATUS_MENU_STATUSES, LEAD_STATUSES);
};

export const LEAD_SOURCES: { key: LeadSource; label: string }[] = [
    { key: "manual", label: "Manual" },
    { key: "website", label: "Website" },
    { key: "portal", label: "Student portal" },
    { key: "csv", label: "CSV / Excel" },
    { key: "indiamart", label: "IndiaMART" },
    { key: "facebook", label: "Facebook" },
    { key: "whatsapp", label: "WhatsApp" },
    { key: "instagram", label: "Instagram" },
    { key: "google", label: "Google Ads" },
    { key: "justdial", label: "Justdial" },
    { key: "sulekha", label: "Sulekha" },
    { key: "other", label: "Other" },
];

export const statusMeta = (status?: string) =>
    LEAD_STATUSES.find((s) => s.key === status) || { key: status as LeadStatus, label: status || "-", color: "default" as const };

export const sourceLabel = (source?: string) => LEAD_SOURCES.find((s) => s.key === source)?.label || source || "-";

export const ACTIVITY_LABELS: Record<string, string> = {
    created: "Lead created",
    note: "Note",
    call: "Call",
    email: "Email",
    whatsapp: "WhatsApp",
    status_change: "Status",
    assignment: "Assignment",
    follow_up: "Follow-up scheduled",
    follow_up_done: "Follow-up done",
    re_enquiry: "Enquired again",
    updated: "Details updated",
    converted: "Converted",
    instagram: "Instagram",
    portal: "Student portal",
};

/** Human label for a timeline row (portal events use meta.kind). */
export const activityLabel = (a: { type?: string; meta?: any }) => {
    const meta = a?.meta && typeof a.meta === "object" ? a.meta : null;
    const kind = meta?.kind;
    if (kind === "portal_invite") return "Portal invite emailed";
    if (kind === "portal_login") return "Student logged in";
    if (kind === "portal_doc_upload") return "Document uploaded";
    const step = Number(meta?.step);
    if (a?.type === "follow_up" && step > 0) return `Follow-up ${step} scheduled`;
    if (a?.type === "follow_up_done" && step > 0) return `Follow-up ${step} done`;
    return ACTIVITY_LABELS[a?.type || ""] || a?.type || "Activity";
};

/** JSON columns can arrive as a string (MariaDB) or an array (MySQL). */
export const asArray = (value: any): string[] => {
    if (Array.isArray(value)) return value;
    if (typeof value === "string") {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
};

export const asObject = (value: any): Record<string, any> | null => {
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
    if (typeof value === "string") {
        try {
            const parsed = JSON.parse(value);
            return parsed && typeof parsed === "object" ? parsed : null;
        } catch {
            return null;
        }
    }
    return null;
};

export type FollowUpStep = {
    n: number;
    status: "done" | "active";
    at?: string | null;
    note?: string | null;
    doneAt?: string | null;
};

/**
 * Build Follow-up 1, 2, 3… from timeline activities.
 * Consecutive schedules without a "done" in between count as one step (reschedule).
 * lead.next_follow_up_at is the source of truth for the current open step.
 */
export const buildFollowUpSteps = (
    activities: any[],
    lead: { next_follow_up_at?: string | null; follow_up_note?: string | null },
): FollowUpStep[] => {
    const relevant = (activities || [])
        .filter((a) => a?.type === "follow_up" || a?.type === "follow_up_done")
        .slice()
        .sort((a, b) => {
            const t = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
            return t !== 0 ? t : Number(a.id || 0) - Number(b.id || 0);
        });

    const steps: FollowUpStep[] = [];
    let open: FollowUpStep | null = null;

    for (const a of relevant) {
        const meta = asObject(a.meta);
        if (a.type === "follow_up") {
            if (open) {
                open.at = meta?.at || open.at;
                open.note = a.message || open.note;
            } else {
                open = {
                    n: Number(meta?.step) > 0 ? Number(meta.step) : steps.length + 1,
                    status: "active",
                    at: meta?.at || null,
                    note: a.message || null,
                };
                steps.push(open);
            }
        } else if (a.type === "follow_up_done") {
            if (open) {
                open.status = "done";
                open.doneAt = a.createdAt;
                if (typeof a.message === "string" && a.message.startsWith("Follow-up done:")) {
                    open.note = a.message.slice("Follow-up done:".length).trim() || open.note;
                }
                open = null;
            } else {
                steps.push({
                    n: Number(meta?.step) > 0 ? Number(meta.step) : steps.length + 1,
                    status: "done",
                    at: meta?.at || null,
                    note: typeof a.message === "string" && a.message.startsWith("Follow-up done:")
                        ? a.message.slice("Follow-up done:".length).trim() || null
                        : (a.message && a.message !== "Follow-up done" ? a.message : null),
                    doneAt: a.createdAt,
                });
            }
        }
    }

    if (lead?.next_follow_up_at) {
        if (open) {
            open.at = lead.next_follow_up_at;
            open.note = lead.follow_up_note ?? open.note;
            open.status = "active";
        } else {
            steps.push({
                n: steps.length + 1,
                status: "active",
                at: lead.next_follow_up_at,
                note: lead.follow_up_note || null,
            });
        }
    } else if (open) {
        // Lead cleared the date but activity still looks open — treat as completed.
        open.status = "done";
    }

    return steps.map((s, i) => ({ ...s, n: i + 1 }));
};

export const formatPhone = (lead: any) =>
    lead?.phone_number ? `${lead.country_code || ""} ${lead.phone_number}`.trim() : "";

export const formatDateTime = (value?: string | null) => {
    if (!value) return "-";
    const date = new Date(value);
    if (isNaN(date.getTime())) return "-";
    return date.toLocaleString(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export const timeAgo = (value?: string | null) => {
    if (!value) return "";
    const diff = Date.now() - new Date(value).getTime();
    const minutes = Math.round(diff / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.round(hours / 24);
    if (days < 30) return `${days}d ago`;
    return formatDateTime(value);
};

export const followUpState = (value?: string | null): "overdue" | "today" | "upcoming" | null => {
    if (!value) return null;
    const date = new Date(value);
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(); end.setHours(23, 59, 59, 999);
    if (date < start) return "overdue";
    if (date <= end) return "today";
    return "upcoming";
};

/** Value for <input type="datetime-local"> in the browser's time zone. */
export const toLocalInputValue = (date: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export const whatsappLink = (lead: any) => {
    const digits = (lead?.phone_normalized || "").replace(/\D/g, "");
    return digits ? `https://wa.me/${digits}` : null;
};

/** Lead score to hot / warm / cold. */
export const temperatureMeta = (score?: number | null): { key: string; label: string; color: "danger" | "warning" | "default" } => {
    const n = Number(score) || 0;
    if (n >= 70) return { key: "hot", label: "Hot", color: "danger" };
    if (n >= 40) return { key: "warm", label: "Warm", color: "warning" };
    return { key: "cold", label: "Cold", color: "default" };
};

/** Pre-convert document checklist (mirrors backend services/docChecklist.ts). */
export const DOC_CHECKLIST_ITEMS: { key: string; label: string }[] = [
    { key: "passport", label: "Passport (first & last page)" },
    { key: "photo", label: "Passport-size photo" },
    { key: "academic_10_12", label: "10th / 12th marksheets" },
    { key: "graduation", label: "Graduation docs (if any)" },
    { key: "english_test", label: "English test score (IELTS / PTE / etc.)" },
    { key: "resume", label: "Resume / CV" },
    { key: "sop", label: "SOP draft (if needed)" },
];

const normCountry = (v?: string) => (v || "").toLowerCase().replace(/[^a-z]/g, "");

/** Does a visa template's country label match the case / lead country? (for suggestions only — never auto-apply.) */
export const templateCountryMatches = (templateCountry?: string, wanted?: string) => {
    const a = normCountry(templateCountry);
    const b = normCountry(wanted);
    if (!a || !b) return false;
    return a === b || a.includes(b) || b.includes(a) || (a === "unitedkingdom" && b === "uk") || (a === "unitedstates" && ["usa", "us"].includes(b));
};

export const summarizeDocChecklist = (doneKeys?: any) => {
    const done = new Set(asArray(doneKeys));
    const items = DOC_CHECKLIST_ITEMS.map((i) => ({ ...i, done: done.has(i.key) }));
    const missing = items.filter((i) => !i.done);
    return {
        items,
        done_count: items.length - missing.length,
        total: items.length,
        missing: missing.map((i) => ({ key: i.key, label: i.label })),
        complete: missing.length === 0,
    };
};

/* ---- per-agency Lead Inbox columns (agent.ui_prefs.lead_columns) ---- */
export type LeadColumn = { key: string; label: string };
const LEAD_COLUMNS_KEY = "lead_columns";
let leadColumns: LeadColumn[] | null = (() => {
    try { const v = JSON.parse(localStorage.getItem(LEAD_COLUMNS_KEY) || "null"); return Array.isArray(v) && v.length ? v : null; } catch { return null; }
})();

/** Saved from agent/kyc on load. null = standard inbox columns. */
export const applyLeadColumns = (cols?: LeadColumn[] | null) => {
    leadColumns = Array.isArray(cols) && cols.length ? cols : null;
    try { localStorage.setItem(LEAD_COLUMNS_KEY, JSON.stringify(leadColumns)); } catch { /* private mode */ }
    window.dispatchEvent(new Event(LEAD_COLUMNS_KEY));
};
export const getLeadColumns = () => leadColumns;
export const useLeadColumns = () => {
    const [cols, setCols] = useState<LeadColumn[] | null>(leadColumns);
    useEffect(() => {
        const sync = () => setCols(leadColumns);
        window.addEventListener(LEAD_COLUMNS_KEY, sync);
        sync();
        return () => window.removeEventListener(LEAD_COLUMNS_KEY, sync);
    }, []);
    return cols;
};

/** Text for one custom column: a lead field, or "extra.<key>" from lead.extra. */
export const leadColumnValue = (lead: any, key: string): string => {
    if (key.startsWith("extra.")) {
        const v = extraValue(lead, key.slice(6));
        return v === null || v === undefined ? "" : String(v);
    }
    if (key === "createdAt" || key === "updatedAt" || key === "last_activity_at" || key === "next_follow_up_at") {
        return lead?.[key] ? formatDateTime(lead[key]) : "";
    }
    if (key === "phone" || key === "phone_number") return formatPhone(lead);
    if (key === "status") return statusMeta(lead?.status).label;
    if (key === "source") return sourceLabel(lead?.source);
    if (key === "assigned_to" || key === "assignee") return lead?.assignee?.username || "";
    const v = lead?.[key];
    return v === null || v === undefined ? "" : String(v);
};

const fieldKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");

/** lead.extra[name], matching the name loosely (case, spaces and punctuation ignored). */
export const extraValue = (lead: any, name: string) => {
    const extra = asObject(lead?.extra);
    if (!extra) return undefined;
    if (name in extra) return extra[name];
    const want = fieldKey(name);
    const hit = Object.keys(extra).find((k) => fieldKey(k) === want);
    return hit ? extra[hit] : undefined;
};

/** A lead's own form questions (extra), in sheet order when known; "_" keys are internal. */
export const leadQuestions = (lead: any, skip: string[] = []): string[] => {
    const extra = asObject(lead?.extra);
    if (!extra) return [];
    const skipKeys = new Set(skip.map(fieldKey));
    const ordered: string[] = Array.isArray(extra._order) ? extra._order.map(String) : [];
    const keys = [...ordered, ...Object.keys(extra).filter((k) => !ordered.includes(k))];
    return keys.filter((k, i) => !k.startsWith("_") && !skipKeys.has(fieldKey(k)) && keys.indexOf(k) === i);
};

/**
 * Expand "extra.*" (= each lead's form questions) into real columns for a set of leads,
 * in order of first appearance; questions already listed as their own column are left out.
 */
export const expandLeadColumns = (cols: LeadColumn[], leads: any[]): LeadColumn[] => {
    if (!cols.some((c) => c.key === "extra.*")) return cols;
    const explicit = cols.filter((c) => c.key.startsWith("extra.") && c.key !== "extra.*").map((c) => c.key.slice(6));
    const seen = new Map<string, string>();
    for (const lead of leads) {
        for (const q of leadQuestions(lead, explicit)) if (!seen.has(fieldKey(q))) seen.set(fieldKey(q), q);
    }
    return cols.flatMap((c) => c.key === "extra.*" ? [...seen.values()].map((q) => ({ key: `extra.${q}`, label: q })) : [c]);
};
