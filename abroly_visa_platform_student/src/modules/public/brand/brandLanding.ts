// Agencies with their own designed home page instead of the shared portal landing.
// Only the home page ("/") changes; login, FAQs, contact and the student portal stay the same.
// On localhost, open /?landing=getvisa to preview one.

const BRAND_HOSTS: Record<string, string[]> = {
    getvisa: ['getvisaword.techxsolutions.io', 'getvisa.techxsolutions.io', 'getvisa.world', 'www.getvisa.world'],
};

export const getBrandLanding = (): string | null => {
    const host = window.location.hostname.toLowerCase();
    for (const [brand, hosts] of Object.entries(BRAND_HOSTS)) {
        if (hosts.includes(host)) return brand;
    }
    if (host === 'localhost' || host === '127.0.0.1') {
        const fromUrl = new URLSearchParams(window.location.search).get('landing');
        if (fromUrl !== null) {
            if (fromUrl) sessionStorage.setItem('preview_landing', fromUrl);
            else sessionStorage.removeItem('preview_landing');
        }
        const preview = sessionStorage.getItem('preview_landing');
        if (preview && BRAND_HOSTS[preview]) return preview;
    }
    return null;
};
