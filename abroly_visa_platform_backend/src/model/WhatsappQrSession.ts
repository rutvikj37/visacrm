import { DataTypes } from "sequelize";
import sequelize from "../config/dbconfig";

/**
 * A WhatsApp number linked by scanning a QR code (WhatsApp "Linked devices"), one row per
 * `whatsapp_qr` lead integration. Only one API worker runs the WhatsApp connections (see
 * services/whatsappQr/runner.ts); other workers talk to it through this row:
 *   desired = what the agency asked for (on / off / logout), status + qr = what the runner sees.
 */
export const WHATSAPP_QR_STATUSES = ["idle", "pairing", "connecting", "connected", "logged_out", "error"] as const;
export const WHATSAPP_QR_DESIRED = ["on", "off", "logout"] as const;

const WhatsappQrSession = sequelize.define("WhatsappQrSession", {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    integration_id: { type: DataTypes.INTEGER, allowNull: false },
    agency_uuid: { type: DataTypes.STRING, allowNull: false },
    desired: { type: DataTypes.ENUM(...WHATSAPP_QR_DESIRED), defaultValue: "off" },
    status: { type: DataTypes.ENUM(...WHATSAPP_QR_STATUSES), defaultValue: "idle" },
    // current QR code text while pairing (changes every ~20 seconds)
    qr: { type: DataTypes.TEXT, allowNull: true },
    qr_at: { type: DataTypes.DATE, allowNull: true },
    pairing_started_at: { type: DataTypes.DATE, allowNull: true },
    phone: { type: DataTypes.STRING(32), allowNull: true },
    profile_name: { type: DataTypes.STRING, allowNull: true },
    connected_at: { type: DataTypes.DATE, allowNull: true },
    last_message_at: { type: DataTypes.DATE, allowNull: true },
    last_seen_at: { type: DataTypes.DATE, allowNull: true },
    last_error: { type: DataTypes.STRING(1000), allowNull: true },
}, {
    tableName: "whatsapp_qr_sessions",
    timestamps: true,
    indexes: [
        { unique: true, fields: ["integration_id"] },
        { fields: ["agency_uuid"] },
    ],
});

export default WhatsappQrSession;
