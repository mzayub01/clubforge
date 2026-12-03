'use client';

// ===============================================
// ClubForge - Club owner signup
//
// Three short steps, then the card page:
//   1 You  ->  2 Your club  ->  3 Plan  ->  (Stripe) Card details
//
// Written for club owners who do not sign up for software often:
//  - only what is needed to create the club is asked here; the address, logo
//    and so on are collected by the setup guide once they are in
//  - the club's web address is worked out from its name and fixed for them
//    if it is taken; they never have to know what a "slug" is
//  - every step is a real <form> (Enter works, browsers can fill it in) and
//    each problem is shown next to the field it belongs to
//  - nothing typed is lost by going back, and backing out of the card page
//    offers to carry on rather than "this email already exists"
// ===============================================

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { clubHost, cleanSlugInput, slugify, slugProblem, slugProblemMessage } from '@/lib/club-slug';
import { CURRENCIES, PRICING, detectCurrency, type CurrencyCode } from '@/lib/currency-config';
import { goAfterSignup } from '@/lib/marketing-tag';
import s from './get-started.module.css';

// -----------------------------------------------
// Options
// -----------------------------------------------

const CLUB_TYPES = [
    { value: 'bjj', label: 'Brazilian Jiu-Jitsu' },
    { value: 'mma', label: 'MMA / Mixed Martial Arts' },
    { value: 'karate', label: 'Karate' },
    { value: 'taekwondo', label: 'Taekwondo' },
    { value: 'judo', label: 'Judo' },
    { value: 'boxing', label: 'Boxing' },
    { value: 'muay_thai', label: 'Muay Thai / Kickboxing' },
    { value: 'wrestling', label: 'Wrestling' },
    { value: 'crossfit', label: 'CrossFit / Fitness' },
    { value: 'yoga', label: 'Yoga or Pilates' },
    { value: 'dance', label: 'Dance' },
    { value: 'swimming', label: 'Swimming' },
    { value: 'other', label: 'Something else' },
];

type PlanId = 'starter' | 'pro' | 'elite';
type Interval = 'monthly' | 'annual';

// Same wording as the homepage pricing section: only things the product does.
const PLANS: { id: PlanId; name: string; forWho: string; points: string[]; recommended?: boolean }[] = [
    {
        id: 'starter', name: 'Starter', forWho: 'For new and small clubs.',
        points: ['Up to 150 members', '1 location', 'Scheduling, attendance and belts', 'Stripe payments'],
    },
    {
        id: 'pro', name: 'Pro', forWho: 'For established clubs ready to grow.', recommended: true,
        points: ['Up to 750 members', '3 locations', 'Video library and events', 'Advanced reports, priority support'],
    },
    {
        id: 'elite', name: 'Elite', forWho: 'For large academies and franchises.',
        points: ['Unlimited members and locations', 'Unlimited events and videos', 'Your club on its own domain', 'Dedicated support'],
    },
];

const STEPS = ['You', 'Your club', 'Plan', 'Card details'];

// -----------------------------------------------
// Form state
// -----------------------------------------------

interface SignupForm {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    phone: string;
    clubName: string;
    slug: string;
    clubType: string;
    plan: PlanId;
    billingInterval: Interval;
    termsAccepted: boolean;
}

type Field = keyof SignupForm;

const EMPTY: SignupForm = {
    firstName: '', lastName: '', email: '', password: '', phone: '',
    clubName: '', slug: '', clubType: 'bjj',
    plan: 'pro', billingInterval: 'monthly', termsAccepted: false,
};

/** Which step a field lives on, so a problem found later can take the owner back to it. */
const FIELD_STEP: Partial<Record<Field, number>> = {
    firstName: 1, lastName: 1, email: 1, password: 1, phone: 1,
    clubName: 2, slug: 2, clubType: 2,
    plan: 3, billingInterval: 3, termsAccepted: 3,
};

type SlugState =
    | { status: 'idle' | 'checking' | 'available' }
    | { status: 'unavailable'; message: string; suggestion: string | null };

/** A club that was created but whose owner has not been through the card page yet. */
interface PendingClub {
    clubName: string;
    slug: string;
    checkoutUrl: string;
    createdAt: number;
}

const DRAFT_KEY = 'clubforge_signup_draft';
const PENDING_KEY = 'clubforge_signup_pending';
const CHECKOUT_VALID_MS = 23 * 60 * 60 * 1000; // Stripe keeps a card page open for 24 hours

const store = {
    read<T>(key: string): T | null {
        try { const raw = sessionStorage.getItem(key); return raw ? JSON.parse(raw) as T : null; } catch { return null; }
    },
    write(key: string, value: unknown) {
        try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: carry on without it */ }
    },
    clear(key: string) {
        try { sessionStorage.removeItem(key); } catch { /* nothing to clear */ }
    },
};

const money = (currency: CurrencyCode, amount: number) => {
    const info = CURRENCIES[currency];
    return `${info.symbol}${new Intl.NumberFormat(info.locale, { maximumFractionDigits: 0 }).format(amount)}`;
};

// -----------------------------------------------
// Component
// -----------------------------------------------

export default function GetStartedPage() {
    const [step, setStep] = useState(1);
    const [form, setForm] = useState<SignupForm>(EMPTY);
    const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
    const [notice, setNotice] = useState<{ text: string; signIn?: boolean } | null>(null);
    const [showPassword, setShowPassword] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [checkingStep, setCheckingStep] = useState(false);

    const [slugEdited, setSlugEdited] = useState(false);     // owner typed their own address
    const [editingSlug, setEditingSlug] = useState(false);   // the address box is open
    const [slugState, setSlugState] = useState<SlugState>({ status: 'idle' });
    const [slugNote, setSlugNote] = useState('');            // "we picked a different one for you"

    const [currency, setCurrency] = useState<CurrencyCode>('GBP');
    const [pending, setPending] = useState<PendingClub | null>(null);
    const [restored, setRestored] = useState(false);

    const cardRef = useRef<HTMLDivElement>(null);
    const titleRef = useRef<HTMLHeadingElement>(null);

    // ---- Restore: a draft, a club waiting for its card step, a plan chosen on the pricing page
    useEffect(() => {
        setCurrency(detectCurrency());

        const waiting = store.read<PendingClub>(PENDING_KEY);
        if (waiting?.checkoutUrl && Date.now() - waiting.createdAt < CHECKOUT_VALID_MS) setPending(waiting);
        else if (waiting) store.clear(PENDING_KEY);

        const draft = store.read<{ form: Partial<SignupForm>; step: number; slugEdited: boolean }>(DRAFT_KEY);
        const params = new URLSearchParams(window.location.search);
        const plan = params.get('plan');
        const billing = params.get('billing');

        setForm(prev => ({
            ...prev,
            ...(draft?.form || {}),
            password: '',
            termsAccepted: false,
            ...(plan === 'starter' || plan === 'pro' || plan === 'elite' ? { plan } : {}),
            ...(billing === 'annual' || billing === 'monthly' ? { billingInterval: billing } : {}),
        }));
        if (draft?.slugEdited) setSlugEdited(true);
        // The password is never stored, so a restored draft resumes no later than step 1's password
        setRestored(true);
    }, []);

    // ---- Keep a draft (never the password) so a refresh or a wrong tap loses nothing
    useEffect(() => {
        if (!restored) return;
        const { password: _password, termsAccepted: _terms, ...safe } = form;
        store.write(DRAFT_KEY, { form: safe, step, slugEdited });
    }, [form, step, slugEdited, restored]);

    const set = <K extends Field>(field: K, value: SignupForm[K]) => {
        setForm(prev => ({ ...prev, [field]: value }));
        setErrors(prev => (prev[field] ? { ...prev, [field]: undefined } : prev));
        setNotice(null);
    };

    // ---- Club name drives the web address until the owner chooses their own
    const onClubName = (value: string) => {
        setForm(prev => ({ ...prev, clubName: value, slug: slugEdited ? prev.slug : slugify(value) }));
        setErrors(prev => ({ ...prev, clubName: undefined, slug: undefined }));
        setSlugNote('');
        setNotice(null);
    };

    const checkSlug = useCallback(async (slug: string): Promise<SlugState> => {
        const problem = slugProblem(slug);
        if (problem === 'too_short' || problem === 'invalid') {
            return { status: 'unavailable', message: slugProblemMessage(problem), suggestion: null };
        }
        try {
            const res = await fetch(`/api/check-slug?slug=${encodeURIComponent(slug)}`);
            const data = await res.json();
            if (data.available) return { status: 'available' };
            return { status: 'unavailable', message: data.message || 'Another club already uses that web address.', suggestion: data.suggestion || null };
        } catch {
            // Could not check: do not block. The server checks again when the club is created.
            return { status: 'available' };
        }
    }, []);

    // ---- Check the address as it changes. If the one WE generated is taken, quietly pick a free one.
    useEffect(() => {
        const slug = slugify(form.slug);
        if (slug.length < 3) { setSlugState({ status: 'idle' }); return; }
        setSlugState({ status: 'checking' });
        let cancelled = false;
        const timer = setTimeout(async () => {
            const result = await checkSlug(slug);
            if (cancelled) return;
            if (result.status === 'unavailable' && result.suggestion && !slugEdited) {
                setSlugNote(`${clubHost(slug)} is already used by another club, so we picked this one for you.`);
                setForm(prev => ({ ...prev, slug: result.suggestion as string }));
                return; // the new address is checked by the next run of this effect
            }
            setSlugState(result);
        }, 450);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [form.slug, slugEdited, checkSlug]);

    // ---- Moving between steps: top of the card, focus on the heading for screen readers
    const goTo = (next: number) => {
        setStep(next);
        setNotice(null);
        requestAnimationFrame(() => {
            cardRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
            titleRef.current?.focus({ preventScroll: true });
        });
    };

    const showErrors = (found: Partial<Record<Field, string>>) => {
        setErrors(found);
        const first = Object.keys(found)[0] as Field | undefined;
        if (!first) return;
        const target = FIELD_STEP[first];
        if (target && target !== step) setStep(target);
        requestAnimationFrame(() => {
            if (first === 'slug') setEditingSlug(true);
            document.getElementById(`gs-${first}`)?.focus();
        });
    };

    // ---- Step 1
    const submitYou = (e: React.FormEvent) => {
        e.preventDefault();
        const found: Partial<Record<Field, string>> = {};
        if (!form.firstName.trim()) found.firstName = 'Please enter your first name.';
        if (!form.lastName.trim()) found.lastName = 'Please enter your last name.';
        if (!form.email.trim()) found.email = 'Please enter your email address.';
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) found.email = 'That email address does not look right. Please check it.';
        if (!form.password) found.password = 'Please choose a password.';
        else if (form.password.length < 8) found.password = `Your password needs at least 8 characters (it has ${form.password.length}).`;
        if (Object.keys(found).length) return showErrors(found);
        goTo(2);
    };

    // ---- Step 2
    const submitClub = async (e: React.FormEvent) => {
        e.preventDefault();
        if (checkingStep) return;
        const slug = slugify(form.slug || form.clubName);
        const found: Partial<Record<Field, string>> = {};
        if (!form.clubName.trim()) found.clubName = 'Please enter your club\'s name.';
        else {
            const problem = slugProblem(slug);
            if (problem) found.slug = slugProblemMessage(problem);
        }
        if (Object.keys(found).length) return showErrors(found);

        // Make sure the address is free before moving on, so it cannot fail at the very end
        setCheckingStep(true);
        let result = await checkSlug(slug);
        let finalSlug = slug;
        if (result.status === 'unavailable' && result.suggestion && !slugEdited) {
            setSlugNote(`${clubHost(slug)} is already used by another club, so we picked this one for you.`);
            finalSlug = result.suggestion;
            result = { status: 'available' };
        }
        setCheckingStep(false);
        setForm(prev => ({ ...prev, slug: finalSlug }));
        setSlugState(result);
        if (result.status === 'unavailable') return showErrors({ slug: result.message });
        setEditingSlug(false);
        goTo(3);
    };

    // ---- Step 3: create the club, then on to the card page
    const submitPlan = async (e: React.FormEvent) => {
        e.preventDefault();
        if (submitting) return;
        if (!form.termsAccepted) return showErrors({ termsAccepted: 'Please tick the box to agree to the terms.' });
        if (!form.password) {
            // Came back after a refresh: the password is never stored
            return showErrors({ password: 'Please enter your password again. We do not keep it while you are signing up.' });
        }

        setSubmitting(true);
        setNotice(null);
        try {
            const res = await fetch('/api/onboard', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    firstName: form.firstName, lastName: form.lastName, email: form.email, password: form.password, phone: form.phone,
                    clubName: form.clubName, slug: slugify(form.slug || form.clubName), clubType: form.clubType,
                    plan: form.plan, billingInterval: form.billingInterval,
                    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/London',
                }),
            });
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                setSubmitting(false);
                const field = data.field as Field | undefined;
                if (data.code === 'email_exists') {
                    setNotice({ text: 'You already have a ClubForge account with this email address.', signIn: true });
                    return showErrors({ email: 'This email already has an account. Sign in, or use a different email.' });
                }
                if (field && FIELD_STEP[field]) return showErrors({ [field]: data.error || 'Please check this.' });
                setNotice({ text: data.error || 'Something went wrong while creating your club. Nothing has been charged. Please try again.' });
                return;
            }

            const next: string | undefined = data.stripeCheckoutUrl || data.redirectUrl;
            store.clear(DRAFT_KEY);
            if (data.stripeCheckoutUrl) {
                store.write(PENDING_KEY, {
                    clubName: form.clubName.trim(), slug: data.slug, checkoutUrl: data.stripeCheckoutUrl, createdAt: Date.now(),
                } satisfies PendingClub);
            }
            // Stay "busy" until the browser leaves, so a second click cannot create a second club.
            // The club now exists: this is the one place a sign-up is reported to Google Ads.
            goAfterSignup(next || `https://${clubHost(data.slug)}/login?onboarded=true`);
        } catch {
            setSubmitting(false);
            setNotice({ text: 'We could not reach ClubForge. Check your internet connection and try again. Nothing has been charged.' });
        }
    };

    // -----------------------------------------------
    // Pieces
    // -----------------------------------------------

    const errorFor = (field: Field) => errors[field]
        ? <p className={s.fieldError} id={`gs-${field}-error`} role="alert"><AlertCircle size={16} aria-hidden="true" />{errors[field]}</p>
        : null;

    const inputProps = (field: Field) => ({
        id: `gs-${field}`,
        name: field,
        className: `${s.input} ${errors[field] ? s.inputInvalid : ''}`,
        'aria-invalid': errors[field] ? true : undefined,
        'aria-describedby': errors[field] ? `gs-${field}-error` : undefined,
    });

    const slug = slugify(form.slug);
    // Plans are priced and billed in pounds. Stripe converts on the card page for
    // cards in another currency, at its own rate, so a fixed local price here
    // would not match what the owner is then asked to pay.
    const prices = PRICING.GBP;
    const payingFromAbroad = currency !== 'GBP';
    const chosen = PLANS.find(p => p.id === form.plan) || PLANS[0];
    const perMonth = prices[chosen.id][form.billingInterval];
    const yearly = prices[chosen.id].annual * 12;

    const header = (
        <>
            <Link href="/" className={s.logo} aria-label="ClubForge home">
                <Image src="/logo-clubforge-final-dark.svg" alt="ClubForge" width={170} height={44} priority />
            </Link>
        </>
    );

    // ---- Came back from the card page: carry on, do not start again
    if (pending) {
        return (
            <div className={s.page}>
                {header}
                <ol className={s.progress} aria-label="Sign-up progress">
                    {STEPS.map((label, i) => (
                        <li key={label} className={`${s.progressItem} ${i < 3 ? s.progressDone : s.progressCurrent}`} aria-current={i === 3 ? 'step' : undefined}>{label}</li>
                    ))}
                </ol>
                <div className={s.card} ref={cardRef}>
                    <div className={s.step}>
                        <h1 className={s.title}>One step left: add your card</h1>
                        <p className={s.lead}>Your club is created and waiting for you. Add a card to start your 14-day free trial. You will not be charged today.</p>
                        <div className={s.resumeClub}>
                            <p>{pending.clubName}</p>
                            <p>{clubHost(pending.slug)}</p>
                        </div>
                        <div className={s.actions}>
                            <a className={s.primary} href={pending.checkoutUrl}>
                                <Lock size={18} aria-hidden="true" /> Add card details
                            </a>
                        </div>
                        <p className={s.footNote}>
                            <Lock size={16} aria-hidden="true" />
                            <span>The card page is run by Stripe. Want a different plan? You can change it at any time once you are in, under Settings.</span>
                        </p>
                        <p className={s.footNote}>
                            <span>Need a hand? Email <a href="mailto:support@clubforgehq.com">support@clubforgehq.com</a> and we will help you finish.{' '}
                                <button type="button" className={s.textButton} onClick={() => { store.clear(PENDING_KEY); setPending(null); }}>
                                    Sign up a different club
                                </button>
                            </span>
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className={s.page}>
            {header}

            <ol className={s.progress} aria-label="Sign-up progress">
                {STEPS.map((label, i) => {
                    const n = i + 1;
                    const state = n < step ? s.progressDone : n === step ? s.progressCurrent : '';
                    return <li key={label} className={`${s.progressItem} ${state}`} aria-current={n === step ? 'step' : undefined}>{label}</li>;
                })}
            </ol>

            <div className={`${s.card} ${step === 3 ? s.cardWide : ''}`} ref={cardRef}>
                {notice && (
                    <div className={s.notice} role="alert">
                        <AlertCircle size={18} aria-hidden="true" />
                        <span>
                            {notice.text}{' '}
                            {notice.signIn && <><Link href="/login">Sign in to your club</Link> or use a different email address below.</>}
                        </span>
                    </div>
                )}

                {/* ---------------- Step 1: You ---------------- */}
                {step === 1 && (
                    <form className={s.step} onSubmit={submitYou} noValidate>
                        <h1 className={s.title} ref={titleRef} tabIndex={-1}>Set up your club on ClubForge</h1>
                        <p className={s.lead}>Start with your own details. It takes about two minutes, and your first 14 days are free.</p>

                        <div className={s.fields}>
                            <div className={s.pair}>
                                <div>
                                    <label className={s.label} htmlFor="gs-firstName">First name</label>
                                    <input {...inputProps('firstName')} value={form.firstName} onChange={e => set('firstName', e.target.value)} autoComplete="given-name" autoCapitalize="words" autoFocus />
                                    {errorFor('firstName')}
                                </div>
                                <div>
                                    <label className={s.label} htmlFor="gs-lastName">Last name</label>
                                    <input {...inputProps('lastName')} value={form.lastName} onChange={e => set('lastName', e.target.value)} autoComplete="family-name" autoCapitalize="words" />
                                    {errorFor('lastName')}
                                </div>
                            </div>

                            <div>
                                <label className={s.label} htmlFor="gs-email">Email address</label>
                                <input {...inputProps('email')} type="email" inputMode="email" value={form.email} onChange={e => set('email', e.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} />
                                {errorFor('email') || <p className={s.hint}>You will sign in with this, and we will send your club&apos;s details here.</p>}
                            </div>

                            <div>
                                <label className={s.label} htmlFor="gs-password">Choose a password</label>
                                <div className={s.passwordWrap}>
                                    <input {...inputProps('password')} type={showPassword ? 'text' : 'password'} value={form.password} onChange={e => set('password', e.target.value)} autoComplete="new-password" />
                                    <button type="button" className={s.showPassword} onClick={() => setShowPassword(v => !v)} aria-pressed={showPassword} aria-controls="gs-password">
                                        {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                                        {showPassword ? 'Hide' : 'Show'}
                                    </button>
                                </div>
                                {errorFor('password') || <p className={s.hint}>At least 8 characters.</p>}
                            </div>

                            <div>
                                <label className={s.label} htmlFor="gs-phone">Mobile number <span className={s.optional}>(optional)</span></label>
                                <input {...inputProps('phone')} type="tel" inputMode="tel" value={form.phone} onChange={e => set('phone', e.target.value)} autoComplete="tel" />
                                <p className={s.hint}>Only so we can help you get set up. It is not shown to your members.</p>
                            </div>
                        </div>

                        <div className={s.actions}>
                            <button type="submit" className={s.primary}>Continue <ArrowRight size={18} aria-hidden="true" /></button>
                        </div>

                        <ul className={s.reassure}>
                            <li><Check size={16} aria-hidden="true" /> Free for 14 days</li>
                            <li><Check size={16} aria-hidden="true" /> Not charged until your trial ends</li>
                            <li><Check size={16} aria-hidden="true" /> Cancel any time</li>
                        </ul>
                    </form>
                )}

                {/* ---------------- Step 2: Your club ---------------- */}
                {step === 2 && (
                    <form className={s.step} onSubmit={submitClub} noValidate>
                        <h1 className={s.title} ref={titleRef} tabIndex={-1}>Tell us about your club</h1>
                        <p className={s.lead}>Just the name and what you teach. You can add your address, logo and classes once you are in.</p>

                        <div className={s.fields}>
                            <div>
                                <label className={s.label} htmlFor="gs-clubName">Club name</label>
                                <input {...inputProps('clubName')} value={form.clubName} onChange={e => onClubName(e.target.value)} autoComplete="organization" autoCapitalize="words" autoFocus />
                                {errorFor('clubName') || <p className={s.hint}>As your members know it, for example “Ironmonger BJJ”.</p>}
                            </div>

                            <div>
                                <label className={s.label} htmlFor="gs-clubType">What does your club do?</label>
                                <select id="gs-clubType" name="clubType" className={s.select} value={form.clubType} onChange={e => set('clubType', e.target.value)}>
                                    {CLUB_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                                </select>
                                <p className={s.hint}>We use this to set up the right belts or grades for you.</p>
                            </div>

                            {(slug.length >= 3 || editingSlug || errors.slug) && (
                                <div className={s.address}>
                                    <div className={s.addressTop}>
                                        <label className={s.addressLabel} htmlFor={editingSlug ? 'gs-slug' : undefined}>Your club&apos;s web address</label>
                                        {!editingSlug && (
                                            <button type="button" className={s.textButton} onClick={() => { setEditingSlug(true); requestAnimationFrame(() => document.getElementById('gs-slug')?.focus()); }}>
                                                Change
                                            </button>
                                        )}
                                    </div>

                                    {editingSlug ? (
                                        <div className={s.addressEdit}>
                                            <input
                                                {...inputProps('slug')}
                                                value={form.slug}
                                                onChange={e => { setSlugEdited(true); setSlugNote(''); set('slug', cleanSlugInput(e.target.value)); }}
                                                onBlur={() => setForm(prev => ({ ...prev, slug: slugify(prev.slug) }))}
                                                autoComplete="off" autoCapitalize="none" spellCheck={false}
                                            />
                                            <span className={s.addressSuffix}>.clubforgehq.com</span>
                                        </div>
                                    ) : (
                                        <p className={s.addressValue}><strong>{slug}</strong>.clubforgehq.com</p>
                                    )}

                                    <div aria-live="polite">
                                        {errors.slug ? errorFor('slug')
                                            : slugState.status === 'checking' ? <p className={`${s.addressStatus} ${s.statusWait}`}><Loader2 size={16} className={s.spin} aria-hidden="true" /> Checking it is free…</p>
                                                : slugState.status === 'available' ? <p className={`${s.addressStatus} ${s.statusOk}`}><Check size={16} aria-hidden="true" /> This address is free</p>
                                                    : slugState.status === 'unavailable' ? (
                                                        <p className={`${s.addressStatus} ${s.statusBad}`}>
                                                            <AlertCircle size={16} aria-hidden="true" />
                                                            <span>
                                                                {slugState.message}{' '}
                                                                {slugState.suggestion && (
                                                                    <button type="button" className={s.textButton} onClick={() => { setSlugNote(''); set('slug', slugState.suggestion as string); }}>
                                                                        Use {slugState.suggestion} instead
                                                                    </button>
                                                                )}
                                                            </span>
                                                        </p>
                                                    ) : null}
                                    </div>
                                    <p className={s.hint}>{slugNote || 'Your members will join and sign in here. We made it from your club name.'}</p>
                                </div>
                            )}
                        </div>

                        <div className={s.actions}>
                            <button type="button" className={s.secondary} onClick={() => goTo(1)}><ArrowLeft size={18} aria-hidden="true" /> Back</button>
                            <button type="submit" className={s.primary} disabled={checkingStep}>
                                {checkingStep ? <><Loader2 size={18} className={s.spin} aria-hidden="true" /> Checking…</> : <>Continue <ArrowRight size={18} aria-hidden="true" /></>}
                            </button>
                        </div>
                    </form>
                )}

                {/* ---------------- Step 3: Plan ---------------- */}
                {step === 3 && (
                    <form className={s.step} onSubmit={submitPlan} noValidate>
                        <h1 className={s.title} ref={titleRef} tabIndex={-1}>Choose your plan</h1>
                        <p className={s.lead}>Every plan is free for 14 days. You can switch plan or cancel at any time.</p>

                        <fieldset className={s.billing}>
                            <legend className={s.srOnly}>How would you like to pay?</legend>
                            <label className={s.billingOption}>
                                <input type="radio" name="billingInterval" checked={form.billingInterval === 'monthly'} onChange={() => set('billingInterval', 'monthly')} />
                                <span>Pay monthly</span>
                            </label>
                            <label className={s.billingOption}>
                                <input type="radio" name="billingInterval" checked={form.billingInterval === 'annual'} onChange={() => set('billingInterval', 'annual')} />
                                <span>Pay yearly <span className={s.saving}>save 20%</span></span>
                            </label>
                        </fieldset>

                        <fieldset className={s.plans}>
                            <legend className={s.srOnly}>Plan</legend>
                            {PLANS.map(plan => (
                                <label key={plan.id} className={s.plan}>
                                    <input type="radio" name="plan" id={plan.id === form.plan ? 'gs-plan' : undefined} checked={form.plan === plan.id} onChange={() => set('plan', plan.id)} />
                                    <span className={s.planBody}>
                                        <span className={s.planHead}>
                                            <span className={s.radio} aria-hidden="true" />
                                            <span className={s.planName}>{plan.name}</span>
                                            {plan.recommended && <span className={s.recommended}>Recommended</span>}
                                        </span>
                                        <span className={s.planPrice}>
                                            <strong>{money('GBP', prices[plan.id][form.billingInterval])}</strong> a month{form.billingInterval === 'annual' ? ', paid yearly' : ''}
                                        </span>
                                        <span className={s.planFor}>{plan.forWho}</span>
                                        <ul className={s.planPoints}>
                                            {plan.points.map(point => <li key={point}><Check size={16} aria-hidden="true" />{point}</li>)}
                                        </ul>
                                    </span>
                                </label>
                            ))}
                        </fieldset>

                        <p className={s.summary} aria-live="polite">
                            <strong>{chosen.name}: free for 14 days, then{' '}
                                {form.billingInterval === 'annual'
                                    ? `${money('GBP', yearly)} a year`
                                    : `${money('GBP', perMonth)} a month`}.
                            </strong>
                            <span>
                                {form.billingInterval === 'annual' ? `That works out at ${money('GBP', perMonth)} a month. ` : ''}
                                Nothing is taken today.{' '}
                                {payingFromAbroad
                                    ? 'Prices are in pounds sterling. The card page shows the amount in your own currency before you confirm.'
                                    : 'The amount is shown again on the card page before you confirm.'}
                            </span>
                        </p>

                        <label className={s.terms}>
                            <input type="checkbox" id="gs-termsAccepted" checked={form.termsAccepted} onChange={e => set('termsAccepted', e.target.checked)}
                                aria-invalid={errors.termsAccepted ? true : undefined} aria-describedby={errors.termsAccepted ? 'gs-termsAccepted-error' : undefined} />
                            <span>
                                I agree to the <Link href="/terms" target="_blank">Terms of Service</Link> and <Link href="/privacy" target="_blank">Privacy Policy</Link>.
                            </span>
                        </label>
                        {errorFor('termsAccepted')}

                        <div className={s.actions}>
                            <button type="button" className={s.secondary} onClick={() => goTo(2)} disabled={submitting}><ArrowLeft size={18} aria-hidden="true" /> Back</button>
                            <button type="submit" className={s.primary} disabled={submitting}>
                                {submitting
                                    ? <><Loader2 size={18} className={s.spin} aria-hidden="true" /> Creating your club…</>
                                    : <><Lock size={18} aria-hidden="true" /> Continue to card details</>}
                            </button>
                        </div>
                        <p className={s.footNote}>
                            <Lock size={16} aria-hidden="true" />
                            <span>Next you will add a card on a secure page run by Stripe. You will not be charged today.</span>
                        </p>
                    </form>
                )}
            </div>

            <p className={s.below}>Already have a club on ClubForge? <Link href="/login">Sign in</Link></p>
        </div>
    );
}
