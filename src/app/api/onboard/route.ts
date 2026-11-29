import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getStripeClient } from '@/lib/stripe';
import { calculateTrialEndDate } from '@/lib/trial';
import { getStripePriceId, TRIAL_DURATION_DAYS } from '@/lib/stripe-plans';
import { rateLimit } from '@/lib/rate-limit';
import { getRankPreset } from '@/lib/rank-presets';
import { defaultWelcomeCopy } from '@/lib/welcome-email-copy';
import { slugify, slugProblem, slugProblemMessage } from '@/lib/club-slug';

// Club types that do not grade with belts. Belt tracking starts switched off
// for them (Admin -> Grading Settings turns it on), so a yoga studio is not
// asked to "configure grading" and its members are not shown a white belt.
const NO_BELT_CLUB_TYPES: ReadonlySet<string> = new Set(['boxing', 'wrestling', 'crossfit', 'dance', 'swimming', 'yoga']);

const PLAN_IDS: ReadonlySet<string> = new Set(['starter', 'pro', 'elite']);

/**
 * Where the new owner lands after the card step: signed in, on their own club
 * address. Sessions are per sub-domain, so without this they were sent to a
 * sign-in page and asked for the password they had chosen two minutes earlier.
 * The link is a one-time token (same mechanism as password links, verified by
 * /auth/confirm). If it has expired by the time they finish, they get the
 * sign-in page with their email filled in instead.
 */
async function ownerLandingUrl(
    supabase: ReturnType<typeof createAdminClient>,
    email: string,
    tenantUrl: string,
): Promise<string> {
    const signInPage = `/login?onboarded=true&email=${encodeURIComponent(email)}`;
    try {
        const { data, error } = await supabase.auth.admin.generateLink({ type: 'magiclink', email });
        const token = data?.properties?.hashed_token;
        if (error || !token) {
            console.error('[Onboard] Could not create sign-in link:', error?.message || 'no token');
            return `${tenantUrl}${signInPage}`;
        }
        const params = new URLSearchParams({ token_hash: token, type: 'magiclink', next: '/admin?welcome=1', onfail: signInPage });
        return `${tenantUrl}/auth/confirm?${params.toString()}`;
    } catch (err) {
        console.error('[Onboard] Sign-in link error:', err);
        return `${tenantUrl}${signInPage}`;
    }
}

// -----------------------------------------------
// clubType → rank preset IDs mapping
// -----------------------------------------------
const CLUB_TYPE_PRESET_MAP: Record<string, string[]> = {
    bjj: ['bjj_adult', 'bjj_kids'],
    mma: ['bjj_adult', 'bjj_kids'],
    karate: ['karate'],
    taekwondo: ['taekwondo'],
    judo: ['judo'],
};

/**
 * Auto-create rank schemas + levels for a new tenant during onboarding.
 * Silently skips if no presets are defined for the given clubType.
 */
async function seedRankSchemasForClubType(
    supabase: ReturnType<typeof createAdminClient>,
    tenantId: string,
    clubType: string,
) {
    const presetIds = CLUB_TYPE_PRESET_MAP[clubType];
    if (!presetIds || presetIds.length === 0) return;

    for (let i = 0; i < presetIds.length; i++) {
        const preset = getRankPreset(presetIds[i]);
        if (!preset) continue;

        // Create the schema row
        const { data: schema, error: schemaError } = await supabase
            .from('rank_schemas')
            .insert({
                tenant_id: tenantId,
                name: preset.name,
                has_stripes: preset.has_stripes,
                max_stripes: preset.max_stripes,
                is_default: i === 0,      // First schema is the default
                sort_order: i,
            })
            .select('id')
            .single();

        if (schemaError || !schema) {
            console.error(`[Onboard] Failed to create rank schema ${preset.name}:`, schemaError?.message);
            continue;
        }

        // Create the rank_level rows
        const levels = preset.levels.map(level => ({
            schema_id: schema.id,
            name: level.name,
            color_hex: level.color_hex,
            bar_color_hex: level.bar_color_hex,
            sort_order: level.sort_order,
        }));

        const { error: levelsError } = await supabase
            .from('rank_levels')
            .insert(levels);

        if (levelsError) {
            console.error(`[Onboard] Failed to create rank levels for ${preset.name}:`, levelsError.message);
        }
    }

    console.log(`[Onboard] Seeded ${presetIds.length} rank schema(s) for clubType=${clubType}`);
}



interface OnboardRequest {
    // Step 1: Owner details
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    phone: string;
    dialCode: string;
    countryCode: string;

    // Step 2: Club details
    clubName: string;
    slug: string;
    clubType: string;

    // Step 3: Club address
    address: string;
    city: string;
    postcode: string;
    clubPhone: string;
    clubDialCode: string;
    clubEmail: string;
    timezone: string;

    // Step 4: Plan selection
    plan: 'starter' | 'pro' | 'elite';
    billingInterval: 'monthly' | 'annual';
}

export async function POST(request: NextRequest) {
    try {
        // Rate limit: 5 requests per minute (tenant provisioning is expensive)
        const ip = request.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown';
        const { success: allowed } = rateLimit(`onboard:${ip} `, { maxRequests: 5, windowMs: 60_000 });
        if (!allowed) {
            return NextResponse.json({ error: 'Too many requests. Please try again shortly.' }, { status: 429 });
        }

        const body: OnboardRequest = await request.json();

        // -----------------------------------------------
        // Validation. Every message is written for a club owner and names the
        // field as the form does; `field` lets the form take them back to it.
        // -----------------------------------------------
        const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
        body.firstName = text(body.firstName);
        body.lastName = text(body.lastName);
        body.email = text(body.email).toLowerCase();
        body.clubName = text(body.clubName);
        body.phone = text(body.phone);
        body.clubType = text(body.clubType) || 'other';
        // The address is always derived, never trusted as typed
        body.slug = slugify(text(body.slug) || body.clubName);
        if (body.billingInterval !== 'annual') body.billingInterval = 'monthly';
        const invalid = (error: string, field: string, status = 400) => NextResponse.json({ error, field }, { status });

        if (!body.firstName) return invalid('Please enter your first name.', 'firstName');
        if (!body.lastName) return invalid('Please enter your last name.', 'lastName');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) return invalid('Please enter a valid email address.', 'email');
        if (typeof body.password !== 'string' || body.password.length < 8) return invalid('Your password needs at least 8 characters.', 'password');
        if (!body.clubName) return invalid('Please enter your club\'s name.', 'clubName');
        if (!PLAN_IDS.has(body.plan)) return invalid('Please choose a plan.', 'plan');
        const problem = slugProblem(body.slug);
        if (problem) return invalid(slugProblemMessage(problem), 'slug');

        const supabase = createAdminClient();

        // -----------------------------------------------
        // 1. Check slug availability
        // -----------------------------------------------
        const { data: existingTenant } = await supabase
            .from('tenants')
            .select('id')
            .eq('slug', body.slug)
            .maybeSingle();

        if (existingTenant) {
            return invalid('Another club already uses that web address. Please choose a different one.', 'slug', 409);
        }

        // -----------------------------------------------
        // 2. Create auth user
        // -----------------------------------------------
        const { data: authData, error: authError } = await supabase.auth.admin.createUser({
            email: body.email,
            password: body.password,
            email_confirm: true, // Auto-confirm during onboarding
            user_metadata: {
                first_name: body.firstName,
                last_name: body.lastName,
                is_club_owner: true,
            },
        });

        if (authError || !authData.user) {
            console.error('Auth error:', authError);
            if (authError?.message?.includes('already been registered')) {
                return NextResponse.json({
                    error: 'You already have a ClubForge account with this email address. Sign in to carry on, or use a different email.',
                    field: 'email',
                    code: 'email_exists',
                }, { status: 409 });
            }
            return NextResponse.json({ error: 'We could not create your account just now. Please try again in a moment.' }, { status: 400 });
        }

        const userId = authData.user.id;

        try {
            // -----------------------------------------------
            // 3. Create tenant
            // -----------------------------------------------
            const trialEndsAt = calculateTrialEndDate();

            const { data: tenant, error: tenantError } = await supabase
                .from('tenants')
                .insert({
                    name: body.clubName,
                    slug: body.slug,
                    owner_user_id: userId,
                    subscription_tier: body.plan,
                    subscription_status: 'trialing',
                    trial_ends_at: trialEndsAt,
                    onboarding_completed: false,
                    contact_email: body.clubEmail || body.email,
                    // The owner's own mobile stays on their profile. It is not copied here,
                    // because the club's contact number can be shown to members.
                    contact_phone: body.clubPhone ? `${body.clubDialCode || ''}${body.clubPhone}` : '',
                    settings: {
                        club_type: body.clubType,
                        billing_interval: body.billingInterval,
                        country: body.countryCode || 'GB',
                        timezone: body.timezone || 'Europe/London',
                        ...(NO_BELT_CLUB_TYPES.has(body.clubType) ? { belt_progress_enabled: false } : {}),
                    },
                })
                .select('id')
                .single();

            if (tenantError || !tenant) {
                throw new Error(`Failed to create tenant: ${tenantError?.message} `);
            }

            // -----------------------------------------------
            // 4. Create profile
            // -----------------------------------------------
            const { error: profileError } = await supabase
                .from('profiles')
                .upsert({
                    user_id: userId,
                    tenant_id: tenant.id,
                    first_name: body.firstName,
                    last_name: body.lastName,
                    email: body.email,
                    phone: body.phone ? `${body.dialCode || ''}${body.phone}` : '',
                    date_of_birth: '1990-01-01', // Default, owner can update later
                    address: body.address || '',
                    city: body.city || '',
                    postcode: body.postcode || '',
                    emergency_contact_name: '',
                    emergency_contact_phone: '',
                    is_child: false,
                    belt_rank: 'white',
                    role: 'admin', // Club owners get admin role
                    best_practice_accepted: true,
                    waiver_accepted: true,
                }, { onConflict: 'user_id' });

            if (profileError) {
                throw new Error(`Failed to create profile: ${profileError.message} `);
            }

            // -----------------------------------------------
            // 5. Create tenant_member (owner role = admin)
            // -----------------------------------------------
            const { error: memberError } = await supabase
                .from('tenant_members')
                .insert({
                    tenant_id: tenant.id,
                    user_id: userId,
                    role: 'admin',
                    is_active: true,
                });

            if (memberError) {
                throw new Error(`Failed to create tenant member: ${memberError.message} `);
            }

            // -----------------------------------------------
            // 6. Create default location
            // -----------------------------------------------
            const { error: locationError } = await supabase
                .from('locations')
                .insert({
                    tenant_id: tenant.id,
                    name: body.clubName,
                    address: body.address || 'TBC',
                    city: body.city || 'TBC',
                    postcode: body.postcode || 'TBC',
                    is_active: true,
                    settings: { allow_waitlist: true },
                });

            if (locationError) {
                console.error('Location creation warning:', locationError.message);
                // Non-fatal — owner can set up location later
            }

            // -----------------------------------------------
            // 6b. Auto-create rank schemas based on club type
            // -----------------------------------------------
            if (body.clubType) {
                try {
                    await seedRankSchemasForClubType(supabase, tenant.id, body.clubType);
                } catch (rankError) {
                    console.error('[Onboard] Rank schema seeding warning:', rankError);
                    // Non-fatal — owner can configure rank system later
                }
            }

            // -----------------------------------------------
            // 6c. Seed default email templates for the tenant
            // -----------------------------------------------
            try {
                const clubUrl = `https://${body.slug}.clubforgehq.com`;
                // Wording depends on club type: martial-arts clubs get Gi/mats
                // copy, gyms/studios get neutral "training session" copy.
                const welcomeCopy = defaultWelcomeCopy(body.clubName, body.clubType);
                const defaultTemplates = [
                    {
                        tenant_id: tenant.id,
                        template_key: 'welcome',
                        name: 'Welcome Email',
                        description: 'Sent to new members after registration',
                        subject: `Welcome to ${body.clubName}, {{firstName}}!`,
                        greeting: 'Hi {{firstName}},',
                        body_intro: welcomeCopy.body_intro,
                        body_details: '📍 **Location:** {{locationName}}\n🏷️ **Membership:** {{membershipType}}',
                        body_action: welcomeCopy.body_action,
                        body_closing: welcomeCopy.body_closing,
                        signature: `The ${body.clubName} Team`,
                        button_text: 'Go to Dashboard',
                        button_url: `${clubUrl}/dashboard`,
                        is_active: true,
                    },
                    {
                        tenant_id: tenant.id,
                        template_key: 'event_confirmation',
                        name: 'Event Confirmation',
                        description: 'Sent after event booking/payment',
                        subject: 'Booking Confirmed: {{eventTitle}}',
                        greeting: 'Hi {{firstName}},',
                        body_intro: 'Great news! Your booking for **{{eventTitle}}** has been confirmed.',
                        body_details: '📅 **Date:** {{eventDate}}\n🕐 **Time:** {{eventTime}}\n📍 **Location:** {{eventLocation}}\n💳 **Amount Paid:** {{amountPaid}}',
                        body_action: 'Please arrive at least 15 minutes before the event starts.',
                        body_closing: 'We look forward to seeing you there!',
                        signature: `The ${body.clubName} Team`,
                        button_text: 'View Event Details',
                        button_url: `${clubUrl}/events`,
                        is_active: true,
                    },
                    {
                        tenant_id: tenant.id,
                        template_key: 'membership_activated',
                        name: 'Membership Activated',
                        description: 'Sent after successful Stripe payment',
                        subject: `Your ${body.clubName} Membership is Now Active!`,
                        greeting: 'Hi {{firstName}},',
                        body_intro: 'Your payment has been processed successfully and your membership is now active!',
                        body_details: '📍 **Location:** {{locationName}}\n🏷️ **Plan:** {{membershipType}}\n💳 **Monthly:** {{price}}\n📅 **Started:** {{startDate}}',
                        body_action: 'Your subscription will automatically renew each month. You can manage your membership at any time from your dashboard.',
                        body_closing: 'Thank you for joining our martial arts community!',
                        signature: `The ${body.clubName} Team`,
                        button_text: 'Go to Dashboard',
                        button_url: `${clubUrl}/dashboard`,
                        is_active: true,
                    },
                    {
                        tenant_id: tenant.id,
                        template_key: 'payment_failed',
                        name: 'Payment Failed',
                        description: 'Sent when subscription payment fails',
                        subject: 'Action Required: Payment Failed for Your Membership',
                        greeting: 'Hi {{firstName}},',
                        body_intro: 'We were unable to process your payment for your **{{membershipType}}** membership.',
                        body_details: '💳 **Amount Due:** {{amountDue}}\n🔄 **Attempt:** {{attemptCount}} of 3\n📅 **Next Attempt:** {{nextAttemptDate}}',
                        body_action: 'Please update your payment method to avoid any interruption to your membership.',
                        body_closing: 'If you have any questions or need assistance, please don\'t hesitate to contact us.',
                        signature: `The ${body.clubName} Team`,
                        button_text: 'Update Payment Method',
                        button_url: `${clubUrl}/dashboard/membership`,
                        is_active: true,
                    },
                    {
                        tenant_id: tenant.id,
                        template_key: 'payment_incomplete',
                        name: 'Payment Reminder',
                        description: 'Sent by an admin to remind a member to complete their membership payment',
                        subject: `Complete your ${body.clubName} membership payment`,
                        greeting: 'Hi {{firstName}},',
                        body_intro: `Your ${body.clubName} account is set up, but the membership payment hasn't been completed yet. Once it's done you'll be able to check in to classes straight away.`,
                        body_details: '📍 **Location:** {{locationName}}\n🏷️ **Membership:** {{membershipType}}\n⏳ **Status:** Payment pending',
                        body_action: 'Use the button below to complete your payment securely online.',
                        body_closing: 'If you have already paid, or you think this was sent in error, just reply to this email and we will sort it out.',
                        signature: `The ${body.clubName} Team`,
                        button_text: 'Complete Payment',
                        button_url: `${clubUrl}/dashboard/membership`,
                        is_active: true,
                    },
                    {
                        tenant_id: tenant.id,
                        template_key: 'announcement_notification',
                        name: 'Announcement Notification',
                        description: 'Sent when admin publishes an announcement',
                        subject: '📢 {{announcementTitle}}',
                        greeting: 'Hi {{firstName}},',
                        body_intro: '{{announcementMessage}}',
                        body_details: null,
                        body_action: null,
                        body_closing: 'Thank you for being part of our community!',
                        signature: `The ${body.clubName} Team`,
                        button_text: 'View Dashboard',
                        button_url: `${clubUrl}/dashboard`,
                        is_active: true,
                    },
                ];

                const { error: templateError } = await supabase
                    .from('email_templates')
                    .insert(defaultTemplates);

                if (templateError) {
                    console.error('[Onboard] Template seeding warning:', templateError.message);
                } else {
                    console.log(`[Onboard] Seeded ${defaultTemplates.length} email templates for tenant`);
                }
            } catch (templateSeedError) {
                console.error('[Onboard] Email template seeding warning:', templateSeedError);
                // Non-fatal — club owner can create templates manually
            }

            // -----------------------------------------------
            // 7. Create Stripe customer + subscription (with trial)
            // -----------------------------------------------
            let stripeCustomerId: string | null = null;
            let stripeCheckoutUrl: string | null = null;
            const stripe = getStripeClient();

            // Build tenant subdomain URL for post-checkout redirect
            const isLocal = process.env.NODE_ENV === 'development';
            const tenantUrl = isLocal
                ? `http://${body.slug}.localhost:3000`
                : `https://${body.slug}.clubforgehq.com`;
            const platformUrl = isLocal
                ? 'http://localhost:3000'
                : 'https://clubforgehq.com';
            // Signed in and on their own club address, wherever the card step leads
            const landingUrl = await ownerLandingUrl(supabase, body.email, tenantUrl);
            const trialEndText = new Date(trialEndsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

            if (stripe) {
                try {
                    // Create Stripe customer
                    const customer = await stripe.customers.create({
                        email: body.email,
                        name: `${body.firstName} ${body.lastName} `,
                        metadata: {
                            tenant_id: tenant.id,
                            club_name: body.clubName,
                            slug: body.slug,
                        },
                    });

                    stripeCustomerId = customer.id;

                    // Create checkout session with trial (collects payment method upfront)
                    const priceId = getStripePriceId(body.plan, body.billingInterval);
                    console.log('[Onboard] Stripe price ID for', body.plan, body.billingInterval, ':', priceId || '(EMPTY - env vars missing?)');


                    if (priceId && priceId.startsWith('price_')) {
                        const checkoutSession = await stripe.checkout.sessions.create({
                            customer: customer.id,
                            mode: 'subscription',
                            payment_method_types: ['card'],
                            allow_promotion_codes: true,
                            line_items: [{ price: priceId, quantity: 1 }],
                            subscription_data: {
                                trial_period_days: TRIAL_DURATION_DAYS,
                                metadata: {
                                    tenant_id: tenant.id,
                                    plan: body.plan,
                                },
                            },
                            // Reassurance at the moment of typing a card number
                            custom_text: {
                                submit: {
                                    message: `You will not be charged today. Your free trial runs until ${trialEndText}, and you can cancel any time before then.`,
                                },
                            },
                            success_url: landingUrl,
                            // The form picks the owner up where they left off (see /get-started)
                            cancel_url: `${platformUrl}/get-started?card=back`,
                            metadata: {
                                tenant_id: tenant.id,
                                type: 'platform_subscription',
                            },
                        });

                        stripeCheckoutUrl = checkoutSession.url;
                        console.log('[Onboard] Checkout session created, URL:', stripeCheckoutUrl ? 'OK' : 'NULL');
                    } else {
                        console.warn('[Onboard] Skipping Stripe checkout - no valid price ID. Check STRIPE_PRICE_* env vars.');
                    }

                    // Save Stripe customer ID to tenant
                    await supabase
                        .from('tenants')
                        .update({ stripe_customer_id: customer.id })
                        .eq('id', tenant.id);
                } catch (stripeError) {
                    console.error('Stripe setup warning:', stripeError);
                    // Non-fatal in development — Stripe may not be configured
                }
            }

            // -----------------------------------------------
            // 8. Return success
            // Note: Welcome email is sent by the Stripe webhook
            // when the platform_subscription checkout completes
            // (see webhook/route.ts → renderSubscriptionActivatedEmail)
            // -----------------------------------------------
            return NextResponse.json({
                success: true,
                tenantId: tenant.id,
                slug: body.slug,
                userId,
                stripeCustomerId,
                stripeCheckoutUrl,
                trialEndsAt,
                clubUrl: tenantUrl,
                // No card step (Stripe not configured): straight into the club, signed in
                redirectUrl: stripeCheckoutUrl || landingUrl,
            });

        } catch (provisioningError) {
            // Cleanup: delete the auth user if provisioning fails
            console.error('Provisioning failed, cleaning up:', provisioningError);
            await supabase.auth.admin.deleteUser(userId);
            throw provisioningError;
        }

    } catch (error) {
        console.error('Onboarding error:', error);
        // Never show a club owner a database message
        return NextResponse.json(
            { error: 'Something went wrong while creating your club. Nothing has been charged. Please try again, or email support@clubforgehq.com and we will set it up with you.' },
            { status: 500 }
        );
    }
}
