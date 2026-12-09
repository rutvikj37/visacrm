import { Op } from "sequelize";
import WhatsappQrKey from "../../model/WhatsappQrKey";
import { decryptJson, encryptJson } from "../../helpers/crypto";
import { baileys } from "./lib";

/**
 * Baileys auth state kept in MySQL (whatsapp_qr_keys), encrypted, instead of files on disk:
 * survives deploys and server moves, and any worker that takes over the connection can read it.
 */

const CREDS = { type: "creds", id: "creds" };

const encode = async (value: unknown) => {
    const { BufferJSON } = await baileys();
    return encryptJson(JSON.parse(JSON.stringify(value, BufferJSON.replacer)));
};

const decode = async (raw: string) => {
    const { BufferJSON } = await baileys();
    const plain = decryptJson(raw);
    if (plain === null || plain === undefined) return null;
    return JSON.parse(JSON.stringify(plain), BufferJSON.reviver);
};

const upsert = async (integrationId: number, type: string, id: string, value: unknown) => {
    const encrypted = await encode(value);
    const existing: any = await WhatsappQrKey.findOne({ where: { integration_id: integrationId, key_type: type, key_id: id }, attributes: ["id"] });
    if (existing) await WhatsappQrKey.update({ value: encrypted }, { where: { id: existing.dataValues.id } });
    else {
        try {
            await WhatsappQrKey.create({ integration_id: integrationId, key_type: type, key_id: id, value: encrypted });
        } catch {
            // created at the same moment by another write: update it instead
            await WhatsappQrKey.update({ value: encrypted }, { where: { integration_id: integrationId, key_type: type, key_id: id } });
        }
    }
};

export const hasSavedLogin = async (integrationId: number) =>
    Boolean(await WhatsappQrKey.findOne({ where: { integration_id: integrationId, key_type: CREDS.type, key_id: CREDS.id }, attributes: ["id"] }));

export const clearLogin = async (integrationId: number) => {
    await WhatsappQrKey.destroy({ where: { integration_id: integrationId } });
};

export const useDbAuthState = async (integrationId: number) => {
    const { initAuthCreds, proto } = await baileys();
    const row: any = await WhatsappQrKey.findOne({ where: { integration_id: integrationId, key_type: CREDS.type, key_id: CREDS.id } });
    const creds = (row && await decode(row.dataValues.value)) || initAuthCreds();

    const state = {
        creds,
        keys: {
            get: async (type: string, ids: string[]) => {
                const out: Record<string, any> = {};
                if (!ids.length) return out;
                const rows: any[] = await WhatsappQrKey.findAll({
                    where: { integration_id: integrationId, key_type: type, key_id: { [Op.in]: ids } },
                    attributes: ["key_id", "value"],
                });
                for (const r of rows) {
                    let value = await decode(r.dataValues.value);
                    if (value && type === "app-state-sync-key") value = proto.Message.AppStateSyncKeyData.fromObject(value);
                    if (value !== null && value !== undefined) out[r.dataValues.key_id] = value;
                }
                return out;
            },
            set: async (data: Record<string, Record<string, any>>) => {
                for (const type of Object.keys(data)) {
                    const removed: string[] = [];
                    for (const id of Object.keys(data[type] || {})) {
                        const value = data[type][id];
                        if (value) await upsert(integrationId, type, id, value);
                        else removed.push(id);
                    }
                    if (removed.length) {
                        await WhatsappQrKey.destroy({ where: { integration_id: integrationId, key_type: type, key_id: { [Op.in]: removed } } });
                    }
                }
            },
            clear: async () => {
                await WhatsappQrKey.destroy({ where: { integration_id: integrationId, key_type: { [Op.ne]: CREDS.type } } });
            },
        },
    };

    const saveCreds = () => upsert(integrationId, CREDS.type, CREDS.id, state.creds);
    return { state, saveCreds };
};
