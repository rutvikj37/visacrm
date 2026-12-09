import dotenv from "dotenv";
import sequelize from "../config/dbconfig";
import Agent from "../model/Agent";
import AgencyModule from "../model/AgencyModule";
import { clearModuleCache } from "../services/modules";

/**
 * Turn on the WhatsApp QR module for one agency (default: myownholidays).
 * Usage: npx ts-node src/scripts/enableWhatsappQr.ts [subdomain]
 */
dotenv.config();

const run = async () => {
    const subdomain = String(process.argv[2] || "myownholidays").trim().toLowerCase();
    await sequelize.authenticate();
    const agency: any = await Agent.findOne({
        where: { role: "agent", sudomain: subdomain },
        attributes: ["id", "uuid", "company_name", "sudomain"],
    });
    if (!agency) {
        console.error(`No agency with subdomain "${subdomain}"`);
        process.exit(1);
    }
    const existing: any = await AgencyModule.findOne({
        where: { agency_uuid: agency.dataValues.uuid, module_key: "whatsapp_qr" },
    });
    if (existing) {
        await existing.update({ is_enabled: true });
    } else {
        await AgencyModule.create({
            agency_uuid: agency.dataValues.uuid,
            module_key: "whatsapp_qr",
            is_enabled: true,
            updated_by: null,
        });
    }
    clearModuleCache(agency.dataValues.uuid);
    console.log(`✅ whatsapp_qr enabled for ${agency.dataValues.company_name || subdomain} (${agency.dataValues.uuid})`);
    await sequelize.close();
};

run().catch(async (e) => {
    console.error(e);
    await sequelize.close().catch(() => undefined);
    process.exit(1);
});
