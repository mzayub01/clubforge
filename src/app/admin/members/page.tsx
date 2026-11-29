'use client';

import { useState, useEffect } from 'react';
import { Plus, Search, Download, Edit, Trash2, AlertCircle, CheckCircle, User, Phone, Mail, Award, Shield, ChevronDown, ChevronUp, CreditCard, MoreHorizontal, Send, X, Clock, Users, MapPin, Filter, Calendar, Loader2, Info, XCircle, ClipboardList, UserMinus } from 'lucide-react';
import { categoriseClub, isEndedStatus, CATEGORY_LABEL, PAYMENT_DUE_LABEL, type PersonCategory } from '@/lib/member-category';
import EmptyState from '@/components/admin/EmptyState';
import { adminFetch, adminFetchOne, adminInsert, adminUpdate } from '@/lib/admin-api';
import type { Location, MembershipType } from '@/lib/types';
import MemberAttendanceModal from '@/components/admin/MemberAttendanceModal';
import ModalPortal from '@/components/admin/ModalPortal';
import Avatar from '@/components/Avatar';
import { useRankSchemas } from '@/hooks/useRankSchemas';
import MemberPhotoEditor from '@/components/MemberPhotoEditor';
import PhotoLightbox from '@/components/PhotoLightbox';
import CreateMemberModal from '@/components/admin/CreateMemberModal';
import { isChildDummyEmail } from '@/lib/member-contact';

interface Member {
    id: string;
    user_id: string;
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    role: 'member' | 'instructor' | 'professor' | 'admin';
    belt_rank: string;
    stripes: number;
    date_of_birth: string;
    address?: string;
    city: string;
    postcode?: string;
    gender?: string;
    emergency_contact_name?: string;
    emergency_contact_phone?: string;
    medical_info?: string;
    is_child: boolean;
    parent_guardian_id?: string;
    guardian_email?: string;
    guardian_name?: string;
    guardian_phone?: string;
    guardian_user_id?: string;
    /** Profiles that name this member as their guardian */
    children?: { id: string; user_id: string; first_name: string; last_name: string }[];
    profile_image_url?: string;
    created_at: string;
    best_practice_accepted?: boolean;
    best_practice_accepted_at?: string;
    waiver_accepted?: boolean;
    waiver_accepted_at?: string;
    memberships?: any[];
    /** Active / payment due / former / not a member — worked out from the memberships (lib/member-category) */
    category: PersonCategory;
}

const ROLES = ['member', 'instructor', 'professor', 'admin'];

// Status filter values. `current` (the default) is everyone except former
// members; the dashboard deep-links here with ?status=<value>.
const STATUS_FILTERS = [
    'current', 'has-active', 'pending-payment', 'payment-failed', 'signup-incomplete',
    'former', 'no-membership', 'no-active', 'waitlist-only', 'all',
] as const;
type StatusFilter = typeof STATUS_FILTERS[number];

const STATUS_FILTER_LABEL: Record<StatusFilter, string> = {
    'current': 'current people (former members hidden)',
    'has-active': 'active members',
    'pending-payment': 'members with a payment due',
    'payment-failed': 'members whose payment failed',
    'signup-incomplete': 'people who chose a plan and never paid',
    'former': 'former members',
    'no-membership': 'people who are not members (guardians, staff, never joined)',
    'no-active': 'everyone without a live membership',
    'waitlist-only': 'people on the waitlist without a live membership',
    'all': 'everyone, including former members',
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const formatDay = (date: string | null | undefined) =>
    date ? new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;

export default function AdminMembersPage() {
    const [members, setMembers] = useState<Member[]>([]);
    const [filteredMembers, setFilteredMembers] = useState<Member[]>([]);
    // Members after all filters EXCEPT the membership-status filter — used for the
    // stat cards so their counts stay stable while the status cards act as filters
    const [preStatusMembers, setPreStatusMembers] = useState<Member[]>([]);
    const [locations, setLocations] = useState<Location[]>([]);
    const [membershipTypes, setMembershipTypes] = useState<MembershipType[]>([]);
    const [loading, setLoading] = useState(true);
    const { schemas, getSchemaForMember } = useRankSchemas();

    // Filters
    const [search, setSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState('all');
    const [beltFilter, setBeltFilter] = useState('all');
    const [locationFilter, setLocationFilter] = useState('all');
    const [membershipTypeFilter, setMembershipTypeFilter] = useState('all');
    const [membershipStatusFilter, setMembershipStatusFilter] = useState<StatusFilter>('current');

    // Deep links from the overview stat cards: /admin/members?status=has-active
    useEffect(() => {
        const wanted = new URLSearchParams(window.location.search).get('status');
        if (wanted && (STATUS_FILTERS as readonly string[]).includes(wanted)) {
            setMembershipStatusFilter(wanted as StatusFilter);
        }
    }, []);

    const [showModal, setShowModal] = useState(false);
    const [editingMember, setEditingMember] = useState<Member | null>(null);
    const [showAttendanceModal, setShowAttendanceModal] = useState(false);
    const [attendanceMember, setAttendanceMember] = useState<Member | null>(null);
    const [showDetailsModal, setShowDetailsModal] = useState(false);
    const [viewingMember, setViewingMember] = useState<Member | null>(null);
    const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const [formData, setFormData] = useState({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        dateOfBirth: '',
        gender: '',
        address: '',
        city: '',
        postcode: '',
        emergencyName: '',
        emergencyPhone: '',
        medicalInfo: '',
        waiverAccepted: false,
        bestPracticeAccepted: false,
        guardianProfileId: '', // children only
        role: 'member',
        belt_rank: 'white',
        stripes: 0,
        membershipTiers: {} as Record<string, string>, // membership id -> membership_type_id
        membershipStatuses: {} as Record<string, string>, // membership id -> status
    });

    // Create member modal (full profile flow lives in components/admin/CreateMemberModal)
    const [showCreateModal, setShowCreateModal] = useState(false);

    // Delete member state
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [deletingMember, setDeletingMember] = useState<Member | null>(null);
    const [deleteLoading, setDeleteLoading] = useState(false);

    // Payment reminder state
    const [sendingReminderId, setSendingReminderId] = useState<string | null>(null);



    useEffect(() => {
        fetchData();
    }, []);

    useEffect(() => {
        filterMembers();
    }, [members, search, roleFilter, beltFilter, locationFilter, membershipTypeFilter, membershipStatusFilter]);

    const fetchData = async () => {
        try {
            const [profilesRes, membershipsRes, locationsRes, typesRes, waitlistRes] = await Promise.all([
                adminFetch('profiles', {
                    order: [{ column: 'created_at', ascending: false }],
                }),
                adminFetch('memberships', {
                    select: '*, location:locations(name), membership_type:membership_types(name, price)',
                }),
                adminFetch<Location>('locations', {
                    filters: [{ column: 'is_active', value: true }],
                    order: [{ column: 'name' }],
                }),
                adminFetch<MembershipType>('membership_types', {
                    filters: [{ column: 'is_active', value: true }],
                    order: [{ column: 'name' }],
                }),
                adminFetch('waitlist', {
                    select: 'user_id',
                }),
            ]);

            if (profilesRes.error) throw new Error(profilesRes.error);

            const profiles = profilesRes.data || [];
            const memberships = membershipsRes.data || [];

            const waitlistUserIds = new Set((waitlistRes.data || []).map((w: any) => w.user_id));

            // Guardian lookup: children carry a generated dummy email, so anywhere
            // a child's contact is shown we use the guardian's details instead.
            const profileById: Record<string, any> = {};
            profiles.forEach((p: any) => { profileById[p.id] = p; });
            const childrenByGuardianId: Record<string, any[]> = {};
            profiles.forEach((p: any) => {
                if (p.parent_guardian_id) (childrenByGuardianId[p.parent_guardian_id] ||= []).push(p);
            });

            // Active / payment due / former / not a member, for everyone at once
            // (guardians follow their children, so it needs the whole club)
            const categories = categoriseClub(profiles as any[], memberships as any[]);

            // Attach memberships, guardian details, children and waitlist status
            const membersWithData = profiles.map((profile: any) => {
                const guardian = profile.parent_guardian_id ? profileById[profile.parent_guardian_id] : undefined;
                const guardianEmail = guardian?.email && !isChildDummyEmail(guardian.email) ? guardian.email : undefined;
                return {
                    ...profile,
                    memberships: memberships.filter((m: any) => m.user_id === profile.user_id),
                    category: categories.get(profile.user_id)!,
                    guardian_email: guardianEmail,
                    guardian_name: guardian ? `${guardian.first_name || ''} ${guardian.last_name || ''}`.trim() : undefined,
                    guardian_phone: guardian?.phone || undefined,
                    guardian_user_id: guardian?.user_id,
                    children: (childrenByGuardianId[profile.id] || []).map((c: any) => ({
                        id: c.id, user_id: c.user_id, first_name: c.first_name, last_name: c.last_name,
                    })),
                    isOnWaitlist: waitlistUserIds.has(profile.user_id),
                };
            });

            setMembers(membersWithData);
            setLocations(locationsRes.data || []);
            setMembershipTypes(typesRes.data || []);
        } catch (err) {
            console.error('Error fetching data:', err);
            setError('Failed to load data');
        } finally {
            setLoading(false);
        }
    };

    const filterMembers = () => {
        let filtered = [...members];

        // Search filter
        if (search) {
            const searchLower = search.toLowerCase();
            filtered = filtered.filter(m =>
                m.first_name?.toLowerCase().includes(searchLower) ||
                m.last_name?.toLowerCase().includes(searchLower) ||
                m.email?.toLowerCase().includes(searchLower) ||
                m.phone?.includes(search)
            );
        }

        // Role filter
        if (roleFilter !== 'all') {
            filtered = filtered.filter(m => m.role === roleFilter);
        }

        // Belt filter
        if (beltFilter !== 'all') {
            filtered = filtered.filter(m => m.belt_rank === beltFilter);
        }

        // Location and plan filters look at the membership that counts for the
        // person: the live one, or for a former member the one that ended.
        const membershipsThatCount = (m: Member) =>
            (m.memberships || []).filter((mem: any) =>
                mem.status === 'active' || mem.status === 'pending' ||
                (m.category.category === 'former' && isEndedStatus(mem.status))
            );

        // Location filter
        if (locationFilter !== 'all') {
            filtered = filtered.filter(m =>
                membershipsThatCount(m).some((mem: any) => mem.location_id === locationFilter)
            );
        }

        // Membership Type filter
        if (membershipTypeFilter !== 'all') {
            filtered = filtered.filter(m =>
                membershipsThatCount(m).some((mem: any) => mem.membership_type_id === membershipTypeFilter)
            );
        }

        // Snapshot before the status filter — feeds the stat cards
        setPreStatusMembers(filtered);

        // Membership Status filter
        const cat = (m: Member) => m.category.category;
        switch (membershipStatusFilter) {
            case 'current':
                // A search looks through everyone, so a former member can still be found by name
                if (!search) filtered = filtered.filter(m => cat(m) !== 'former');
                break;
            case 'has-active':
                filtered = filtered.filter(m => cat(m) === 'active');
                break;
            case 'pending-payment':
                filtered = filtered.filter(m => cat(m) === 'payment_due');
                break;
            case 'payment-failed':
                filtered = filtered.filter(m => m.category.paymentDue === 'payment_failed');
                break;
            case 'signup-incomplete':
                filtered = filtered.filter(m => m.category.paymentDue === 'signup_incomplete');
                break;
            case 'former':
                // Most recent leavers first
                filtered = filtered
                    .filter(m => cat(m) === 'former')
                    .sort((a, b) => (b.category.endedOn || '').localeCompare(a.category.endedOn || ''));
                break;
            case 'no-membership':
                filtered = filtered.filter(m => cat(m) === 'not_member');
                break;
            case 'no-active':
                filtered = filtered.filter(m => cat(m) !== 'active');
                break;
            case 'waitlist-only':
                filtered = filtered.filter(m => (m as any).isOnWaitlist && cat(m) !== 'active');
                break;
            case 'all':
                break;
        }

        setFilteredMembers(filtered);
    };

    const openEditModal = (member: Member) => {
        setEditingMember(member);
        setFormData({
            firstName: member.first_name || '',
            lastName: member.last_name || '',
            email: member.email || '',
            phone: member.phone || '',
            dateOfBirth: member.date_of_birth ? member.date_of_birth.slice(0, 10) : '',
            gender: member.gender || '',
            address: member.address || '',
            city: member.city || '',
            postcode: member.postcode || '',
            emergencyName: member.emergency_contact_name || '',
            emergencyPhone: member.emergency_contact_phone || '',
            medicalInfo: member.medical_info || '',
            waiverAccepted: !!member.waiver_accepted,
            bestPracticeAccepted: !!member.best_practice_accepted,
            guardianProfileId: member.parent_guardian_id || '',
            role: member.role || 'member',
            belt_rank: member.belt_rank || 'white',
            stripes: member.stripes || 0,
            membershipTiers: Object.fromEntries(
                (member.memberships || []).map((m: any) => [m.id, m.membership_type_id || ''])
            ),
            membershipStatuses: Object.fromEntries(
                (member.memberships || []).map((m: any) => [m.id, m.status || 'active'])
            ),
        });
        setShowModal(true);
        setError('');
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingMember) return;

        setError('');
        setSuccess('');

        try {
            // Only send memberships whose tier and/or status actually changed
            const membershipUpdates = (editingMember.memberships || []).flatMap((m: any) => {
                const typeId = formData.membershipTiers[m.id] || '';
                const status = formData.membershipStatuses[m.id] || '';
                const tierChanged = !!typeId && typeId !== (m.membership_type_id || '');
                const statusChanged = !!status && status !== m.status;
                if (!tierChanged && !statusChanged) return [];
                return [{
                    id: m.id,
                    ...(tierChanged ? { membership_type_id: typeId } : {}),
                    ...(statusChanged ? { status } : {}),
                }];
            });

            const response = await fetch('/api/admin/update-member', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: editingMember.user_id,
                    profile: {
                        first_name: formData.firstName.trim(),
                        last_name: formData.lastName.trim(),
                        email: formData.email.trim(),
                        phone: formData.phone.trim(),
                        ...(formData.dateOfBirth ? { date_of_birth: formData.dateOfBirth } : {}),
                        gender: formData.gender || null,
                        address: formData.address.trim(),
                        city: formData.city.trim(),
                        postcode: formData.postcode.trim(),
                        emergency_contact_name: formData.emergencyName.trim(),
                        emergency_contact_phone: formData.emergencyPhone.trim(),
                        medical_info: formData.medicalInfo.trim() || null,
                        waiver_accepted: formData.waiverAccepted,
                        best_practice_accepted: formData.bestPracticeAccepted,
                        ...(editingMember.is_child ? { parent_guardian_id: formData.guardianProfileId || null } : {}),
                        role: formData.role,
                        belt_rank: formData.belt_rank,
                        stripes: formData.stripes,
                    },
                    membershipUpdates,
                }),
            });

            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Failed to update member');
            // Stripe outcomes for any status change (e.g. "subscription cancelled")
            const stripeNotes: string[] = Array.isArray(result.notes) ? result.notes : [];

            // Handle instructor record creation/management
            if (formData.role === 'instructor' && editingMember.role !== 'instructor') {
                // Check if instructor record already exists
                const { data: existingInstructor } = await adminFetchOne('instructors', {
                    select: 'id',
                    filters: [{ column: 'user_id', value: editingMember.user_id }],
                });

                if (!existingInstructor) {
                    // Create new instructor record
                    await adminInsert('instructors', {
                        user_id: editingMember.user_id,
                        is_active: true,
                    });
                } else {
                    // Reactivate existing instructor record
                    await adminUpdate('instructors', { is_active: true }, [
                        { column: 'user_id', value: editingMember.user_id },
                    ]);
                }
            } else if (formData.role !== 'instructor' && editingMember.role === 'instructor') {
                // Deactivate instructor record when role changed from instructor
                await adminUpdate('instructors', { is_active: false }, [
                    { column: 'user_id', value: editingMember.user_id },
                ]);
            }

            // Also record belt progression if belt changed
            if (formData.belt_rank !== editingMember.belt_rank || formData.stripes !== editingMember.stripes) {
                await adminInsert('belt_progression', {
                    user_id: editingMember.user_id,
                    belt_rank: formData.belt_rank,
                    stripes: formData.stripes,
                    awarded_by: '__CURRENT_USER__',
                    awarded_date: new Date().toISOString().split('T')[0],
                });
            }

            setSuccess(`${editingMember.first_name}'s profile updated successfully!${stripeNotes.length ? ' ' + stripeNotes.join(' ') : ''}`);
            setShowModal(false);
            fetchData();
        } catch (err: any) {
            setError(err.message || 'Failed to update member');
        }
    };

    const handleDeleteMember = async () => {
        if (!deletingMember) return;

        setDeleteLoading(true);
        setError('');

        try {
            const response = await fetch(`/api/admin/members?userId=${deletingMember.user_id}`, {
                method: 'DELETE',
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Failed to delete member');
            }

            const stripeNote = data.stripeCancelled > 0
                ? ` ${data.stripeCancelled} Stripe subscription${data.stripeCancelled === 1 ? '' : 's'} cancelled — no further charges.`
                : data.stripeWarning
                    ? ' Could not check Stripe for subscriptions — run Billing check on the Memberships page.'
                    : '';
            setSuccess(`${deletingMember.first_name} ${deletingMember.last_name} has been deleted.${stripeNote}`);
            setShowDeleteModal(false);
            setDeletingMember(null);
            fetchData();
        } catch (err: any) {
            setError(err.message || 'Failed to delete member');
        } finally {
            setDeleteLoading(false);
        }
    };

    const getRoleBadgeClass = (role: string) => {
        switch (role) {
            case 'admin': return 'badge-red';
            case 'instructor': return 'badge-gold';
            case 'professor': return 'badge-blue';
            default: return 'badge-gray';
        }
    };

    const sendPaymentReminder = async (member: Member) => {
        setSendingReminderId(member.id);
        setError('');
        setSuccess('');

        try {
            const response = await fetch('/api/admin/send-payment-reminder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: member.user_id,
                    // Children can't receive mail — the reminder goes to the guardian
                    email: member.is_child && member.guardian_email ? member.guardian_email : member.email,
                    firstName: member.first_name,
                    locationName: member.memberships?.[0]?.location?.name || 'your club',
                    membershipType: member.memberships?.find((m: any) => m.status === 'pending')?.membership_type?.name
                        || member.memberships?.[0]?.membership_type?.name
                        || undefined,
                }),
            });

            const data = await response.json();

            if (data.success) {
                setSuccess(`Payment reminder sent to ${member.first_name} ${member.last_name}`);
            } else {
                setError(data.error || 'Failed to send payment reminder');
            }
        } catch (err: any) {
            setError(err.message || 'Failed to send payment reminder');
        } finally {
            setSendingReminderId(null);
        }
    };

    // Check if member has active membership
    const hasActiveMembership = (member: Member) => member.category.category === 'active';

    // A "complete your payment" email only makes sense when a payment is due, or
    // for someone who registered and never chose a plan. Never for former
    // members, guardians or staff.
    const canSendPaymentReminder = (member: Member) =>
        member.category.category === 'payment_due' || member.category.reason === 'never_joined';

    // Category counts for the stat cards. The four categories are mutually
    // exclusive, so they always add up to the total. Computed over
    // preStatusMembers so the counts stay stable while the cards act as filters.
    const activeCount = preStatusMembers.filter(m => m.category.category === 'active').length;
    const paymentFailedCount = preStatusMembers.filter(m => m.category.paymentDue === 'payment_failed').length;
    const signupIncompleteCount = preStatusMembers.filter(m => m.category.paymentDue === 'signup_incomplete').length;
    const paymentDueCount = paymentFailedCount + signupIncompleteCount;
    const formerMembers = preStatusMembers.filter(m => m.category.category === 'former');
    const formerCount = formerMembers.length;
    const notMembers = preStatusMembers.filter(m => m.category.category === 'not_member');
    const notMemberCount = notMembers.length;

    // What each card means, in numbers
    const stripeActiveCount = preStatusMembers.filter(m =>
        m.memberships?.some((x: any) => x.status === 'active' && x.stripe_subscription_id)
    ).length;
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const leftRecentlyCount = formerMembers.filter(m => (m.category.endedOn || '') >= thirtyDaysAgo).length;
    const formerGuardianCount = formerMembers.filter(m => m.category.reason === 'guardian_of_former').length;
    const guardianOnlyCount = notMembers.filter(m => m.category.reason === 'guardian').length;
    const staffOnlyCount = notMembers.filter(m => m.category.reason === 'staff').length;
    const neverChoseCount = notMembers.filter(m => m.category.reason === 'never_joined').length;

    // Former members a search has pulled into the default (current) view
    const formerInResults = membershipStatusFilter === 'current'
        ? filteredMembers.filter(m => m.category.category === 'former').length
        : 0;

    // One-line membership status per row: makes "who is actually a live (and
    // paying) member" obvious and spells out why someone is not one.
    type MembershipSummary = {
        state: 'active' | 'payment_failed' | 'signup_incomplete' | 'former' | 'none';
        heading: string;
        label: string;
        detail: string;
        tone: string;
        stripe: boolean;
        /** Amber follow-on, e.g. a cancellation that is already scheduled */
        note?: string;
    };
    const membershipSummary = (member: Member): MembershipSummary => {
        const ms: any[] = member.memberships || [];
        const { category, reason, paymentDue, endedOn } = member.category;
        const describe = (m: any) => {
            const name = m.membership_type?.name || 'no plan set';
            const price = m.membership_type?.price;
            const priceText = typeof price === 'number' ? (price > 0 ? ` £${price}/mo` : ' (free)') : '';
            const loc = ms.length > 1 && m.location?.name ? ` @ ${m.location.name}` : '';
            return `${name}${priceText}${loc}`;
        };
        const ended = ms
            .filter(m => isEndedStatus(m.status))
            .sort((a, b) => (b.end_date || '').localeCompare(a.end_date || ''));

        if (category === 'active') {
            const active = ms.filter(m => m.status === 'active');
            const stripe = active.some(m => m.stripe_subscription_id);
            // Renewal already stopped on every live membership: they are on their way out
            const leaving = active.length > 0 && active.every(m => m.end_date);
            const lastDay = leaving ? active.map(m => m.end_date as string).sort().pop() : null;
            return {
                state: 'active', heading: 'Active', tone: 'var(--color-green)', stripe,
                label: active.map(describe).join(' · '),
                detail: stripe
                    ? 'Live membership — paid via an active Stripe subscription'
                    : 'Live membership — free plan or activated manually (no Stripe subscription)',
                note: lastDay ? `leaving — membership ends ${formatDay(lastDay)}` : undefined,
            };
        }

        if (category === 'payment_due') {
            const pending = ms.filter(m => m.status === 'pending');
            return paymentDue === 'payment_failed'
                ? {
                    state: 'payment_failed', heading: PAYMENT_DUE_LABEL.payment_failed, tone: 'var(--color-red)', stripe: false,
                    label: pending.map(describe).join(' · '),
                    detail: 'Was paying by Stripe subscription and the latest payment did not go through. Stripe retries the card automatically.',
                }
                : {
                    state: 'signup_incomplete', heading: PAYMENT_DUE_LABEL.signup_incomplete, tone: '#B45309', stripe: false,
                    label: pending.map(describe).join(' · '),
                    detail: 'Chose this plan but never completed the payment — not a live member until they pay',
                };
        }

        if (category === 'former') {
            const when = endedOn ? `ended ${formatDay(endedOn)}` : 'end date not recorded';
            return reason === 'guardian_of_former'
                ? {
                    state: 'former', heading: 'Former member', tone: 'var(--text-secondary)', stripe: false,
                    label: `guardian — their children have left${endedOn ? ` (last one ${formatDay(endedOn)})` : ''}`,
                    detail: 'No membership of their own, and every child of theirs who joined has since left. Records are kept.',
                }
                : {
                    state: 'former', heading: 'Former member', tone: 'var(--text-secondary)', stripe: false,
                    label: `${ended[0] ? describe(ended[0]) : 'membership'} · ${when}`,
                    detail: 'Membership has ended. Their profile, grades and attendance history are kept.',
                };
        }

        const why = reason === 'guardian'
            ? 'guardian — manages children, no membership of their own'
            : reason === 'staff'
                ? `${member.role} account — no membership of their own`
                : 'registered, never chose a plan';
        const ownEnded = ended.length > 0
            ? ` · own membership ended${endedOn ? ` ${formatDay(endedOn)}` : ''}`
            : '';
        return {
            state: 'none', heading: 'Not a member', tone: 'var(--text-tertiary)', stripe: false,
            label: `${why}${ownEnded}`,
            detail: ended.length > 0
                ? 'No live membership of their own. Still listed as current because of their role at the club.'
                : 'No membership record exists for this profile',
        };
    };

    // Clicking a stat card applies its status filter; clicking again goes back to the default view
    const toggleStatusFilter = (value: StatusFilter) =>
        setMembershipStatusFilter(prev => (prev === value ? 'current' : value));

    const statCardStyle = (...values: StatusFilter[]): React.CSSProperties => ({
        cursor: 'pointer',
        border: values.includes(membershipStatusFilter) ? '2px solid var(--color-gold)' : '2px solid transparent',
    });

    const statLinkStyle = (value: StatusFilter): React.CSSProperties => ({
        background: 'none',
        border: 'none',
        padding: 0,
        font: 'inherit',
        color: membershipStatusFilter === value ? 'var(--text-primary)' : 'inherit',
        fontWeight: membershipStatusFilter === value ? 700 : 'inherit',
        textDecoration: 'underline',
        cursor: 'pointer',
    });

    const statDescStyle: React.CSSProperties = {
        fontSize: 'var(--text-xs)',
        color: 'var(--text-tertiary)',
        margin: 'var(--space-1) 0 0',
        lineHeight: 1.4,
    };

    const downloadCSV = () => {
        const headers = [
            'First Name',
            'Last Name',
            'Email',
            'Phone',
            'Role',
            'Belt Rank',
            'Stripes',
            'Gender',
            'Date of Birth',
            'City',
            'Postcode',
            'Is Child',
            'Guardian Email',
            'Emergency Contact',
            'Emergency Phone',
            'Joined Date',
            'Locations',
            'Membership Types',
            'Category',
            'Membership Ended'
        ];

        const rows = filteredMembers.map(m => [
            m.first_name || '',
            m.last_name || '',
            (m.is_child && m.guardian_email) ? m.guardian_email : (m.email || ''),
            m.phone || '',
            m.role || 'member',
            m.belt_rank || 'white',
            m.stripes || 0,
            m.gender || '',
            m.date_of_birth || '',
            m.city || '',
            m.postcode || '',
            m.is_child ? 'Yes' : 'No',
            m.guardian_email || '',
            m.emergency_contact_name || '',
            m.emergency_contact_phone || '',
            new Date(m.created_at).toLocaleDateString('en-GB'),
            m.memberships?.map((mem: any) => mem.location?.name).filter(Boolean).join('; ') || '',
            m.memberships?.map((mem: any) => mem.membership_type?.name).filter(Boolean).join('; ') || '',
            m.category.paymentDue ? PAYMENT_DUE_LABEL[m.category.paymentDue] : CATEGORY_LABEL[m.category.category],
            m.category.category === 'former' ? (m.category.endedOn || '') : ''
        ]);

        const csvContent = [
            headers.join(','),
            ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        ].join('\n');

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `members_${new Date().toISOString().split('T')[0]}.csv`;
        link.click();
    };

    if (loading) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-12)' }}>
                <div className="loading-spinner" />
            </div>
        );
    }

    return (
        <div>
            <div className="dashboard-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 'var(--space-4)' }}>
                <div>
                    <h1 className="dashboard-title">Members</h1>
                    <p className="dashboard-subtitle">
                        {plural(members.filter(hasActiveMembership).length, 'active member')} · {plural(members.filter(m => m.category.category === 'former').length, 'former member')} · {plural(members.length, 'profile')} in total
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                    <button
                        onClick={downloadCSV}
                        className="btn btn-outline"
                        style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}
                        title="Download CSV"
                    >
                        <Download size={18} />
                        Export CSV
                    </button>
                    <button
                        onClick={() => setShowCreateModal(true)}
                        className="btn btn-primary"
                        style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}
                    >
                        <Plus size={18} />
                        Add Member
                    </button>
                </div>
            </div>

            {error && (
                <div className="alert alert-error" style={{ marginBottom: 'var(--space-4)' }}>
                    <AlertCircle size={18} />
                    {error}
                </div>
            )}

            {success && (
                <div className="alert alert-success" style={{ marginBottom: 'var(--space-4)' }}>
                    <CheckCircle size={18} />
                    {success}
                </div>
            )}

            {/* Filters */}
            <div className="card" style={{ marginBottom: 'var(--space-6)' }}>
                <div className="card-body" style={{ display: 'flex', gap: 'var(--space-4)', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div className="form-group" style={{ flex: '1', minWidth: '200px', marginBottom: 0 }}>
                        <label className="form-label">Search</label>
                        <div style={{ position: 'relative' }}>
                            <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
                            <input
                                type="text"
                                className="form-input"
                                placeholder="Search by name, email, or phone..."
                                style={{ paddingLeft: '40px' }}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </div>
                    </div>

                    <div className="form-group" style={{ minWidth: '150px', marginBottom: 0 }}>
                        <label className="form-label">Role</label>
                        <select
                            className="form-input"
                            value={roleFilter}
                            onChange={(e) => setRoleFilter(e.target.value)}
                        >
                            <option value="all">All Roles</option>
                            {ROLES.map(role => (
                                <option key={role} value={role}>{role.charAt(0).toUpperCase() + role.slice(1)}</option>
                            ))}
                        </select>
                    </div>

                    <div className="form-group" style={{ minWidth: '150px', marginBottom: 0 }}>
                        <label className="form-label">Belt</label>
                        <select
                            className="form-input"
                            value={beltFilter}
                            onChange={(e) => setBeltFilter(e.target.value)}
                        >
                            <option value="all">All Ranks</option>
                            {(schemas.length > 0
                                ? schemas.flatMap(s => s.rank_levels).filter((l, i, arr) => arr.findIndex(x => x.name === l.name) === i)
                                : [{ name: 'White' }, { name: 'Blue' }, { name: 'Purple' }, { name: 'Brown' }, { name: 'Black' }]
                            ).map(level => (
                                <option key={level.name} value={level.name.toLowerCase().replace(/\//g, '-')}>
                                    {level.name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="form-group" style={{ minWidth: '150px', marginBottom: 0 }}>
                        <label className="form-label">Location</label>
                        <select
                            className="form-input"
                            value={locationFilter}
                            onChange={(e) => setLocationFilter(e.target.value)}
                        >
                            <option value="all">All Locations</option>
                            {locations.map(loc => (
                                <option key={loc.id} value={loc.id}>{loc.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="form-group" style={{ minWidth: '150px', marginBottom: 0 }}>
                        <label className="form-label">Membership</label>
                        <select
                            className="form-input"
                            value={membershipTypeFilter}
                            onChange={(e) => setMembershipTypeFilter(e.target.value)}
                        >
                            <option value="all">All Types</option>
                            {membershipTypes.map(type => (
                                <option key={type.id} value={type.id}>{type.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="form-group" style={{ minWidth: '150px', marginBottom: 0 }}>
                        <label className="form-label">Status</label>
                        <select
                            className="form-input"
                            value={membershipStatusFilter}
                            onChange={(e) => setMembershipStatusFilter(e.target.value as StatusFilter)}
                        >
                            <option value="current">Current — everyone except former members</option>
                            <option value="has-active">Active — live membership (paid or free)</option>
                            <option value="pending-payment">Payment due — all</option>
                            <option value="payment-failed">Payment due — payment failed</option>
                            <option value="signup-incomplete">Payment due — sign-up not completed</option>
                            <option value="former">Former members — membership ended</option>
                            <option value="no-membership">Not members — guardians, staff, never joined</option>
                            <option value="no-active">Anyone without a live membership</option>
                            <option value="waitlist-only">Waitlist only (no live membership)</option>
                            <option value="all">Everyone, including former members</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Stats Row — the four categories; they add up to everyone (click a card to filter the list) */}
            <div className="stats-grid" style={{ marginBottom: 'var(--space-4)' }}>
                <div
                    className="stat-card glass-card"
                    onClick={() => toggleStatusFilter('has-active')}
                    style={statCardStyle('has-active')}
                    title="Click to show only active members"
                >
                    <p className="stat-label">Active Members</p>
                    <p className="stat-value" style={{ color: 'var(--color-green)' }}>{activeCount}</p>
                    <p style={statDescStyle}>
                        Live membership — {stripeActiveCount} paying via a Stripe subscription, {Math.max(0, activeCount - stripeActiveCount)} on a free or manually activated plan
                    </p>
                </div>
                <div
                    className="stat-card glass-card"
                    onClick={() => toggleStatusFilter('pending-payment')}
                    style={statCardStyle('pending-payment', 'payment-failed', 'signup-incomplete')}
                    title="Click to show everyone with a payment due"
                >
                    <p className="stat-label">Payment Due</p>
                    <p className="stat-value" style={{ color: '#F59E0B' }}>{paymentDueCount}</p>
                    <p style={statDescStyle}>
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); toggleStatusFilter('payment-failed'); }}
                            style={statLinkStyle('payment-failed')}
                            title="Was paying by Stripe subscription; the latest payment did not go through"
                        >
                            {paymentFailedCount} payment failed
                        </button>
                        {' · '}
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); toggleStatusFilter('signup-incomplete'); }}
                            style={statLinkStyle('signup-incomplete')}
                            title="Chose a plan and never completed the payment"
                        >
                            {signupIncompleteCount} sign-up not completed
                        </button>
                        <br />
                        The people to chase — use the reminder button on their row
                    </p>
                </div>
                <div
                    className="stat-card glass-card"
                    onClick={() => toggleStatusFilter('former')}
                    style={statCardStyle('former')}
                    title="Click to show former members"
                >
                    <p className="stat-label">Former Members</p>
                    <p className="stat-value" style={{ color: 'var(--text-secondary)' }}>{formerCount}</p>
                    <p style={statDescStyle}>
                        Membership cancelled or ended{formerGuardianCount > 0 ? ` (${formerGuardianCount} ${formerGuardianCount === 1 ? 'is a guardian' : 'are guardians'} whose children left)` : ''} — {leftRecentlyCount} in the last 30 days. Kept out of the list below until you click here; their records stay.
                    </p>
                </div>
                <div
                    className="stat-card glass-card"
                    onClick={() => toggleStatusFilter('no-membership')}
                    style={statCardStyle('no-membership')}
                    title="Click to show people who are not members"
                >
                    <p className="stat-label">Not Members</p>
                    <p className="stat-value" style={{ color: 'var(--text-tertiary)' }}>{notMemberCount}</p>
                    <p style={statDescStyle}>
                        No membership of their own — {guardianOnlyCount} guardian{guardianOnlyCount === 1 ? '' : 's'} · {staffOnlyCount} staff · {neverChoseCount} never chose a plan
                    </p>
                </div>
            </div>

            {/* Secondary stats */}
            <div className="stats-grid" style={{ marginBottom: 'var(--space-6)' }}>
                <div className="stat-card glass-card">
                    <p className="stat-label">Child Members</p>
                    <p className="stat-value">{filteredMembers.filter(m => m.is_child).length}</p>
                </div>
                <div className="stat-card glass-card">
                    <p className="stat-label">Admins</p>
                    <p className="stat-value">{filteredMembers.filter(m => m.role === 'admin').length}</p>
                </div>
                <div className="stat-card glass-card">
                    <p className="stat-label">Instructors</p>
                    <p className="stat-value">{filteredMembers.filter(m => m.role === 'instructor').length}</p>
                </div>
            </div>

            {/* What the list below is showing */}
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', margin: '0 0 var(--space-3)', display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', alignItems: 'center' }}>
                <span>
                    Showing <strong style={{ color: 'var(--text-primary)' }}>{filteredMembers.length}</strong>
                    {' — '}
                    {membershipStatusFilter === 'current' && search
                        ? `everyone matching your search${formerInResults > 0 ? `, including ${formerInResults} former member${formerInResults === 1 ? '' : 's'}` : ''}`
                        : STATUS_FILTER_LABEL[membershipStatusFilter]}
                </span>
                {membershipStatusFilter !== 'current' && (
                    <button
                        type="button"
                        onClick={() => setMembershipStatusFilter('current')}
                        style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'var(--color-gold-text)', fontWeight: 600, cursor: 'pointer' }}
                    >
                        Back to current people
                    </button>
                )}
                {membershipStatusFilter === 'current' && !search && formerCount > 0 && (
                    <button
                        type="button"
                        onClick={() => setMembershipStatusFilter('former')}
                        style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'var(--color-gold-text)', fontWeight: 600, cursor: 'pointer' }}
                    >
                        Show the {formerCount} former member{formerCount === 1 ? '' : 's'}
                    </button>
                )}
            </p>

            {/* Members List */}
            <div className="card">
                <div className="card-body" style={{ padding: 0 }}>
                    {filteredMembers.length === 0 ? (
                        members.length === 0 ? (
                            <EmptyState
                                icon={Users}
                                title="No members yet"
                                description="Share your registration link with your community to get your first member signed up."
                                actionLabel="Share Registration Link"
                                actionHref="/admin/invite"
                            />
                        ) : (
                            <div style={{ textAlign: 'center', padding: 'var(--space-8)' }}>
                                <User size={48} color="var(--text-tertiary)" style={{ margin: '0 auto var(--space-4)' }} />
                                <p style={{ color: 'var(--text-secondary)' }}>No members found matching your criteria.</p>
                            </div>
                        )
                    ) : (
                        <div>
                            {filteredMembers.map((member, index) => (
                                <div
                                    key={member.id}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 'var(--space-4)',
                                        padding: 'var(--space-4)',
                                        borderBottom: index < filteredMembers.length - 1 ? '1px solid var(--border-light)' : 'none',
                                    }}
                                >
                                    {/* Avatar — click to view full size */}
                                    <Avatar
                                        src={member.profile_image_url}
                                        firstName={member.first_name}
                                        lastName={member.last_name}
                                        size="md"
                                        onClick={member.profile_image_url
                                            ? () => setLightbox({ src: member.profile_image_url!, alt: `${member.first_name} ${member.last_name}` })
                                            : undefined}
                                    />

                                    {/* Info */}
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                                            <span style={{ fontWeight: '600' }}>
                                                {member.first_name} {member.last_name}
                                            </span>
                                            <span className={`badge ${getRoleBadgeClass(member.role)}`}>
                                                {member.role || 'member'}
                                            </span>
                                            <span className={`badge badge-belt-${member.belt_rank || 'white'}`}>
                                                {(member.belt_rank || 'white').charAt(0).toUpperCase() + (member.belt_rank || 'white').slice(1)}
                                            </span>
                                            {member.is_child && (
                                                <span className="badge badge-gold">Child</span>
                                            )}
                                            {/* Location badges */}
                                            {member.memberships?.map((m: any) => m.location?.name).filter(Boolean).map((locName: string, idx: number) => (
                                                <span
                                                    key={idx}
                                                    className="badge"
                                                    style={{
                                                        background: 'rgba(212, 175, 55, 0.15)',
                                                        color: 'var(--color-gold)',
                                                        border: '1px solid var(--color-gold)',
                                                    }}
                                                >
                                                    <MapPin size={10} style={{ marginRight: '3px' }} />
                                                    {locName}
                                                </span>
                                            ))}
                                        </div>
                                        {/* Membership status — the thing admins actually need to see at a glance */}
                                        {(() => {
                                            const s = membershipSummary(member);
                                            const Icon = s.state === 'active' ? CheckCircle
                                                : s.state === 'payment_failed' ? AlertCircle
                                                    : s.state === 'signup_incomplete' ? Clock
                                                        : s.state === 'former' ? UserMinus
                                                            : XCircle;
                                            return (
                                                <p
                                                    title={s.detail}
                                                    style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', display: 'flex', alignItems: 'center', gap: 'var(--space-1)', flexWrap: 'wrap', color: s.tone }}
                                                >
                                                    <Icon size={12} />
                                                    <span style={{ fontWeight: 600 }}>{s.heading}</span>
                                                    <span style={{ color: 'var(--text-secondary)' }}>· {s.label}</span>
                                                    {s.stripe && (
                                                        <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '999px', background: 'rgba(16,185,129,0.12)', color: 'var(--color-green)', border: '1px solid rgba(16,185,129,0.35)' }}>
                                                            Stripe subscription
                                                        </span>
                                                    )}
                                                    {s.note && (
                                                        <span style={{ color: '#B45309', fontWeight: 600 }}>· {s.note}</span>
                                                    )}
                                                </p>
                                            );
                                        })()}
                                        {/* Guardian link for children / children list for guardians */}
                                        {member.is_child && (
                                            <p style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', display: 'flex', alignItems: 'center', gap: 'var(--space-1)', flexWrap: 'wrap' }}>
                                                <Shield size={12} />
                                                <span>Guardian: <strong style={{ color: 'var(--text-secondary)' }}>{member.guardian_name || 'not linked'}</strong></span>
                                                {member.guardian_email && <span>· {member.guardian_email}</span>}
                                                {member.parent_guardian_id && members.some(m => m.id === member.parent_guardian_id) && (
                                                    <button
                                                        type="button"
                                                        onClick={() => { const g = members.find(m => m.id === member.parent_guardian_id); if (g) { setViewingMember(g); setShowDetailsModal(true); } }}
                                                        style={{ background: 'none', border: 'none', color: 'var(--color-gold)', cursor: 'pointer', padding: 0, fontSize: 'inherit' }}
                                                    >
                                                        View guardian
                                                    </button>
                                                )}
                                            </p>
                                        )}
                                        {!member.is_child && !!member.children?.length && (
                                            <p style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', display: 'flex', alignItems: 'center', gap: 'var(--space-1)', flexWrap: 'wrap' }}>
                                                <Users size={12} />
                                                <span>Guardian of: {member.children.map(c => `${c.first_name} ${c.last_name}`).join(', ')}</span>
                                            </p>
                                        )}
                                    </div>

                                    {/* Joined Date */}
                                    <div style={{ textAlign: 'right', fontSize: 'var(--text-sm)', color: 'var(--text-tertiary)', display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                                        <Calendar size={14} />
                                        {new Date(member.created_at).toLocaleDateString('en-GB')}
                                    </div>

                                    {/* View Details Button */}
                                    <button
                                        onClick={() => {
                                            setViewingMember(member);
                                            setShowDetailsModal(true);
                                        }}
                                        className="btn btn-ghost btn-sm"
                                        title="View Details"
                                    >
                                        <Info size={18} />
                                    </button>

                                    {/* View Attendance Button */}
                                    <button
                                        onClick={() => {
                                            setAttendanceMember(member);
                                            setShowAttendanceModal(true);
                                        }}
                                        className="btn btn-ghost btn-sm"
                                        title="View Attendance"
                                    >
                                        <ClipboardList size={18} />
                                    </button>

                                    {/* Edit Button */}
                                    <button
                                        onClick={() => openEditModal(member)}
                                        className="btn btn-ghost btn-sm"
                                        title="Edit Member"
                                    >
                                        <Edit size={18} />
                                    </button>

                                    {/* Payment reminder — only for a payment that is due, or someone who
                                        registered and never chose a plan. Not former members, guardians or staff. */}
                                    {canSendPaymentReminder(member) && (
                                        <button
                                            onClick={() => sendPaymentReminder(member)}
                                            disabled={sendingReminderId === member.id}
                                            className="btn btn-ghost btn-sm"
                                            style={{ color: 'var(--color-gold)' }}
                                            title="Send Payment Reminder Email"
                                        >
                                            {sendingReminderId === member.id ? (
                                                <Loader2 size={18} className="animate-spin" />
                                            ) : (
                                                <Send size={18} />
                                            )}
                                        </button>
                                    )}

                                    {/* Delete Button */}
                                    <button
                                        onClick={() => {
                                            setError('');
                                            setDeletingMember(member);
                                            setShowDeleteModal(true);
                                        }}
                                        className="btn btn-ghost btn-sm"
                                        style={{ color: 'var(--color-red)' }}
                                        title="Delete Member"
                                    >
                                        <Trash2 size={18} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Edit Modal */}
            {showModal && editingMember && (
                <ModalPortal>
                <div className="modal-overlay" onClick={() => setShowModal(false)}>
                    <div className="modal" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">
                                Edit Member: {editingMember.first_name} {editingMember.last_name}
                            </h2>
                        </div>

                        <form onSubmit={handleSubmit}>
                            <div className="modal-body">
                                <div style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 'var(--space-4)',
                                    marginBottom: 'var(--space-6)',
                                    padding: 'var(--space-4)',
                                    background: 'var(--bg-secondary)',
                                    borderRadius: 'var(--radius-lg)',
                                }}>
                                    {/* Photo: view full size, upload, or take one now */}
                                    <MemberPhotoEditor
                                        userId={editingMember.user_id}
                                        currentUrl={editingMember.profile_image_url}
                                        firstName={editingMember.first_name}
                                        lastName={editingMember.last_name}
                                        size="lg"
                                        onUpdated={(url) => {
                                            setEditingMember({ ...editingMember, profile_image_url: url });
                                            setMembers(prev => prev.map(m => (m.id === editingMember.id ? { ...m, profile_image_url: url } : m)));
                                        }}
                                    />
                                    <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                                        <p style={{ fontWeight: '600', margin: 0 }}>
                                            {isChildDummyEmail(editingMember.email)
                                                ? (editingMember.guardian_email
                                                    ? <>{editingMember.guardian_email} <span style={{ fontWeight: 400, color: 'var(--text-tertiary)' }}>(guardian)</span></>
                                                    : <span style={{ color: 'var(--text-tertiary)' }}>No guardian email on file</span>)
                                                : editingMember.email}
                                        </p>
                                        <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', margin: 0 }}>
                                            Joined {new Date(editingMember.created_at).toLocaleDateString('en-GB')}
                                        </p>
                                    </div>
                                </div>

                                {/* Personal Details */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                                    <div className="form-group">
                                        <label className="form-label">First Name</label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            value={formData.firstName}
                                            onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                                            required
                                        />
                                    </div>
                                    <div className="form-group">
                                        <label className="form-label">Last Name</label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            value={formData.lastName}
                                            onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label className="form-label">
                                        <Mail size={16} style={{ marginRight: 'var(--space-1)' }} />
                                        Email
                                    </label>
                                    <input
                                        type="email"
                                        className="form-input"
                                        value={formData.email}
                                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                        required
                                    />
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginTop: 'var(--space-1)' }}>
                                        {editingMember.is_child
                                            ? 'Child account — updates the contact email on the profile only (their login is unaffected).'
                                            : 'Changing this also updates the email they log in with.'}
                                    </p>
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                                    <div className="form-group">
                                        <label className="form-label">
                                            <Phone size={16} style={{ marginRight: 'var(--space-1)' }} />
                                            Phone
                                        </label>
                                        <input
                                            type="tel"
                                            className="form-input"
                                            value={formData.phone}
                                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                        />
                                    </div>
                                    <div className="form-group">
                                        <label className="form-label">
                                            <Calendar size={16} style={{ marginRight: 'var(--space-1)' }} />
                                            Date of Birth
                                        </label>
                                        <input
                                            type="date"
                                            className="form-input"
                                            value={formData.dateOfBirth}
                                            onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })}
                                        />
                                    </div>
                                </div>

                                {/* Address & gender */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                                    <div className="form-group">
                                        <label className="form-label">Gender</label>
                                        <select
                                            className="form-input"
                                            value={formData.gender}
                                            onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                                        >
                                            <option value="">Not specified</option>
                                            <option value="male">Male</option>
                                            <option value="female">Female</option>
                                        </select>
                                    </div>
                                    <div className="form-group">
                                        <label className="form-label">
                                            <MapPin size={16} style={{ marginRight: 'var(--space-1)' }} />
                                            Address
                                        </label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            value={formData.address}
                                            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                                        />
                                    </div>
                                    <div className="form-group">
                                        <label className="form-label">City</label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            value={formData.city}
                                            onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                                        />
                                    </div>
                                    <div className="form-group">
                                        <label className="form-label">Postcode</label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            value={formData.postcode}
                                            onChange={(e) => setFormData({ ...formData, postcode: e.target.value })}
                                        />
                                    </div>
                                </div>

                                {/* Guardian (children only) */}
                                {editingMember.is_child && (
                                    <div className="form-group">
                                        <label className="form-label">
                                            <Users size={16} style={{ marginRight: 'var(--space-1)' }} />
                                            Guardian
                                        </label>
                                        <select
                                            className="form-input"
                                            value={formData.guardianProfileId}
                                            onChange={(e) => setFormData({ ...formData, guardianProfileId: e.target.value })}
                                        >
                                            <option value="">— No guardian linked —</option>
                                            {members
                                                .filter(m => !m.is_child && !isChildDummyEmail(m.email) && m.id !== editingMember.id)
                                                .sort((a, b) => `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`))
                                                .map(m => (
                                                    <option key={m.id} value={m.id}>
                                                        {m.first_name} {m.last_name} ({m.email})
                                                    </option>
                                                ))}
                                        </select>
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginTop: 'var(--space-1)' }}>
                                            The guardian manages this child from their dashboard and receives the child&apos;s club emails.
                                        </p>
                                    </div>
                                )}

                                {/* Emergency contact & medical */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                                    <div className="form-group">
                                        <label className="form-label">Emergency contact name</label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            value={formData.emergencyName}
                                            onChange={(e) => setFormData({ ...formData, emergencyName: e.target.value })}
                                        />
                                    </div>
                                    <div className="form-group">
                                        <label className="form-label">Emergency contact phone</label>
                                        <input
                                            type="tel"
                                            className="form-input"
                                            value={formData.emergencyPhone}
                                            onChange={(e) => setFormData({ ...formData, emergencyPhone: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label className="form-label">Medical information</label>
                                    <textarea
                                        className="form-input"
                                        rows={2}
                                        value={formData.medicalInfo}
                                        onChange={(e) => setFormData({ ...formData, medicalInfo: e.target.value })}
                                        placeholder="Allergies, conditions, injuries…"
                                    />
                                </div>

                                {/* Agreements */}
                                <div style={{ display: 'flex', gap: 'var(--space-4)', flexWrap: 'wrap', marginBottom: 'var(--space-4)' }}>
                                    <label className="form-checkbox">
                                        <input
                                            type="checkbox"
                                            checked={formData.waiverAccepted}
                                            onChange={(e) => setFormData({ ...formData, waiverAccepted: e.target.checked })}
                                        />
                                        <span>Waiver accepted</span>
                                    </label>
                                    <label className="form-checkbox">
                                        <input
                                            type="checkbox"
                                            checked={formData.bestPracticeAccepted}
                                            onChange={(e) => setFormData({ ...formData, bestPracticeAccepted: e.target.checked })}
                                        />
                                        <span>Etiquette / best practice accepted</span>
                                    </label>
                                </div>

                                <div className="form-group">
                                    <label className="form-label">
                                        <Shield size={16} style={{ marginRight: 'var(--space-1)' }} />
                                        Role
                                    </label>
                                    <select
                                        className="form-input"
                                        value={formData.role}
                                        onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                                    >
                                        {ROLES.map(role => (
                                            <option key={role} value={role}>
                                                {role.charAt(0).toUpperCase() + role.slice(1)}
                                            </option>
                                        ))}
                                    </select>
                                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-tertiary)', marginTop: 'var(--space-1)' }}>
                                        {formData.role === 'admin' && '⚠️ Admins have full access to all data and settings.'}
                                        {formData.role === 'instructor' && 'Instructors can manage classes and view attendance.'}
                                        {formData.role === 'member' && 'Standard member access.'}
                                    </p>
                                </div>

                                <div className="form-group">
                                    <label className="form-label">
                                        <Award size={16} style={{ marginRight: 'var(--space-1)' }} />
                                        Belt Rank
                                    </label>
                                    <select
                                        className="form-input"
                                        value={formData.belt_rank}
                                        onChange={(e) => setFormData({ ...formData, belt_rank: e.target.value })}
                                    >
                                        {(() => {
                                            const schema = getSchemaForMember(editingMember.is_child);
                                            return schema.rank_levels.map(level => (
                                                <option key={level.id} value={level.name.toLowerCase().replace(/\//g, '-')}>
                                                    {level.name}
                                                </option>
                                            ));
                                        })()}
                                    </select>
                                </div>

                                {(() => {
                                    // Stripes are schema-driven: adults and children resolve to
                                    // their own schema, and schemas without stripes (e.g. karate
                                    // grades presets have has_stripes=false) hide the selector
                                    // entirely instead of rendering a lone useless "0" button.
                                    const memberSchema = getSchemaForMember(editingMember.is_child);
                                    const maxStripes = memberSchema.has_stripes
                                        ? (memberSchema.max_stripes || (editingMember.is_child ? 12 : 4))
                                        : 0;
                                    if (maxStripes <= 0) return null;
                                    return (
                                        <div className="form-group">
                                            <label className="form-label">Stripes (0-{maxStripes})</label>
                                            <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                                                {Array.from({ length: maxStripes + 1 }, (_, i) => i).map((s) => (
                                                    <button
                                                        key={s}
                                                        type="button"
                                                        onClick={() => setFormData({ ...formData, stripes: s })}
                                                        style={{
                                                            width: '40px',
                                                            height: '40px',
                                                            borderRadius: 'var(--radius-md)',
                                                            border: formData.stripes === s ? '2px solid var(--color-gold)' : '1px solid var(--border-light)',
                                                            background: formData.stripes === s ? 'var(--bg-secondary)' : 'transparent',
                                                            cursor: 'pointer',
                                                            fontWeight: formData.stripes === s ? '600' : '400',
                                                        }}
                                                    >
                                                        {s}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })()}
                                {(formData.belt_rank !== editingMember.belt_rank || formData.stripes !== editingMember.stripes) && (
                                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-gold)', marginTop: 'var(--space-2)' }}>
                                        🎉 Belt change will be recorded in their progression history!
                                    </p>
                                )}

                                {/* Membership Tier */}
                                {(editingMember.memberships?.length || 0) > 0 && (
                                    <div className="form-group" style={{ marginTop: 'var(--space-2)' }}>
                                        <label className="form-label">
                                            <CreditCard size={16} style={{ marginRight: 'var(--space-1)' }} />
                                            Membership Tier
                                        </label>
                                        {editingMember.memberships!.map((m: any) => {
                                            const tierOptions = membershipTypes.filter(
                                                (mt: any) => !mt.location_id || mt.location_id === m.location_id
                                            );
                                            const currentId = formData.membershipTiers[m.id] || '';
                                            const hasCurrent = tierOptions.some((t: any) => t.id === currentId);
                                            return (
                                                <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-2)', flexWrap: 'wrap' }}>
                                                    <span style={{ fontSize: 'var(--text-sm)', minWidth: '140px', display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                                                        {m.location?.name || 'Membership'}
                                                        <span className={`badge ${m.status === 'active' ? 'badge-green' : 'badge-gray'}`}>
                                                            {isEndedStatus(m.status)
                                                                ? `ended${m.end_date ? ` ${formatDay(m.end_date)}` : ''}`
                                                                : m.status === 'pending' ? 'payment due' : m.status}
                                                        </span>
                                                    </span>
                                                    <select
                                                        className="form-input"
                                                        style={{ flex: 1, minWidth: '180px' }}
                                                        value={currentId}
                                                        onChange={(e) => setFormData({
                                                            ...formData,
                                                            membershipTiers: { ...formData.membershipTiers, [m.id]: e.target.value },
                                                        })}
                                                    >
                                                        {!hasCurrent && currentId && (
                                                            <option value={currentId}>{m.membership_type?.name || 'Current tier'}</option>
                                                        )}
                                                        {!currentId && <option value="">No tier set</option>}
                                                        {tierOptions.map((t: any) => (
                                                            <option key={t.id} value={t.id}>
                                                                {t.name}{typeof t.price === 'number' ? (t.price > 0 ? ` — £${t.price}/mo` : ' (Free)') : ''}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    <select
                                                        className="form-input"
                                                        style={{ width: '160px' }}
                                                        title="Membership status (records only)"
                                                        value={formData.membershipStatuses[m.id] || m.status || 'active'}
                                                        onChange={(e) => setFormData({
                                                            ...formData,
                                                            membershipStatuses: { ...formData.membershipStatuses, [m.id]: e.target.value },
                                                        })}
                                                    >
                                                        <option value="active">Active</option>
                                                        <option value="pending">Pending payment</option>
                                                        {m.stripe_subscription_id && (
                                                            <option value="cancel_at_period_end">Cancel at end of billing period</option>
                                                        )}
                                                        <option value="cancelled">Cancelled (now)</option>
                                                        {/* "Inactive" always did the same as Cancelled; only shown for records that still carry it */}
                                                        {m.status === 'inactive' && <option value="inactive">Inactive (same as Cancelled)</option>}
                                                    </select>
                                                    {m.stripe_subscription_id && m.status === 'active' && m.end_date && (
                                                        <span style={{ fontSize: 'var(--text-xs)', color: '#F59E0B', width: '100%' }}>
                                                            Renewal stopped — access until {new Date(m.end_date).toLocaleDateString('en-GB')}
                                                        </span>
                                                    )}
                                                </div>
                                            );
                                        })}
                                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginTop: 'var(--space-1)' }}>
                                            ⚠️ Tier changes update club records only — they do <strong>not</strong> change the amount of an existing Stripe subscription.
                                            Status changes <strong>do</strong> sync with Stripe: <strong>Cancelled (now)</strong> cancels the member&apos;s subscription immediately,
                                            <strong> Cancel at end of billing period</strong> stops renewal but keeps access until the paid period ends, and setting a
                                            scheduled cancellation back to <strong>Active</strong> resumes billing.
                                        </p>
                                    </div>
                                )}

                                {/* A failed save used to show only on the page behind this window */}
                                {error && (
                                    <div className="alert alert-error" role="alert" style={{ marginTop: 'var(--space-4)' }}>
                                        <AlertCircle size={18} />
                                        {error}
                                    </div>
                                )}
                            </div>

                            <div className="modal-footer">
                                <button type="button" onClick={() => setShowModal(false)} className="btn btn-ghost">
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary">
                                    Save Changes
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
                </ModalPortal>
            )}

            {/* Attendance Modal */}
            <MemberAttendanceModal
                isOpen={showAttendanceModal}
                onClose={() => {
                    setShowAttendanceModal(false);
                    setAttendanceMember(null);
                }}
                member={attendanceMember}
            />

            {/* Add Member — full profile, login/guardian, role & rank, membership, photo */}
            <CreateMemberModal
                open={showCreateModal}
                onClose={() => setShowCreateModal(false)}
                onCreated={(message) => { setSuccess(message); fetchData(); }}
                locations={locations}
                membershipTypes={membershipTypes}
                guardianOptions={members
                    .filter(m => !m.is_child && !isChildDummyEmail(m.email))
                    .map(m => ({ id: m.id, name: `${m.first_name} ${m.last_name}`.trim(), email: m.email }))}
                getSchemaForMember={getSchemaForMember}
            />

            {/* Delete Confirmation Modal */}
            {showDeleteModal && deletingMember && (
                <ModalPortal>
                <div className="modal-overlay">
                    <div className="modal" style={{ maxWidth: '450px' }}>
                        <div className="modal-header">
                            <h2 style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                                <Trash2 size={24} color="var(--color-red)" />
                                Delete Member
                            </h2>
                            <button
                                onClick={() => { setShowDeleteModal(false); setDeletingMember(null); }}
                                className="btn btn-ghost btn-sm"
                            >
                                <X size={20} />
                            </button>
                        </div>
                        <div className="modal-body">
                            <div className="alert alert-warning" style={{ marginBottom: 'var(--space-4)' }}>
                                <AlertCircle size={18} />
                                <span>This action cannot be undone!</span>
                            </div>
                            <p>Are you sure you want to delete <strong>{deletingMember.first_name} {deletingMember.last_name}</strong>?</p>
                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: 'var(--space-2)' }}>
                                This will permanently remove their profile, membership, and all attendance records.
                            </p>
                            {error && (
                                <div className="alert alert-error" role="alert" style={{ marginTop: 'var(--space-4)' }}>
                                    <AlertCircle size={18} />
                                    {error}
                                </div>
                            )}
                        </div>
                        <div className="modal-footer" style={{ display: 'flex', gap: 'var(--space-3)', justifyContent: 'flex-end' }}>
                            <button
                                onClick={() => { setShowDeleteModal(false); setDeletingMember(null); }}
                                className="btn btn-ghost"
                                disabled={deleteLoading}
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleDeleteMember}
                                className="btn"
                                style={{ background: 'var(--color-red)', color: 'white' }}
                                disabled={deleteLoading}
                            >
                                {deleteLoading ? (
                                    <>
                                        <Loader2 size={16} className="spinner" />
                                        Deleting...
                                    </>
                                ) : (
                                    <>
                                        <Trash2 size={16} />
                                        Delete Member
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
                </ModalPortal>
            )}

            {/* Member Details Modal */}
            {showDetailsModal && viewingMember && (
                <ModalPortal>
                <div className="modal-overlay" onClick={() => { setShowDetailsModal(false); setViewingMember(null); }}>
                    <div className="modal" style={{ maxWidth: '600px' }} onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                                <Avatar
                                    src={viewingMember.profile_image_url}
                                    firstName={viewingMember.first_name}
                                    lastName={viewingMember.last_name}
                                    size="lg"
                                    onClick={viewingMember.profile_image_url
                                        ? () => setLightbox({ src: viewingMember.profile_image_url!, alt: `${viewingMember.first_name} ${viewingMember.last_name}` })
                                        : undefined}
                                />
                                <div>
                                    <span>{viewingMember.first_name} {viewingMember.last_name}</span>
                                    {viewingMember.is_child && (
                                        <span className="badge badge-gold" style={{ marginLeft: 'var(--space-2)' }}>Child</span>
                                    )}
                                </div>
                            </h2>
                            <button
                                onClick={() => { setShowDetailsModal(false); setViewingMember(null); }}
                                className="btn btn-ghost btn-sm"
                            >
                                <X size={20} />
                            </button>
                        </div>
                        <div className="modal-body" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
                            {/* Contact Information */}
                            <h3 style={{ fontSize: 'var(--text-base)', fontWeight: '600', marginBottom: 'var(--space-3)', color: 'var(--text-primary)' }}>
                                Contact Information
                            </h3>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 'var(--space-3)', marginBottom: 'var(--space-6)' }}>
                                <div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '2px' }}>Email</p>
                                    <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                                        <Mail size={14} />
                                        {viewingMember.is_child && viewingMember.guardian_email ? (
                                            <span><span style={{ color: 'var(--text-tertiary)' }}>Guardian:</span> {viewingMember.guardian_email}</span>
                                        ) : viewingMember.email}
                                    </p>
                                </div>
                                <div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '2px' }}>Phone</p>
                                    <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                                        <Phone size={14} /> {viewingMember.phone || '-'}
                                    </p>
                                </div>
                                <div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '2px' }}>Address</p>
                                    <p style={{ margin: 0 }}>{viewingMember.address || '-'}</p>
                                </div>
                                <div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '2px' }}>City / Postcode</p>
                                    <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                                        <MapPin size={14} /> {viewingMember.city || '-'}{viewingMember.postcode ? `, ${viewingMember.postcode}` : ''}
                                    </p>
                                </div>
                            </div>

                            {/* Guardian (children) / Children (guardians) */}
                            {viewingMember.is_child && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', flexWrap: 'wrap', padding: 'var(--space-3)', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-lg)', marginBottom: 'var(--space-6)' }}>
                                    <Shield size={18} color="var(--color-gold)" />
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>Guardian</p>
                                        <p style={{ margin: 0, fontWeight: '600' }}>{viewingMember.guardian_name || 'Not linked to a guardian account'}</p>
                                        {(viewingMember.guardian_email || viewingMember.guardian_phone) && (
                                            <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                                                {viewingMember.guardian_email}{viewingMember.guardian_email && viewingMember.guardian_phone ? ' · ' : ''}{viewingMember.guardian_phone}
                                            </p>
                                        )}
                                    </div>
                                    {viewingMember.parent_guardian_id && members.some(m => m.id === viewingMember.parent_guardian_id) && (
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => { const g = members.find(m => m.id === viewingMember.parent_guardian_id); if (g) setViewingMember(g); }}
                                        >
                                            View guardian
                                        </button>
                                    )}
                                </div>
                            )}
                            {!!viewingMember.children?.length && (
                                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-3)', padding: 'var(--space-3)', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-lg)', marginBottom: 'var(--space-6)' }}>
                                    <Users size={18} color="var(--color-gold)" style={{ marginTop: 2 }} />
                                    <div style={{ flex: 1 }}>
                                        <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>Guardian of</p>
                                        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', marginTop: '4px' }}>
                                            {viewingMember.children.map(c => (
                                                <button
                                                    key={c.id}
                                                    type="button"
                                                    className="btn btn-ghost btn-sm"
                                                    onClick={() => { const child = members.find(m => m.id === c.id); if (child) setViewingMember(child); }}
                                                >
                                                    {c.first_name} {c.last_name}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Personal Information */}
                            <h3 style={{ fontSize: 'var(--text-base)', fontWeight: '600', marginBottom: 'var(--space-3)', color: 'var(--text-primary)' }}>
                                Personal Information
                            </h3>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 'var(--space-3)', marginBottom: 'var(--space-6)' }}>
                                <div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '2px' }}>Date of Birth</p>
                                    <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
                                        <Calendar size={14} /> {viewingMember.date_of_birth ? new Date(viewingMember.date_of_birth).toLocaleDateString('en-GB') : '-'}
                                    </p>
                                </div>
                                <div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '2px' }}>Gender</p>
                                    <p style={{ margin: 0 }}>{viewingMember.gender ? viewingMember.gender.charAt(0).toUpperCase() + viewingMember.gender.slice(1) : '-'}</p>
                                </div>
                                <div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '2px' }}>Belt Rank</p>
                                    <p style={{ margin: 0 }}>
                                        <span className={`badge badge-belt-${viewingMember.belt_rank || 'white'}`}>
                                            {(viewingMember.belt_rank || 'white').charAt(0).toUpperCase() + (viewingMember.belt_rank || 'white').slice(1)}
                                        </span>
                                        {viewingMember.stripes > 0 && <span style={{ marginLeft: 'var(--space-1)' }}>({viewingMember.stripes} stripe{viewingMember.stripes > 1 ? 's' : ''})</span>}
                                    </p>
                                </div>
                                <div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '2px' }}>Role</p>
                                    <p style={{ margin: 0 }}>
                                        <span className={`badge ${getRoleBadgeClass(viewingMember.role)}`}>{viewingMember.role || 'member'}</span>
                                    </p>
                                </div>
                                <div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '2px' }}>Member Since</p>
                                    <p style={{ margin: 0 }}>{new Date(viewingMember.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                                </div>
                            </div>

                            {/* Emergency Contact */}
                            <h3 style={{ fontSize: 'var(--text-base)', fontWeight: '600', marginBottom: 'var(--space-3)', color: 'var(--text-primary)' }}>
                                Emergency Contact
                            </h3>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 'var(--space-3)', marginBottom: 'var(--space-6)' }}>
                                <div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '2px' }}>Name</p>
                                    <p style={{ margin: 0 }}>{viewingMember.emergency_contact_name || '-'}</p>
                                </div>
                                <div>
                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginBottom: '2px' }}>Phone</p>
                                    <p style={{ margin: 0 }}>{viewingMember.emergency_contact_phone || '-'}</p>
                                </div>
                            </div>

                            {/* Medical Information */}
                            {viewingMember.medical_info && (
                                <>
                                    <h3 style={{ fontSize: 'var(--text-base)', fontWeight: '600', marginBottom: 'var(--space-3)', color: 'var(--text-primary)' }}>
                                        Medical Information
                                    </h3>
                                    <div className="alert alert-warning" style={{ marginBottom: 'var(--space-6)' }}>
                                        <AlertCircle size={16} />
                                        <p style={{ margin: 0 }}>{viewingMember.medical_info}</p>
                                    </div>
                                </>
                            )}

                            {/* Agreements */}
                            <h3 style={{ fontSize: 'var(--text-base)', fontWeight: '600', marginBottom: 'var(--space-3)', color: 'var(--text-primary)' }}>
                                Agreements
                            </h3>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 'var(--space-3)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                                    {viewingMember.waiver_accepted ? (
                                        <CheckCircle size={16} color="var(--color-green)" />
                                    ) : (
                                        <XCircle size={16} color="var(--color-red)" />
                                    )}
                                    <span>Waiver Accepted</span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                                    {viewingMember.best_practice_accepted ? (
                                        <CheckCircle size={16} color="var(--color-green)" />
                                    ) : (
                                        <XCircle size={16} color="var(--color-red)" />
                                    )}
                                    <span>Best Practices Accepted</span>
                                </div>
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button
                                onClick={() => { setShowDetailsModal(false); setViewingMember(null); }}
                                className="btn btn-ghost"
                            >
                                Close
                            </button>
                            <button
                                onClick={() => {
                                    setShowDetailsModal(false);
                                    openEditModal(viewingMember);
                                }}
                                className="btn btn-primary"
                            >
                                <Edit size={16} /> Edit Member
                            </button>
                        </div>
                    </div>
                </div>
                </ModalPortal>
            )}

            {/* Full-size photo viewer */}
            {lightbox && <PhotoLightbox src={lightbox.src} alt={lightbox.alt} onClose={() => setLightbox(null)} />}
        </div>
    );
}
