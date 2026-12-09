import { DataTypes } from "sequelize";
import sequelize from "../config/dbconfig";

/**
 * Login keys of a QR-linked WhatsApp number (Baileys auth state: creds + signal keys).
 * `value` is AES-GCM encrypted JSON (helpers/crypto encryptJson). Deleting the rows logs the CRM out.
 */
const WhatsappQrKey = sequelize.define("WhatsappQrKey", {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    integration_id: { type: DataTypes.INTEGER, allowNull: false },
    key_type: { type: DataTypes.STRING(40), allowNull: false },
    key_id: { type: DataTypes.STRING(255), allowNull: false },
    value: { type: DataTypes.TEXT("medium"), allowNull: false },
}, {
    tableName: "whatsapp_qr_keys",
    timestamps: true,
    indexes: [
        { unique: true, fields: ["integration_id", "key_type", "key_id"], name: "whatsapp_qr_keys_unique" },
    ],
});

export default WhatsappQrKey;
