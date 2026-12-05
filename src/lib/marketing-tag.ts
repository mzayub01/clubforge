/**
 * ClubForge's own advertising tag: Google Tag Manager, added for Google Ads
 * (2026-12-01).
 *
 * Where it runs
 *   ClubForge's own website only (MARKETING_HOSTS), and not on the signed-in
 *   app or the sign-in / password pages (PRIVATE_PATH_PREFIXES). It never runs
 *   on a club's site (slug.clubforgehq.com or a club's own domain): those
 *   visitors are a club's members, many of them children, not ClubForge's
 *   advertising audience. It does not run on localhost or preview deployments
 *   either, so test signups are never counted as advert conversions.
 *
 * How
 *   The root layout serves every host and has to stay static, so the decision
 *   is made in the browser by a small inline script (marketingTagScript) in
 *   <head>, not on the server.
 *
 * Consent
 *   Google consent mode. Everything is "denied" until the visitor presses
 *   "Accept All" on the cookie banner (components/CookieConsent.tsx), so no
 *   advertising or analytics cookie is set before that. Choices made before
 *   advertising was mentioned on the banner (no `v`) do not count as a yes.
 *
 * Pure: no imports, so scripts/test-marketing-tag.mjs can run it in Node.
 */

export const GTM_ID = 'GTM-KDN9QSTC';

/**
 * Google Ads "Sign-up" conversion (added 2026-12-03). Google's event snippet
 * defines `gtag_report_conversion(url)`: it reports the conversion and then
 * goes to `url`. It only counts something when it is called, and it is called
 * in exactly one place: /get-started, once the club has really been created,
 * on the way to the card page (goAfterSignup below).
 */
export const SIGNUP_CONVERSION = 'AW-18563585352/o5AmCNmLzsMdEMiq55NF';

/**
 * The second signal the ad manager asked for at the same moment (2026-12-05):
 * `gtag('event', 'sign_up', { method: 'free_trial', ... })`. It carries no
 * `send_to`, so it goes to whatever the container has set up to receive it.
 * Their snippet redirects in its callback; here both signals share one
 * redirect (`clubforge_report_signup` in the inline script), because two
 * callbacks each changing the page would cut one of the two short.
 */
export const SIGNUP_EVENT = 'sign_up';
export const SIGNUP_METHOD = 'free_trial';

/**
 * Longest a new owner waits for Google before being sent on anyway: the
 * `event_timeout` the ad manager chose. Google's snippets only move on when
 * Google answers; with an ad blocker or a slow network that never happens, and
 * the owner would be stranded before the card page. So the move happens when
 * Google has answered or after this long, once.
 */
export const CONVERSION_WAIT_MS = 1500;

/** localStorage key holding the visitor's cookie choice. */
export const COOKIE_CONSENT_KEY = 'clubforge_cookie_consent';

/** Raised when the banner's wording gains a new purpose, so old answers are asked again. */
export const COOKIE_CONSENT_VERSION = 2;

/** Fired on `window` to bring the cookie banner back (the privacy page's button). */
export const COOKIE_SETTINGS_EVENT = 'clubforge:cookie-settings';

/** The hosts that are ClubForge's own website. `www.` is redirected here by the middleware. */
export const MARKETING_HOSTS = ['clubforgehq.com'];

/**
 * Paths on ClubForge's own host that are not public marketing pages: the
 * signed-in app, and pages whose address can carry an email or a one-time
 * token (sign-in, password reset), which must never be sent to an ad platform.
 */
export const PRIVATE_PATH_PREFIXES = [
    '/admin', '/dashboard', '/instructor', '/professor', '/platform',
    '/login', '/register', '/forgot-password', '/reset-password', '/auth',
    '/checkout', '/waiver', '/waitlist-confirmation', '/tenant-home', '/videos',
    '/docs', '/api',
];

const CONSENT_TYPES = ['ad_storage', 'ad_user_data', 'ad_personalization', 'analytics_storage'] as const;

/** True where the advertising tag is allowed to run. */
export function isMarketingPage(hostname: string, pathname: string): boolean {
    if (!MARKETING_HOSTS.includes(hostname.toLowerCase())) return false;
    return !PRIVATE_PATH_PREFIXES.some(p => pathname === p || pathname.startsWith(`${p}/`));
}

export interface CookieChoice {
    accepted: boolean;
    date: string;
    v?: number;
}

export function readCookieChoice(raw: string | null | undefined): CookieChoice | null {
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed.accepted === 'boolean' ? (parsed as CookieChoice) : null;
    } catch {
        return null;
    }
}

/** A yes that was given to the current wording (the one that mentions adverts). */
export function hasAdConsent(choice: CookieChoice | null): boolean {
    return !!choice && choice.accepted === true && choice.v === COOKIE_CONSENT_VERSION;
}

/**
 * Whether the banner still has to be shown. On marketing pages an old "yes"
 * is asked again, because it was given before adverts were mentioned. A "no"
 * is never asked again, and nothing changes on clubs' sites or in the app.
 */
export function needsCookieChoice(choice: CookieChoice | null, onMarketingPage: boolean): boolean {
    if (!choice) return true;
    return onMarketingPage && choice.accepted && choice.v !== COOKIE_CONSENT_VERSION;
}

/**
 * The inline script for <head>. It is the snippet Google gave us (dataLayer,
 * gtag, `gtag('js')`, then gtm.js loaded async) with two things in front: the
 * host / path check, and the consent default. It also defines Google's
 * `gtag_report_conversion` (see SIGNUP_CONVERSION), with the wait limit added,
 * and `clubforge_report_signup`, which the signup page calls: it sends the
 * conversion and the `sign_up` event, then moves on once, when Google has
 * answered both or the wait runs out. Each signal has its own flag rather than
 * a shared counter, because Google may call one callback more than once.
 */
export function marketingTagScript(): string {
    return `(function(){try{
var h=location.hostname.toLowerCase(),p=location.pathname,H=${JSON.stringify(MARKETING_HOSTS)},P=${JSON.stringify(PRIVATE_PATH_PREFIXES)};
if(H.indexOf(h)<0)return;
for(var i=0;i<P.length;i++){if(p===P[i]||p.indexOf(P[i]+'/')===0)return;}
window.dataLayer=window.dataLayer||[];
function gtag(){window.dataLayer.push(arguments);}
window.gtag=gtag;
window.gtag_report_conversion=function(url){
var done=false;
var callback=function(){if(done)return;done=true;if(typeof(url)!='undefined'){window.location=url;}};
gtag('event','conversion',{'send_to':${JSON.stringify(SIGNUP_CONVERSION)},'event_callback':callback});
setTimeout(callback,${CONVERSION_WAIT_MS});
return false;
};
window.clubforge_report_signup=function(url){
var done=false,ads=false,evt=false;
var go=function(){if(done)return;done=true;if(typeof(url)!='undefined'){window.location=url;}};
var both=function(){if(ads&&evt)go();};
gtag('event','conversion',{'send_to':${JSON.stringify(SIGNUP_CONVERSION)},'event_callback':function(){ads=true;both();}});
gtag('event',${JSON.stringify(SIGNUP_EVENT)},{'method':${JSON.stringify(SIGNUP_METHOD)},'event_callback':function(){evt=true;both();},'event_timeout':${CONVERSION_WAIT_MS}});
setTimeout(go,${CONVERSION_WAIT_MS});
return false;
};
var ok=false;
try{var c=JSON.parse(localStorage.getItem(${JSON.stringify(COOKIE_CONSENT_KEY)})||'null');ok=!!c&&c.accepted===true&&c.v===${COOKIE_CONSENT_VERSION};}catch(e){}
var v=ok?'granted':'denied';
gtag('consent','default',{${CONSENT_TYPES.map(t => `${t}:v`).join(',')}});
gtag('js',new Date());
var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtm.js?id=${GTM_ID}';
document.head.appendChild(s);
}catch(e){}})();`;
}

/**
 * Leave the signup page for `url` (the card page), reporting the sign-up to
 * Google on the way where the tag is running (the Ads conversion and the
 * `sign_up` event). Anywhere else (localhost, a preview, a browser that
 * blocked the script) it simply goes.
 */
export function goAfterSignup(url: string): void {
    const report = (window as unknown as { clubforge_report_signup?: (url: string) => unknown }).clubforge_report_signup;
    if (typeof report === 'function') {
        try {
            report(url);
            return;
        } catch { /* fall through: never keep the owner here */ }
    }
    window.location.assign(url);
}

/**
 * Tell the tag about the visitor's choice (called by the cookie banner). Does
 * nothing on pages where the tag is not running.
 */
export function sendConsentToTag(accepted: boolean): void {
    if (typeof window === 'undefined') return;
    const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
    if (typeof gtag !== 'function') return;
    const value = accepted ? 'granted' : 'denied';
    gtag('consent', 'update', Object.fromEntries(CONSENT_TYPES.map(t => [t, value])));
}
