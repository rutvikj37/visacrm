/**
 * Baileys (the WhatsApp Web library) is an ES module and this backend compiles to CommonJS, where
 * TypeScript would turn `import()` into `require()`. Load it with a real dynamic import instead.
 */
// eslint-disable-next-line @typescript-eslint/no-implied-eval
const dynamicImport = new Function("specifier", "return import(specifier)") as (s: string) => Promise<any>;

let loaded: Promise<any> | null = null;

export const baileys = (): Promise<any> => {
    if (!loaded) loaded = dynamicImport("baileys").catch((error) => { loaded = null; throw error; });
    return loaded;
};
