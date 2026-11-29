'use client';

import { useEffect, useState, useCallback } from 'react';
import type { MemberCategory, PaymentDueKind } from '@/lib/member-category';

export interface StaffMemberCategory {
    category: MemberCategory;
    /** Admins only — instructors are not told about payments */
    paymentDue?: PaymentDueKind | null;
}

type CategoryMap = Record<string, StaffMemberCategory>;

/**
 * Everyone's member category (active / payment due / former / not a member)
 * for staff pages that list people, keyed by user id.
 *
 *   const { trains, categoryOf, ready } = useMemberCategories();
 *   const list = ready ? people.filter(p => trains(p.user_id)) : people;
 *
 * `ready` is false while loading AND when the lookup failed: a check-in list
 * must fall back to showing everyone rather than hide people because of an error.
 */
export function useMemberCategories() {
    const [map, setMap] = useState<CategoryMap | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        fetch('/api/staff/member-categories')
            .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
            .then((j: { byUserId?: CategoryMap }) => { if (!cancelled) setMap(j.byUserId || {}); })
            .catch(() => { if (!cancelled) setFailed(true); });
        return () => { cancelled = true; };
    }, []);

    const categoryOf = useCallback((userId: string): StaffMemberCategory | null => map?.[userId] || null, [map]);

    /** Someone who trains: an active member, or one with a payment due */
    const trains = useCallback((userId: string): boolean => {
        const c = map?.[userId]?.category;
        return c === 'active' || c === 'payment_due';
    }, [map]);

    return { categoryOf, trains, ready: map !== null && !failed, loading: map === null && !failed, failed };
}
