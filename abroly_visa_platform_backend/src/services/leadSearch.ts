import { Op, Sequelize } from "sequelize";

/**
 * One search rule for CRM leads, used by the Lead Inbox search box and the global search (/crm/search):
 * every text field a lead has, including extra (imported / Facebook form answers) and tags.
 * Call with the query alias of CrmLead ("CrmLead" for a plain findAll / findAndCountAll).
 */
export const leadSearchOr = (raw: string, alias = "CrmLead"): any[] => {
    const q = String(raw || "").trim().slice(0, 100);
    if (!q) return [];
    const like = `%${q}%`;
    const digits = q.replace(/\D/g, "");
    // JSON columns compare as case-sensitive text, so lower both sides
    const jsonLike = (col: string) =>
        Sequelize.where(Sequelize.fn("LOWER", Sequelize.cast(Sequelize.col(`${alias}.${col}`), "CHAR")), { [Op.like]: `%${q.toLowerCase()}%` });
    return [
        ...["name", "email", "phone_number", "city", "campaign", "interested_country", "interested_course", "visa_type", "intake", "message", "source_ref", "departure_city"]
            .map((field) => ({ [field]: { [Op.like]: like } })),
        ...(digits.length >= 4 ? [{ phone_normalized: { [Op.like]: `%${digits}%` } }] : []),
        jsonLike("extra"),
        jsonLike("tags"),
        jsonLike("destinations"),
    ];
};
