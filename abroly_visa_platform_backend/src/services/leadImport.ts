import ExcelJS from "exceljs";
import { Readable } from "stream";
import sequelize from "../config/dbconfig";
import { ingestLead, LeadInput, LeadValidationError } from "./leadIngestion";

/**
 * CSV / Excel lead import.
 * Column headers are matched loosely (case, spaces and punctuation ignored), so files exported from
 * Facebook, Google Sheets, IndiaMART or other CRMs usually import without any mapping.
 */

export const MAX_IMPORT_ROWS = 5000;

const FIELD_ALIASES: Record<keyof LeadInput | "first_name" | "last_name", string[]> = {
    name: ["name", "fullname", "studentname", "leadname", "customername", "contactname", "sendername", "clientname"],
    first_name: ["firstname", "fname"],
    last_name: ["lastname", "lname", "surname"],
    phone: ["phone", "phonenumber", "mobile", "mobilenumber", "mobileno", "phoneno", "contact", "contactnumber", "whatsapp", "whatsappnumber", "sendermobile"],
    country_code: ["countrycode", "dialcode", "isd", "isdcode"],
    email: ["email", "emailaddress", "emailid", "mail", "senderemail"],
    city: ["city", "location", "town", "sendercity"],
    interested_country: ["country", "interestedcountry", "preferredcountry", "destination", "destinationcountry", "studycountry", "countryofinterest"],
    interested_course: ["course", "interestedcourse", "program", "programme", "fieldofstudy", "service", "product", "queryproductname"],
    visa_type: ["visatype", "visa", "visacategory"],
    intake: ["intake", "intakeyear", "intakemonth", "session"],
    message: ["message", "notes", "note", "remarks", "remark", "comments", "comment", "query", "querymessage", "requirement"],
    campaign: ["campaign", "campaignname", "adname", "adsetname", "formname"],
    // File ID from agency Excel sheets maps to source_ref so the old sheet number is kept
    source_ref: ["id", "leadid", "uniquequeryid", "externalid", "referenceid", "fileid", "fileno", "caseno"],
    tags: ["tags", "tag", "labels"],
    extra: [],
    assigned_to: [],
    status: [],
    next_follow_up_at: ["nextfollowupdate", "followupdate", "nextfollowup"],
    branch_id: [],
    travel: [],
};

const normaliseHeader = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");

const buildHeaderMap = (headers: string[]) => {
    const map: Record<number, string> = {};
    headers.forEach((header, index) => {
        const key = normaliseHeader(header || "");
        if (!key) return;
        for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
            if (aliases.includes(key)) {
                map[index] = field;
                return;
            }
        }
    });
    return map;
};

const cellText = (value: any): string => {
    if (value === null || value === undefined) return "";
    if (typeof value === "object") {
        if ("text" in value) return String(value.text);
        if ("result" in value) return String(value.result);
        if ("richText" in value) return value.richText.map((r: any) => r.text).join("");
        if (value instanceof Date) return value.toISOString();
        if ("hyperlink" in value) return String(value.hyperlink).replace(/^mailto:/, "");
    }
    return String(value);
};

/**
 * CSV bytes as text. Meta's Leads Center "CSV" download is really UTF-16 (with a BOM) and tab-separated;
 * Excel and others write UTF-8, sometimes with a BOM.
 */
const csvText = (buffer: Buffer) => {
    if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.subarray(2).toString("utf16le");
    if (buffer[0] === 0xfe && buffer[1] === 0xff) {
        const swapped = Buffer.from(buffer.subarray(2));
        swapped.swap16();
        return swapped.toString("utf16le");
    }
    return buffer.toString("utf8").replace(/^\ufeff/, "");
};

/** Tab when the header line has tabs and no commas (Meta's export), otherwise comma. */
const csvDelimiter = (text: string) => {
    const header = text.split(/\r?\n/, 1)[0] || "";
    return header.includes("\t") && !header.includes(",") ? "\t" : ",";
};

const readRows = async (buffer: Buffer, fileName: string): Promise<string[][]> => {
    const workbook = new ExcelJS.Workbook();
    const lower = (fileName || "").toLowerCase();
    if (lower.endsWith(".xlsx")) {
        await workbook.xlsx.load(buffer as any);
    } else {
        const text = csvText(buffer);
        await workbook.csv.read(Readable.from([text]), { parserOptions: { delimiter: csvDelimiter(text) } } as any);
    }
    const sheet = workbook.worksheets[0];
    if (!sheet) return [];
    const rows: string[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
        const values = Array.isArray(row.values) ? (row.values as any[]).slice(1) : [];
        rows.push(values.map(cellText));
    });
    return rows;
};


/* ---------- Facebook / Instagram Lead Ads exports (Meta Leads Center / Ads Manager download) ---------- */

// Meta's own columns: kept out of the lead (id, date and campaign are used, the rest is ad plumbing)
const FB_META_COLUMNS = new Set(["id", "createdtime", "adid", "adname", "adsetid", "adsetname", "campaignid", "campaignname", "formid", "formname", "isorganic", "platform"]);
const FB_CONTACT: Record<string, keyof LeadInput> = {
    fullname: "name", name: "name", phonenumber: "phone", phone: "phone", mobilenumber: "phone",
    email: "email", city: "city",
};

/** A Lead Ads export has created_time plus some of Meta's ad columns. */
export const isFacebookExport = (headers: string[]) => {
    const keys = new Set(headers.map(normaliseHeader));
    return keys.has("createdtime") && ["platform", "adid", "formid", "campaignid", "campaignname"].some((k) => keys.has(k));
};

// words Meta lowercases in form keys that read better in capitals
const ACRONYMS = new Set(["usa", "uk", "uae", "nz", "mdrt", "jck", "ielts", "pte", "toefl", "gre", "gmat", "mba", "nri", "gst"]);

/** "what_is_your_mdrt_2027_status_?" -> "What is your MDRT 2027 status?" */
export const prettyQuestion = (header: string) => {
    const text = header.replace(/_/g, " ").replace(/\s+/g, " ").replace(/\s+([?:.])/g, "$1").trim();
    if (!text) return header;
    const words = text.replace(/[A-Za-z]+/g, (w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w));
    return words.charAt(0).toUpperCase() + words.slice(1);
};

/** "lab_grown_diamond_business|diamond_factory" -> "lab grown diamond business, diamond factory" */
export const prettyAnswer = (value: string) =>
    value.split("|").map((part) => part.replace(/_/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean).join(", ");

/**
 * Meta's created_time. From .xlsx it arrives as the sheet's wall-clock time (read as UTC); Meta exports
 * in the ad account's time zone, India here, so it is read as IST. Text with its own offset is kept.
 */
export const parseFacebookTime = (value: string): Date | null => {
    const v = (value || "").trim();
    if (!v) return null;
    const wallClock = v.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?Z?$/);
    const date = wallClock ? new Date(`${wallClock[1]}T${wallClock[2].length === 5 ? `${wallClock[2]}:00` : wallClock[2]}+05:30`) : new Date(v);
    return isNaN(date.getTime()) ? null : date;
};

/** One export row -> lead input. Form questions go to extra (in sheet order, kept in extra._order). */
export const mapFacebookExportRow = (headers: string[], row: string[]) => {
    const input: LeadInput = {};
    const extra: Record<string, any> = {};
    const order: string[] = [];
    let createdAt: Date | null = null;
    headers.forEach((header, index) => {
        const value = (row[index] || "").trim();
        const key = normaliseHeader(header || "");
        if (!key) return;
        if (key === "id") { if (value) input.source_ref = value; return; }
        if (key === "createdtime") { createdAt = parseFacebookTime(value); return; }
        if (key === "campaignname") { if (value) input.campaign = value; return; }
        if (FB_META_COLUMNS.has(key)) return;
        const contact = FB_CONTACT[key];
        if (contact) { if (value) (input as any)[contact] = value; return; }
        const label = key === "leadstatus" ? "Lead status" : prettyQuestion(header);
        order.push(label);
        if (value) extra[label] = prettyAnswer(value);
    });
    if (order.length) extra._order = order;
    input.extra = Object.keys(extra).length ? extra : null;
    return { input, createdAt: createdAt as Date | null };
};

export interface ImportSummary {
    total: number;
    created: number;
    duplicates: number;
    failed: number;
    errors: { row: number; message: string }[];
    unmapped_columns: string[];
}

export const importLeadsFromFile = async (
    buffer: Buffer,
    fileName: string,
    agencyUuid: string,
    createdBy: number | null,
    defaults: { assigned_to?: number | null; tags?: string[] | null } = {},
): Promise<ImportSummary> => {
    const rows = await readRows(buffer, fileName);
    if (rows.length < 2) {
        throw new LeadValidationError("The file is empty or has no data rows");
    }
    const headers = rows[0].map((h) => (h || "").trim());
    if (isFacebookExport(headers)) return importFacebookExport(rows, headers, agencyUuid, createdBy, defaults);
    const headerMap = buildHeaderMap(headers);
    const mappedFields = Object.values(headerMap);
    if (!mappedFields.includes("phone") && !mappedFields.includes("email")) {
        throw new LeadValidationError("Could not find a Phone or Email column. Please use the sample template.");
    }

    const dataRows = rows.slice(1, MAX_IMPORT_ROWS + 1);
    const summary: ImportSummary = {
        total: dataRows.length,
        created: 0,
        duplicates: 0,
        failed: 0,
        errors: [],
        unmapped_columns: headers.filter((h, i) => h && !headerMap[i]),
    };

    for (let r = 0; r < dataRows.length; r++) {
        const row = dataRows[r];
        if (row.every((cell) => !cell || !String(cell).trim())) {
            summary.total--;
            continue;
        }
        const input: any = { extra: {} };
        let firstName = "", lastName = "";
        row.forEach((cell, index) => {
            const value = (cell || "").trim();
            if (!value) return;
            const field = headerMap[index];
            if (!field) {
                if (headers[index]) input.extra[headers[index]] = value;
            } else if (field === "first_name") firstName = value;
            else if (field === "last_name") lastName = value;
            else if (field === "tags") input.tags = value.split(/[,;|]/).map((t) => t.trim()).filter(Boolean);
            else input[field] = value;
        });
        if (!input.name && (firstName || lastName)) input.name = `${firstName} ${lastName}`.trim();
        if (!Object.keys(input.extra).length) input.extra = null;
        if (defaults.tags?.length) input.tags = [...(input.tags || []), ...defaults.tags];
        if (defaults.assigned_to) input.assigned_to = defaults.assigned_to;

        try {
            const result = await ingestLead({ agencyUuid, source: "csv", input, createdBy });
            if (result.created) summary.created++; else summary.duplicates++;
        } catch (error: any) {
            summary.failed++;
            if (summary.errors.length < 50) {
                summary.errors.push({ row: r + 2, message: error instanceof LeadValidationError ? error.message : "Could not import this row" });
            }
            if (!(error instanceof LeadValidationError)) console.error("CSV row import failed", error);
        }
    }

    return summary;
};


/**
 * Lead Ads export: source "facebook" with Meta's lead id as source_ref, so a lead already synced from
 * Facebook or imported before is skipped (re-importing the same file adds nothing). Same phone / email as
 * an open lead = merged as a re-enquiry. The lead keeps Meta's created_time as its date. Quiet: no alerts.
 */
const importFacebookExport = async (
    rows: string[][], headers: string[], agencyUuid: string, createdBy: number | null,
    defaults: { assigned_to?: number | null; tags?: string[] | null },
): Promise<ImportSummary> => {
    const dataRows = rows.slice(1, MAX_IMPORT_ROWS + 1);
    const summary: ImportSummary = { total: 0, created: 0, duplicates: 0, failed: 0, errors: [], unmapped_columns: [] };
    for (let r = 0; r < dataRows.length; r++) {
        const row = dataRows[r];
        if (row.every((cell) => !cell || !String(cell).trim())) continue;
        summary.total++;
        const { input, createdAt } = mapFacebookExportRow(headers, row);
        if (defaults.tags?.length) input.tags = [...(input.tags || []), ...defaults.tags];
        if (defaults.assigned_to) input.assigned_to = defaults.assigned_to;
        try {
            const result = await ingestLead({ agencyUuid, source: "facebook", input, createdBy, quiet: true });
            if (!result.created) { summary.duplicates++; continue; }
            summary.created++;
            const id = result.lead?.dataValues?.id;
            if (id && createdAt) {
                await sequelize.query("UPDATE crm_leads SET createdAt = :when, last_activity_at = :when WHERE id = :id", { replacements: { when: createdAt, id } });
            }
            if (id) {
                await sequelize.query("UPDATE crm_lead_activities SET message = 'Lead received via Facebook (import)' WHERE lead_id = :id AND message = 'Lead received via facebook'", { replacements: { id } });
            }
        } catch (error: any) {
            summary.failed++;
            if (summary.errors.length < 50) {
                summary.errors.push({ row: r + 2, message: error instanceof LeadValidationError ? error.message : "Could not import this row" });
            }
            if (!(error instanceof LeadValidationError)) console.error("Facebook export row import failed", error);
        }
    }
    return summary;
};

export const IMPORT_TEMPLATE_CSV =
    "Name,Phone,Country Code,Email,City,Country,Course,Visa Type,Intake,Message,Campaign,Tags\n" +
    "Rahul Sharma,9876543210,+91,rahul@example.com,Ahmedabad,Canada,MBA,Student Visa,Sep 2026,Wants IELTS help too,Diwali Offer,hot\n";

/**
 * Map a loose key/value record (website form post, webhook body) to lead fields using the same
 * aliases as the CSV import. Unknown keys go to `extra`.
 */
export const mapRecordToLeadInput = (record: Record<string, any>): LeadInput => {
    const keys = Object.keys(record || {});
    const headerMap = buildHeaderMap(keys);
    const input: any = { extra: {} };
    let firstName = "", lastName = "";
    keys.forEach((key, index) => {
        const raw = record[key];
        if (raw === undefined || raw === null || typeof raw === "object") return;
        const value = String(raw).trim();
        if (!value) return;
        const field = headerMap[index];
        if (!field) {
            if (!key.startsWith("_") && Object.keys(input.extra).length < 30) input.extra[key.slice(0, 60)] = value.slice(0, 1000);
        } else if (field === "first_name") firstName = value;
        else if (field === "last_name") lastName = value;
        else if (field === "tags") input.tags = value.split(/[,;|]/).map((t) => t.trim()).filter(Boolean);
        else input[field] = value;
    });
    if (!input.name && (firstName || lastName)) input.name = `${firstName} ${lastName}`.trim();
    if (!Object.keys(input.extra).length) input.extra = null;
    // never let a public form choose the assignee or status
    delete input.assigned_to;
    delete input.status;
    delete input.next_follow_up_at;
    delete input.branch_id;
    return input;
};
