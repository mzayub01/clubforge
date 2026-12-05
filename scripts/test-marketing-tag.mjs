// Checks for src/lib/marketing-tag.ts: where ClubForge's advertising tag
// (Google Tag Manager) may run, and what it does about cookie consent.
// The inline <head> script is run for real, in a fake browser.
//   node scripts/test-marketing-tag.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync(path.join(root, 'src/lib/marketing-tag.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tmp = path.join(os.tmpdir(), `marketing-tag-${process.pid}.mjs`);
fs.writeFileSync(tmp, js);
const {
    GTM_ID, COOKIE_CONSENT_KEY, COOKIE_CONSENT_VERSION, SIGNUP_CONVERSION, SIGNUP_EVENT, SIGNUP_METHOD, CONVERSION_WAIT_MS,
    isMarketingPage, marketingTagScript, readCookieChoice, hasAdConsent, needsCookieChoice,
} = await import(pathToFileURL(tmp).href);
fs.unlinkSync(tmp);

let failed = 0;
const eq = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok ? '' : `\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`}`);
};

// Run the inline script the way a browser would on this address.
function load(hostname, pathname, stored) {
    const scripts = [];
    const timers = [];
    const window = {};
    const sandbox = {
        window,
        setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
        location: { hostname, pathname },
        localStorage: {
            getItem: key => (key === COOKIE_CONSENT_KEY && stored !== undefined ? stored : null),
        },
        document: {
            createElement: () => ({}),
            head: { appendChild: el => scripts.push(el) },
        },
    };
    vm.runInNewContext(marketingTagScript(), sandbox);
    const layer = (window.dataLayer || []).map(entry => Array.from(entry));
    return {
        window,
        timers,
        report: typeof window.gtag_report_conversion,
        signup: typeof window.clubforge_report_signup,
        loaded: scripts.length === 1,
        src: scripts[0]?.src,
        async: scripts[0]?.async,
        consent: layer.find(e => e[0] === 'consent'),
        js: layer.find(e => e[0] === 'js'),
        order: layer.map(e => e[0]),
        isArguments: (window.dataLayer || []).every(e => Object.prototype.toString.call(e) === '[object Arguments]'),
        gtag: typeof window.gtag,
    };
}

const yes = JSON.stringify({ accepted: true, date: '2026-12-01T10:00:00.000Z', v: COOKIE_CONSENT_VERSION });
const oldYes = JSON.stringify({ accepted: true, date: '2026-10-01T10:00:00.000Z' });
const no = JSON.stringify({ accepted: false, date: '2026-12-01T10:00:00.000Z', v: COOKIE_CONSENT_VERSION });
const DENIED = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' };
const GRANTED = { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' };

// --- ClubForge's own public pages: the tag loads --------------------------
for (const p of ['/', '/pricing', '/get-started', '/features/belt-tracking', '/for/bjj', '/blog', '/blog/some-post',
    '/faq', '/about', '/demo', '/privacy', '/terms', '/martial-arts-software-london', '/gym-management-birmingham']) {
    eq(`public page gets the tag: ${p}`, [isMarketingPage('clubforgehq.com', p), load('clubforgehq.com', p).loaded], [true, true]);
}
const home = load('clubforgehq.com', '/');
eq('loads the container Google gave us', home.src, `https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`);
eq('container id', GTM_ID, 'GTM-KDN9QSTC');
eq('loaded async', home.async, true);
eq('gtag is defined for the page', home.gtag, 'function');
eq('consent is set before the tag starts', home.order, ['consent', 'js']);
eq('commands are pushed as arguments objects (Google ignores plain arrays)', home.isArguments, true);
eq('gtag("js") carries a date', home.js[1] instanceof Date || typeof home.js[1]?.getTime === 'function', true);
eq('host check ignores capitals', load('ClubForgeHQ.com', '/').loaded, true);

// --- Consent ---------------------------------------------------------------
eq('no choice yet: everything denied', home.consent, ['consent', 'default', DENIED]);
eq('"Essential Only": everything denied', load('clubforgehq.com', '/', no).consent, ['consent', 'default', DENIED]);
eq('"Accept All": granted', load('clubforgehq.com', '/', yes).consent, ['consent', 'default', GRANTED]);
eq('a yes from before adverts were mentioned does not count', load('clubforgehq.com', '/', oldYes).consent, ['consent', 'default', DENIED]);
eq('unreadable stored value: denied, tag still loads', [load('clubforgehq.com', '/', '{oops').consent, load('clubforgehq.com', '/', '{oops').loaded], [['consent', 'default', DENIED], true]);

eq('hasAdConsent: current yes', hasAdConsent(readCookieChoice(yes)), true);
eq('hasAdConsent: old yes', hasAdConsent(readCookieChoice(oldYes)), false);
eq('hasAdConsent: no', hasAdConsent(readCookieChoice(no)), false);
eq('banner: nothing stored, ask', [needsCookieChoice(null, true), needsCookieChoice(null, false)], [true, true]);
eq('banner: old yes is asked again on marketing pages only', [needsCookieChoice(readCookieChoice(oldYes), true), needsCookieChoice(readCookieChoice(oldYes), false)], [true, false]);
eq('banner: a no is never asked again', [needsCookieChoice(readCookieChoice(no), true), needsCookieChoice(readCookieChoice(JSON.stringify({ accepted: false, date: 'x' })), true)], [false, false]);
eq('banner: current yes is not asked again', needsCookieChoice(readCookieChoice(yes), true), false);
eq('readCookieChoice: junk', [readCookieChoice(null), readCookieChoice(''), readCookieChoice('{oops'), readCookieChoice('"yes"')], [null, null, null, null]);

// --- Sign-up conversion (Google's gtag_report_conversion) -------------------
const CARD_PAGE = 'https://checkout.stripe.com/c/pay/example';
eq('conversion id', SIGNUP_CONVERSION, 'AW-18563585352/o5AmCNmLzsMdEMiq55NF');
eq('the function is on every public page', ['/', '/pricing', '/get-started', '/blog'].map(p => load('clubforgehq.com', p).report), ['function', 'function', 'function', 'function']);
eq('loading a page reports nothing by itself', home.order.includes('event'), false);
{
    // Google answers: go as soon as it does.
    const r = load('clubforgehq.com', '/get-started');
    const returned = r.window.gtag_report_conversion(CARD_PAGE);
    const sent = Array.from(r.window.dataLayer.at(-1));
    eq('reports the Sign-up conversion Google gave us', [sent[0], sent[1], sent[2].send_to], ['event', 'conversion', SIGNUP_CONVERSION]);
    eq('pushed as an arguments object', Object.prototype.toString.call(r.window.dataLayer.at(-1)), '[object Arguments]');
    eq('returns false, like Google\'s snippet', returned, false);
    eq('stays put until Google answers or the wait runs out', r.window.location, undefined);
    eq('one wait is started, of the agreed length', r.timers.map(t => t.ms), [CONVERSION_WAIT_MS]);
    sent[2].event_callback();
    eq('Google answered: on to the card page', r.window.location, CARD_PAGE);
    r.window.location = 'already left';
    r.timers[0].fn();
    eq('the wait running out afterwards does not move the page again', r.window.location, 'already left');
}
{
    // Google never answers (ad blocker, no network): the wait runs out and the owner still moves on.
    const r = load('clubforgehq.com', '/get-started');
    r.window.gtag_report_conversion(CARD_PAGE);
    r.timers[0].fn();
    eq('no answer from Google: still on to the card page', r.window.location, CARD_PAGE);
    r.window.location = 'already left';
    Array.from(r.window.dataLayer.at(-1))[2].event_callback();
    eq('a late answer does not move the page again', r.window.location, 'already left');
}
{
    // Called without an address (how Google's snippet may be used from a button): report only.
    const r = load('clubforgehq.com', '/pricing');
    r.window.gtag_report_conversion();
    Array.from(r.window.dataLayer.at(-1))[2].event_callback();
    eq('no address given: reports, and goes nowhere', r.window.location, undefined);
}

// --- What the signup page calls: the conversion and sign_up, one redirect ---
const isArgs = e => Object.prototype.toString.call(e) === '[object Arguments]';
const lastTwo = r => r.window.dataLayer.slice(-2).map(e => Array.from(e));
eq('the wait is the ad manager\'s event_timeout', CONVERSION_WAIT_MS, 1500);
eq('the signup reporter is on every public page', ['/', '/pricing', '/get-started', '/blog'].map(p => load('clubforgehq.com', p).signup), ['function', 'function', 'function', 'function']);
{
    // Google answers both.
    const r = load('clubforgehq.com', '/get-started');
    const returned = r.window.clubforge_report_signup(CARD_PAGE);
    const [ads, evt] = lastTwo(r);
    eq('sends the Ads conversion, then the sign_up event', [[ads[0], ads[1]], [evt[0], evt[1]]], [['event', 'conversion'], ['event', SIGNUP_EVENT]]);
    eq('the conversion is the Sign-up conversion', ads[2].send_to, SIGNUP_CONVERSION);
    eq('sign_up is as the ad manager wrote it', [SIGNUP_EVENT, evt[2].method, evt[2].event_timeout, 'send_to' in evt[2]], ['sign_up', 'free_trial', 1500, false]);
    eq('method constant', SIGNUP_METHOD, 'free_trial');
    eq('both pushed as arguments objects', r.window.dataLayer.slice(-2).every(isArgs), true);
    eq('returns false', returned, false);
    eq('one wait is started', r.timers.map(t => t.ms), [CONVERSION_WAIT_MS]);
    evt[2].event_callback();
    evt[2].event_callback();   // Google can call a callback once per destination
    eq('sign_up answered (twice), conversion not yet: stays', r.window.location, undefined);
    ads[2].event_callback();
    eq('both answered: on to the card page', r.window.location, CARD_PAGE);
    r.window.location = 'already left';
    r.timers[0].fn();
    ads[2].event_callback();
    evt[2].event_callback();
    eq('nothing moves the page a second time', r.window.location, 'already left');
}
{
    // Only one of the two is ever answered: the wait decides.
    const r = load('clubforgehq.com', '/get-started');
    r.window.clubforge_report_signup(CARD_PAGE);
    lastTwo(r)[0][2].event_callback();
    eq('only the conversion answered: stays until the wait ends', r.window.location, undefined);
    r.timers[0].fn();
    eq('…then on to the card page', r.window.location, CARD_PAGE);
}
{
    // Google never answers at all (ad blocker).
    const r = load('clubforgehq.com', '/get-started');
    r.window.clubforge_report_signup(CARD_PAGE);
    r.timers[0].fn();
    eq('no answer at all: still on to the card page', r.window.location, CARD_PAGE);
}

// --- Never on a club's site, the app, sign-in pages, or test hosts ----------
for (const host of ['apex-mma.clubforgehq.com', 'hameem.uk', 'www.hameem.uk', 'localhost', 'apex-mma.localhost',
    'clubforge-git-main-team.vercel.app', 'notclubforgehq.com', 'clubforgehq.com.evil.example']) {
    const r = load(host, '/');
    eq(`no tag on ${host}`, [isMarketingPage(host, '/'), r.loaded, r.gtag, r.report, r.signup], [false, false, 'undefined', 'undefined', 'undefined']);
}
eq('no reporting functions on a test signup (localhost/get-started)', [load('localhost', '/get-started').report, load('localhost', '/get-started').signup], ['undefined', 'undefined']);
for (const p of ['/admin', '/admin/members', '/dashboard', '/dashboard/membership', '/instructor', '/professor/grading',
    '/platform/tenants', '/login', '/register', '/forgot-password', '/reset-password', '/auth/confirm',
    '/checkout/success', '/waiver', '/waitlist-confirmation', '/tenant-home', '/docs/salespack/quickstart', '/api/onboard']) {
    const r = load('clubforgehq.com', p);
    eq(`no tag on clubforgehq.com${p}`, [isMarketingPage('clubforgehq.com', p), r.loaded, r.gtag], [false, false, 'undefined']);
}
// A private prefix must not swallow a public page that merely starts with the same letters.
eq('"/administration-guide" is not "/admin"', isMarketingPage('clubforgehq.com', '/administration-guide'), true);
eq('"/docsearch" is not "/docs"', load('clubforgehq.com', '/docsearch').loaded, true);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
