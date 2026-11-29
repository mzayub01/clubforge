// ===============================================
// ClubForge - Staff: everyone's member category
// GET /api/staff/member-categories
//
// Returns, for every profile in the caller's club, whether they are an active
// member, have a payment due, are a former member or are not a member
// (see lib/member-category). The check-in lists use it to show the people who
// train by default and keep former members out of the way.
//
// Instructors cannot read the memberships table themselves, so this runs with
// the service role and hands back only the category: no plan or price.
// Payment status is for admins only: an instructor sees a member with a
// payment due as an ordinary active member.
// ===============================================

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireStaff } from '@/lib/auth-guard';
import { categoriseClub, type MemberCategory, type PaymentDueKind } from '@/lib/member-category';

export interface StaffMemberCategory {
    category: MemberCategory;
    /** Admins only */
    paymentDue?: PaymentDueKind | null;
}

const PAGE = 1000;

/** PostgREST returns at most 1000 rows per request; read them all. */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
        const { data, error } = await page(from, from + PAGE - 1);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < PAGE) return rows;
    }
}

export async function GET() {
    try {
        const auth = await requireStaff();
        if (auth.error || !auth.tenantId) {
            return NextResponse.json({ error: auth.error || 'No tenant context' }, { status: auth.error ? auth.status : 400 });
        }
        const tenantId = auth.tenantId;
        const admin = createAdminClient();

        const [profiles, memberships] = await Promise.all([
            fetchAll<{ id: string; user_id: string; role: string | null; parent_guardian_id: string | null }>((from, to) =>
                admin.from('profiles')
                    .select('id, user_id, role, parent_guardian_id')
                    .eq('tenant_id', tenantId)
                    .order('id')
                    .range(from, to)),
            fetchAll<{ user_id: string; status: string; stripe_subscription_id: string | null; end_date: string | null }>((from, to) =>
                admin.from('memberships')
                    .select('user_id, status, stripe_subscription_id, end_date')
                    .eq('tenant_id', tenantId)
                    .order('id')
                    .range(from, to)),
        ]);

        const isAdmin = auth.role === 'admin';
        const byUserId: Record<string, StaffMemberCategory> = {};
        for (const [userId, c] of categoriseClub(profiles, memberships)) {
            byUserId[userId] = isAdmin
                ? { category: c.category, paymentDue: c.paymentDue }
                : { category: c.category === 'payment_due' ? 'active' : c.category };
        }

        return NextResponse.json({ byUserId });
    } catch (error) {
        console.error('[staff/member-categories] Error:', error);
        return NextResponse.json({ error: 'Failed to load member categories' }, { status: 500 });
    }
}
