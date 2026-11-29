// ===============================================
// ClubForge - Club web address availability
// GET /api/check-slug?slug=xxx[&hint=town]
//
// Returns { available, message?, suggestion? }. When the address is taken the
// reply carries a free alternative, so the signup form can offer it rather
// than leave a club owner guessing. Rules live in src/lib/club-slug.ts.
// ===============================================

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { slugAlternatives, slugProblem, slugProblemMessage } from '@/lib/club-slug';

export async function GET(request: NextRequest) {
    const slug = (request.nextUrl.searchParams.get('slug') || '').trim().toLowerCase();
    const hint = request.nextUrl.searchParams.get('hint') || '';

    const problem = slugProblem(slug);
    if (problem && problem !== 'reserved') {
        // Not "taken": the address itself is not usable yet
        return NextResponse.json({ available: false, reason: problem, message: slugProblemMessage(problem) });
    }

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        // In development without Supabase, return available
        return NextResponse.json({ available: !problem });
    }

    // Service role: `tenants` is not readable with the anon key any more
    // (migration 014), and availability must also consider inactive tenants.
    const supabase = createAdminClient();
    const candidates = slugAlternatives(slug, hint);

    const { data, error } = await supabase
        .from('tenants')
        .select('slug')
        .in('slug', [slug, ...candidates]);

    if (error) {
        console.error('[check-slug] lookup failed:', error.message);
        // Do not block signup on a failed check; /api/onboard checks again
        return NextResponse.json({ available: true, unverified: true });
    }

    const taken = new Set((data || []).map(row => row.slug as string));
    if (!problem && !taken.has(slug)) {
        return NextResponse.json({ available: true });
    }

    const suggestion = candidates.find(candidate => !taken.has(candidate)) || null;
    return NextResponse.json({
        available: false,
        reason: problem || 'taken',
        message: problem ? slugProblemMessage(problem) : 'Another club already uses that web address.',
        suggestion,
    });
}
