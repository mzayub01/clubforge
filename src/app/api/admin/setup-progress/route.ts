// ===============================================
// ClubForge — Setup guide for a new club
// GET  /api/admin/setup-progress            → the steps, in the order to do them
// POST /api/admin/setup-progress { action } → 'dismiss' | 'reopen' | 'complete'
//
// The steps are worked out from the club's real data, never ticked by hand,
// so the guide cannot say something is done when it is not. The order is the
// order that works: quick things first, card payments once the owner is
// invested (Stripe asks for ID and bank details), inviting members last so
// nobody is invited to a club that cannot yet take their payment.
// ===============================================

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireAdmin } from '@/lib/auth-guard';

export interface SetupStep {
    id: string;
    title: string;
    /** One sentence: why it matters, or what was done for them */
    why: string;
    /** Button wording for doing it now */
    cta: string;
    href: string;
    /** Rough time it takes, in minutes */
    minutes: number;
    completed: boolean;
}

/** Signup stores "TBC" when no address was given; that is not an address. */
const isRealValue = (value: unknown) => {
    const text = typeof value === 'string' ? value.trim() : '';
    return text.length > 0 && text.toUpperCase() !== 'TBC';
};

export async function GET() {
    try {
        // Tenant comes from the request (the club's own address), not from the
        // user's membership rows: an owner of two clubs must see the right one.
        const auth = await requireAdmin();
        if (auth.error || !auth.tenantId) {
            return NextResponse.json({ error: auth.error || 'No club found for this address' }, { status: auth.error ? auth.status : 400 });
        }
        const tenantId = auth.tenantId;
        const admin = createAdminClient();

        const [
            tenantResult,
            locationsResult,
            membershipTypesResult,
            classesResult,
            membersResult,
            rankSchemasResult,
        ] = await Promise.all([
            admin.from('tenants').select('name, logo_url, primary_color, stripe_account_id, stripe_connect_enabled, onboarding_completed_at, onboarding_dismissed_at, settings, trial_ends_at, subscription_status').eq('id', tenantId).single(),
            admin.from('locations').select('id, address').eq('tenant_id', tenantId).eq('is_active', true),
            admin.from('membership_types').select('id').eq('tenant_id', tenantId).eq('is_active', true),
            admin.from('classes').select('id').eq('tenant_id', tenantId).eq('is_active', true),
            admin.from('tenant_members').select('id').eq('tenant_id', tenantId).eq('is_active', true).neq('role', 'admin'),
            admin.from('rank_schemas').select('id, name').eq('tenant_id', tenantId).eq('is_active', true),
        ]);

        const tenant = tenantResult.data;
        const locations = locationsResult.data || [];
        const membershipTypes = membershipTypesResult.data || [];
        const classes = classesResult.data || [];
        const nonAdminMembers = membersResult.data || [];
        const rankSchemas = rankSchemasResult.data || [];
        const settings = ((tenant as { settings?: Record<string, unknown> } | null)?.settings || {}) as Record<string, unknown>;

        const hasAddress = locations.some(l => isRealValue(l.address));
        const hasBranding = !!(tenant?.logo_url || (tenant?.primary_color && tenant.primary_color !== '#c5a456'));
        const beltsOn = settings.belt_progress_enabled !== false;
        const paymentsOn = !!tenant?.stripe_connect_enabled;
        const paymentsStarted = !paymentsOn && !!tenant?.stripe_account_id;

        const steps: SetupStep[] = [
            {
                id: 'account',
                title: 'Create your club',
                why: 'Done when you signed up.',
                cta: 'Open dashboard',
                href: '/admin',
                minutes: 0,
                completed: true,
            },
            {
                id: 'location',
                title: 'Add your club\'s address',
                why: 'So members know where to train. It also appears in the emails they get.',
                cta: 'Add address',
                href: '/admin/locations',
                minutes: 1,
                completed: hasAddress,
            },
            {
                id: 'membership-plans',
                title: 'Add your membership prices',
                why: 'What members pay each month, for example Adults £45 and Kids £30.',
                cta: 'Add a membership',
                href: '/admin/membership-types',
                minutes: 2,
                completed: membershipTypes.length > 0,
            },
            {
                id: 'classes',
                title: 'Add your first class',
                why: 'Your weekly timetable. Members check in to a class and you see who came.',
                cta: 'Add a class',
                href: '/admin/classes',
                minutes: 2,
                completed: classes.length > 0,
            },
            // Clubs that do not grade (belts switched off) are not asked about grading at all
            ...(beltsOn ? [{
                id: 'grading',
                title: 'Set up belts and grades',
                why: rankSchemas.length > 0
                    ? `We set this up from your club type (${rankSchemas.map(r => r.name).join(', ')}). You can change it under Grading Settings.`
                    : 'Pick the belt or grade system your club uses, or switch grading off if you do not grade.',
                cta: 'Choose grading',
                href: '/admin/grading-settings',
                minutes: 1,
                completed: rankSchemas.length > 0,
            }] : []),
            {
                id: 'branding',
                title: 'Add your logo',
                why: 'Your logo and colour go on your sign-in page and on emails to members.',
                cta: 'Add logo',
                href: '/admin/settings?tab=branding',
                minutes: 1,
                completed: hasBranding,
            },
            {
                id: 'stripe',
                title: 'Set up card payments',
                why: paymentsStarted
                    ? 'You have started this. Finish the Stripe form to switch payments on.'
                    : 'Members pay by card and the money goes to your bank account. Stripe asks for your bank details and ID, so have them to hand.',
                cta: paymentsStarted ? 'Finish payment setup' : 'Set up payments',
                href: '/admin/settings?tab=payments',
                minutes: 10,
                completed: paymentsOn,
            },
            {
                id: 'invite',
                title: 'Invite your members',
                why: 'Send your joining link by WhatsApp or email, or print the QR code for the wall.',
                cta: 'Invite members',
                href: '/admin/invite',
                minutes: 1,
                completed: nonAdminMembers.length > 0,
            },
        ];

        const completedCount = steps.filter(step => step.completed).length;
        const totalSteps = steps.length;
        const remaining = steps.filter(step => !step.completed);

        return NextResponse.json({
            steps,
            completedCount,
            totalSteps,
            percentage: Math.round((completedCount / totalSteps) * 100),
            minutesLeft: remaining.reduce((sum, step) => sum + step.minutes, 0),
            clubName: tenant?.name || 'your club',
            dismissed: !!tenant?.onboarding_dismissed_at,
            allComplete: completedCount === totalSteps,
            /** The owner has seen the "you are ready" message */
            acknowledged: !!tenant?.onboarding_completed_at,
            // Shown as "your free trial runs until …" while that date is still ahead
            trialEndsAt: tenant?.trial_ends_at && new Date(tenant.trial_ends_at).getTime() > Date.now() ? tenant.trial_ends_at : null,
        });
    } catch (error) {
        console.error('[setup-progress] Error:', error);
        return NextResponse.json({ error: 'Failed to fetch setup progress' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const auth = await requireAdmin();
        if (auth.error || !auth.tenantId) {
            return NextResponse.json({ error: auth.error || 'No club found for this address' }, { status: auth.error ? auth.status : 400 });
        }

        const admin = createAdminClient();
        const body = await request.json().catch(() => ({}));
        const now = new Date().toISOString();

        const patch =
            body.action === 'dismiss' ? { onboarding_dismissed_at: now }
                : body.action === 'reopen' ? { onboarding_dismissed_at: null }
                    : body.action === 'complete' ? { onboarding_completed_at: now, onboarding_completed: true }
                        : null;
        if (!patch) {
            return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
        }

        const { error } = await admin.from('tenants').update(patch).eq('id', auth.tenantId);
        if (error) {
            console.error('[setup-progress] update failed:', error.message);
            return NextResponse.json({ error: 'Failed to update' }, { status: 500 });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('[setup-progress] POST error:', error);
        return NextResponse.json({ error: 'Failed to update' }, { status: 500 });
    }
}
