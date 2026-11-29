// ===============================================
// ClubForge - Club web address ("slug") rules
//
// Pure: no imports, shared by the signup form, /api/check-slug and
// /api/onboard so all three agree. Tested by scripts/test-club-slug.mjs.
//
// A club owner types a club NAME. They should never have to understand what a
// slug is, so the address is worked out for them and must always be valid:
// "Sam's Karate & Fitness " -> "sams-karate-fitness" (no trailing hyphen, which
// used to fail validation with a message about a field they never touched).
// ===============================================

export const SLUG_MIN = 3;
export const SLUG_MAX = 50;

/** Addresses the platform itself uses, or that would mislead. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
    'www', 'app', 'api', 'admin', 'help', 'support', 'docs',
    'blog', 'status', 'mail', 'demo', 'test', 'staging',
    'platform', 'dashboard', 'billing', 'pricing', 'login',
    'register', 'get-started', 'onboard', 'clubforge',
]);

/** Turn any text (a club name, or what someone typed into the address box) into a valid address, or '' */
export function slugify(text: string): string {
    return (text || '')
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')   // strip accents: "Dōjō" -> "Dojo"
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/['’`]/g, '')             // "Sam's" -> "sams", not "sam-s"
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, SLUG_MAX)
        .replace(/-+$/g, '');
}

/**
 * Light clean-up while someone is typing in the address box: keeps a trailing
 * hyphen so "sams-" can become "sams-karate". Run slugify() before using it.
 */
export function cleanSlugInput(text: string): string {
    return (text || '').toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/-{2,}/g, '-').replace(/^-+/, '').slice(0, SLUG_MAX);
}

export type SlugProblem = 'too_short' | 'invalid' | 'reserved';

/** Why an address cannot be used, or null when its shape is fine (availability is a separate check). */
export function slugProblem(slug: string): SlugProblem | null {
    if (!slug || slug.length < SLUG_MIN) return 'too_short';
    if (slug.length > SLUG_MAX || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return 'invalid';
    if (RESERVED_SLUGS.has(slug)) return 'reserved';
    return null;
}

/** Plain-English explanation of a problem, written for someone who has never heard the word "slug". */
export function slugProblemMessage(problem: SlugProblem): string {
    switch (problem) {
        case 'too_short': return 'Your web address needs at least 3 letters or numbers.';
        case 'reserved': return 'That web address is reserved. Please choose another.';
        default: return 'Use only letters, numbers and hyphens in your web address.';
    }
}

/**
 * Alternatives to offer when an address is taken, best first. `hint` is
 * something that tells two clubs apart, usually the town.
 */
export function slugAlternatives(base: string, hint?: string): string[] {
    const root = slugify(base);
    if (!root) return [];
    const out: string[] = [];
    const add = (candidate: string) => {
        const s = slugify(candidate);
        if (s && s !== root && !slugProblem(s) && !out.includes(s)) out.push(s);
    };
    const town = slugify(hint || '');
    if (town && !root.includes(town)) add(`${root}-${town}`);
    if (!/(^|-)club$/.test(root)) add(`${root}-club`);
    for (let n = 2; n <= 6; n++) add(`${root.slice(0, SLUG_MAX - 2)}-${n}`);
    return out;
}

/** The address someone will see, e.g. "sams-karate.clubforgehq.com" */
export const PLATFORM_DOMAIN = 'clubforgehq.com';
export const clubHost = (slug: string) => `${slug}.${PLATFORM_DOMAIN}`;
