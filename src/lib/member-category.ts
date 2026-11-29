// ===============================================
// ClubForge - Member categories (pure)
//
// One rule, used everywhere a club needs to know "is this person a member?":
// the Members page, the dashboard counts, the check-in lists and the reports.
// A person's category is WORKED OUT from their membership records; nobody
// tags it by hand. Cancelling moves someone to Former member, rejoining moves
// them back, and nothing is deleted.
//
//   active       at least one live membership
//   payment_due  no live membership, but one awaiting payment:
//                  payment_failed    was paying by Stripe subscription and the
//                                    latest payment did not go through
//                  signup_incomplete chose a plan and never paid
//   former       had a membership and it has ended (cancelled / inactive), or
//                a guardian whose children have all left
//   not_member   never had a membership here: guardians of current members,
//                staff accounts, people who registered and never chose a plan
//
// No I/O and no imports, so it can be tested without a database
// (scripts/test-member-category.mjs).
// ===============================================

export type MemberCategory = 'active' | 'payment_due' | 'former' | 'not_member';

export type PaymentDueKind = 'payment_failed' | 'signup_incomplete';

export type CategoryReason =
    /** Decided by the person's own membership */
    | 'own'
    /** Former: no membership of their own, and every child who joined has left */
    | 'guardian_of_former'
    /** Not a member: looks after children at the club */
    | 'guardian'
    /** Not a member: admin, instructor or professor account */
    | 'staff'
    /** Not a member: registered and never chose a plan */
    | 'never_joined';

export interface MembershipLike {
    status: string;
    stripe_subscription_id?: string | null;
    start_date?: string | null;
    end_date?: string | null;
}

/** "Cancelled" and "Inactive" have always done the same thing; both mean the membership has ended. */
const ENDED_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'canceled', 'inactive', 'expired']);

export const isEndedStatus = (status: string | null | undefined): boolean => !!status && ENDED_STATUSES.has(status);

/** What a person's OWN membership records say, before guardians and staff are considered. */
export interface OwnStanding<M extends MembershipLike = MembershipLike> {
    state: 'active' | 'payment_due' | 'ended' | 'none';
    paymentDue: PaymentDueKind | null;
    /** The memberships that decide the state: the active ones, otherwise the ones awaiting payment */
    live: M[];
    /** Most recently ended membership, when there is one */
    lastEnded: M | null;
    /** YYYY-MM-DD the last membership ended; null when no end date was recorded */
    endedOn: string | null;
}

const day = (value: string | null | undefined): string | null => (value ? value.slice(0, 10) : null);

export function ownStanding<M extends MembershipLike>(memberships: readonly M[] | null | undefined): OwnStanding<M> {
    const rows = memberships || [];

    const ended = rows
        .filter(m => isEndedStatus(m.status))
        .sort((a, b) => (day(b.end_date) || '').localeCompare(day(a.end_date) || ''));
    const lastEnded = ended[0] || null;
    const endedOn = day(lastEnded?.end_date);

    const active = rows.filter(m => m.status === 'active');
    if (active.length > 0) {
        return { state: 'active', paymentDue: null, live: active, lastEnded, endedOn };
    }

    const pending = rows.filter(m => m.status === 'pending');
    if (pending.length > 0) {
        // A subscription only exists once a first payment (or a card for a trial)
        // went through, so a pending membership that has one was paying before.
        const failed = pending.some(m => !!m.stripe_subscription_id);
        return {
            state: 'payment_due',
            paymentDue: failed ? 'payment_failed' : 'signup_incomplete',
            live: pending,
            lastEnded,
            endedOn,
        };
    }

    if (lastEnded) return { state: 'ended', paymentDue: null, live: [], lastEnded, endedOn };
    return { state: 'none', paymentDue: null, live: [], lastEnded: null, endedOn: null };
}

export interface PersonCategory {
    category: MemberCategory;
    reason: CategoryReason;
    paymentDue: PaymentDueKind | null;
    /** YYYY-MM-DD the membership (their own, or their children's) ended, when known */
    endedOn: string | null;
}

const isLive = (s: OwnStanding) => s.state === 'active' || s.state === 'payment_due';

/**
 * Category for one person.
 *
 * Someone with no live membership of their own is still a current part of the
 * club when they are staff, or the guardian of a child who is a member, so
 * those are checked before "former": a parent who stopped training while their
 * children carry on must not drop out of the current list.
 */
export function categorisePerson(input: {
    role?: string | null;
    own: OwnStanding;
    /** Standing of each child this person is the guardian of */
    children?: readonly OwnStanding[];
}): PersonCategory {
    const { own } = input;
    const children = input.children || [];

    if (own.state === 'active') {
        return { category: 'active', reason: 'own', paymentDue: null, endedOn: null };
    }
    if (own.state === 'payment_due') {
        return { category: 'payment_due', reason: 'own', paymentDue: own.paymentDue, endedOn: null };
    }

    const isStaff = !!input.role && input.role !== 'member';
    if (isStaff) {
        return { category: 'not_member', reason: 'staff', paymentDue: null, endedOn: own.endedOn };
    }
    if (children.some(isLive)) {
        return { category: 'not_member', reason: 'guardian', paymentDue: null, endedOn: own.endedOn };
    }
    if (own.state === 'ended') {
        return { category: 'former', reason: 'own', paymentDue: null, endedOn: own.endedOn };
    }

    const leftChildren = children.filter(c => c.state === 'ended');
    if (leftChildren.length > 0) {
        const endedOn = leftChildren.map(c => c.endedOn || '').sort().pop() || null;
        return { category: 'former', reason: 'guardian_of_former', paymentDue: null, endedOn };
    }
    if (children.length > 0) {
        return { category: 'not_member', reason: 'guardian', paymentDue: null, endedOn: null };
    }
    return { category: 'not_member', reason: 'never_joined', paymentDue: null, endedOn: null };
}

export interface ClubProfileRow {
    id: string;
    user_id: string;
    role?: string | null;
    parent_guardian_id?: string | null;
}

export interface ClubMembershipRow extends MembershipLike {
    user_id: string;
}

/** Category of everyone in a club, keyed by user id. */
export function categoriseClub(
    profiles: readonly ClubProfileRow[],
    memberships: readonly ClubMembershipRow[],
): Map<string, PersonCategory> {
    const byUser = new Map<string, ClubMembershipRow[]>();
    for (const m of memberships) {
        const list = byUser.get(m.user_id);
        if (list) list.push(m); else byUser.set(m.user_id, [m]);
    }

    const standing = new Map<string, OwnStanding>();
    for (const p of profiles) standing.set(p.user_id, ownStanding(byUser.get(p.user_id)));

    const childrenOf = new Map<string, OwnStanding[]>();
    for (const p of profiles) {
        if (!p.parent_guardian_id) continue;
        const list = childrenOf.get(p.parent_guardian_id);
        const s = standing.get(p.user_id)!;
        if (list) list.push(s); else childrenOf.set(p.parent_guardian_id, [s]);
    }

    const result = new Map<string, PersonCategory>();
    for (const p of profiles) {
        result.set(p.user_id, categorisePerson({
            role: p.role,
            own: standing.get(p.user_id)!,
            children: childrenOf.get(p.id),
        }));
    }
    return result;
}

/** People a club is currently dealing with: everyone except former members. */
export const isCurrentPerson = (c: PersonCategory | undefined | null): boolean => !!c && c.category !== 'former';

/** People who train: the default for check-in lists. */
export const isTrainingMember = (c: PersonCategory | undefined | null): boolean =>
    !!c && (c.category === 'active' || c.category === 'payment_due');

export const CATEGORY_LABEL: Record<MemberCategory, string> = {
    active: 'Active',
    payment_due: 'Payment due',
    former: 'Former member',
    not_member: 'Not a member',
};

export const PAYMENT_DUE_LABEL: Record<PaymentDueKind, string> = {
    payment_failed: 'Payment failed',
    signup_incomplete: 'Sign-up not completed',
};
