/** Baileys is very chatty: stay silent unless WHATSAPP_QR_DEBUG is set. */

const noop = () => undefined;
const debug = () => Boolean(process.env.WHATSAPP_QR_DEBUG);

export const qrLogger: any = {
    level: "silent",
    child() { return qrLogger; },
    trace: noop,
    debug: noop,
    info: noop,
    warn(obj: unknown, msg?: string) { if (debug()) console.warn("[whatsapp-qr]", msg || "", obj); },
    error(obj: unknown, msg?: string) { if (debug()) console.error("[whatsapp-qr]", msg || "", obj); },
};
