'use client';

import { useState, useEffect, useRef } from 'react';
import { Users, MapPin, Search, CheckCircle, XCircle, AlertCircle, Filter, Calendar, UserPlus, CreditCard, Ban, Receipt, RefreshCw, ShieldCheck } from 'lucide-react';
import type { BillingIssue, BillingTotals } from '@/lib/billing-classify';
import { useGuardianContacts } from '@/hooks/useGuardianContacts';
import { adminFetch, adminFetchOne, adminInsert, adminUpdateById } from '@/lib/admin-api';
import ModalPortal from '@/components/admin/ModalPortal';
import { isEndedStatus } from '@/lib/member-category';

interface Membership {
    id: string;
    user_id: string;
    location_id: string;
    membership_type_id: string | null;
    status: string;
    start_date: string;
    end_date: string | null;
    created_at: string;
    stripe_subscription_id: string | null;
    profile?: {
        first_name: string;
        last_name: string;
        email: string;
        is_child?: boolean;
        parent_guardian_id?: string;
        stripe_customer_id?: string;
    };
    guardian_email?: string; // Parent's email for child profiles
    location?: {
        name: string;
    };
    membership_type?: {
        name: string;
        is_multisite?: boolean;
    };
}

interface Location {
    id: string;
    name: string;
}

interface Member {
    id: string;
    user_id: string;
    first_name: string;
    last_name: string;
    email: string;
}

// "Inactive" always did exactly what "Cancelled" does (ends the membership and
// cancels the Stripe subscription), so it is no longer offered. Records that
// still carry it keep showing it, and both count as ended.
const STATUS_OPTIONS = ['active', 'pending', 'cancelled'];
const STATUS_LABEL: Record<string, string> = {
    active: 'Active',
    pending: 'Payment due',
    cancelled: 'Cancelled',
    inactive: 'Inactive (same as Cancelled)',
};
const statusLabel = (status: string) => STATUS_LABEL[status] || status.charAt(0).toUpperCase() + status.slice(1);
/** The options to offer for a membership currently in `current` status */
const statusOptionsFor = (current?: string | null) =>
    current && !STATUS_OPTIONS.includes(current) ? [...STATUS_OPTIONS, current] : STATUS_OPTIONS;

export default function AdminMembershipsPage() {
    const { contactFor } = useGuardianContacts();
    const [memberships, setMemberships] = useState<Membership[]>([]);
    const [locations, setLocations] = useState<Location[]>([]);
    const [members, setMembers] = useState<Member[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [filterLocation, setFilterLocation] = useState('all');
    const [filterStatus, setFilterStatus] = useState('all');
    const [filterMultisite, setFilterMultisite] = useState('all');
    const [showModal, setShowModal] = useState(false);
    const [editingMembership, setEditingMembership] = useState<Membership | null>(null);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const [formData, setFormData] = useState({
        user_id: '',
        location_id: '',
        status: 'active',
    });

    // Billing check: Stripe subscriptions still charging that should not be
    const [showBilling, setShowBilling] = useState(false);
    const [billing, setBilling] = useState<{ connected: boolean; totals: BillingTotals; issues: BillingIssue[] } | null>(null);
    const [billingLoading, setBillingLoading] = useState(false);
    const [billingError, setBillingError] = useState('');
    const [billingNotice, setBillingNotice] = useState('');
    const [confirmSub, setConfirmSub] = useState<string | null>(null);
    const [stoppingSub, setStoppingSub] = useState<string | null>(null);



    useEffect(() => {
        fetchData();
    }, []);

    // The result of a status change is shown at the top of the page, which is
    // off screen when the change was made further down the table. Bring it into view.
    const noticeRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if ((error || success) && !showModal) {
            noticeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [error, success, showModal]);

    const fetchData = async () => {
        try {
            const [membershipsRes, locationsRes, membersRes] = await Promise.all([
                // Don't join profiles here — there's no direct FK from memberships.user_id to profiles,
                // which causes PostgREST to fail. We'll attach profiles manually below.
                adminFetch<Membership>('memberships', {
                    select: '*, location:locations(name), membership_type:membership_types(name, is_multisite)',
                    order: [{ column: 'created_at', ascending: false }],
                }),
                adminFetch<Location>('locations', {
                    select: 'id, name',
                    filters: [{ column: 'is_active', value: true }],
                }),
                adminFetch<Member>('profiles', {
                    select: 'id, user_id, first_name, last_name, email, is_child, parent_guardian_id, stripe_customer_id',
                    order: [{ column: 'first_name' }],
                }),
            ]);

            const membershipsData = membershipsRes.data || [];
            const profilesData = membersRes.data || [];

            // Build a map of user_id -> profile for manual attachment
            const profilesByUserId: Record<string, any> = {};
            const profileIdToEmail: Record<string, string> = {};
            profilesData.forEach((p: any) => {
                profilesByUserId[p.user_id] = p;
                profileIdToEmail[p.id] = p.email;
            });

            // Manually attach profile data to each membership
            const membershipsWithProfile = membershipsData.map((m: any) => {
                const profile = profilesByUserId[m.user_id] || null;
                return {
                    ...m,
                    profile,
                    guardian_email: profile?.is_child && profile?.parent_guardian_id
                        ? profileIdToEmail[profile.parent_guardian_id]
                        : undefined,
                };
            });

            setMemberships(membershipsWithProfile);
            setLocations(locationsRes.data || []);
            setMembers(profilesData);
        } catch (err) {
            console.error('Error fetching memberships:', err);
        } finally {
            setLoading(false);
        }
    };

    // Stats
    const activeCount = memberships.filter(m => m.status === 'active').length;
    const pendingCount = memberships.filter(m => m.status === 'pending').length;
    const endedCount = memberships.filter(m => isEndedStatus(m.status)).length;

    // Filter memberships
    const filteredMemberships = memberships.filter(m => {
        const matchesSearch = searchQuery === '' ||
            `${m.profile?.first_name} ${m.profile?.last_name}`.toLowerCase().includes(searchQuery.toLowerCase()) ||
            m.profile?.email?.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesLocation = filterLocation === 'all' || m.location_id === filterLocation;
        const matchesStatus = filterStatus === 'all'
            || (filterStatus === 'ended' ? isEndedStatus(m.status) : m.status === filterStatus);
        const matchesMultisite = filterMultisite === 'all' ||
            (filterMultisite === 'multisite' && m.membership_type?.is_multisite) ||
            (filterMultisite === 'primary' && !m.membership_type?.is_multisite);
        return matchesSearch && matchesLocation && matchesStatus && matchesMultisite;
    });

    const openModal = (membership?: Membership) => {
        if (membership) {
            setEditingMembership(membership);
            setFormData({
                user_id: membership.user_id,
                location_id: membership.location_id,
                status: membership.status,
            });
        } else {
            setEditingMembership(null);
            setFormData({
                user_id: '',
                location_id: locations[0]?.id || '',
                status: 'active',
            });
        }
        setShowModal(true);
        setError('');
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccess('');

        if (!formData.user_id || !formData.location_id) {
            setError('Please select a member and location');
            return;
        }

        try {
            if (editingMembership) {
                // Location is a plain record change; status must go through the
                // Stripe-aware endpoint so a cancellation also cancels the subscription.
                if (formData.location_id !== editingMembership.location_id) {
                    const { error } = await adminUpdateById('memberships', editingMembership.id, {
                        location_id: formData.location_id,
                    });
                    if (error) throw new Error(error);
                }

                let note = '';
                if (formData.status !== editingMembership.status) {
                    if ((formData.status === 'cancelled' || formData.status === 'inactive') && editingMembership.stripe_subscription_id) {
                        if (!confirm('This will also cancel the member\'s Stripe subscription immediately, so they are not charged again. Continue?')) {
                            return;
                        }
                    }
                    const res = await fetch('/api/admin/membership-status', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ membershipId: editingMembership.id, status: formData.status }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update membership status');
                    note = data.message ? ` ${data.message}` : '';
                }

                setSuccess(`Membership updated successfully!${note}`);
            } else {
                // Check if membership already exists
                const { data: existing } = await adminFetchOne('memberships', {
                    select: 'id',
                    filters: [
                        { column: 'user_id', value: formData.user_id },
                        { column: 'location_id', value: formData.location_id },
                    ],
                });

                if (existing) {
                    setError('This member already has a membership at this location');
                    return;
                }

                const { error } = await adminInsert('memberships', {
                    user_id: formData.user_id,
                    location_id: formData.location_id,
                    status: formData.status,
                    start_date: new Date().toISOString().split('T')[0],
                });

                if (error) throw new Error(error);
                setSuccess('Membership created successfully!');
            }

            setShowModal(false);
            fetchData();
        } catch (err: any) {
            setError(err.message || 'Failed to save membership');
        }
    };

    // Status changes go through the Stripe-aware endpoint so cancelling here also
    // cancels the member's subscription on the club's connected Stripe account.
    const updateStatus = async (membership: Membership, newStatus: string) => {
        if (newStatus === membership.status) return;
        const name = `${membership.profile?.first_name || ''} ${membership.profile?.last_name || ''}`.trim() || 'this member';
        if ((newStatus === 'cancelled' || newStatus === 'inactive') && membership.stripe_subscription_id) {
            if (!confirm(`This will also cancel ${name}'s Stripe subscription immediately, so they are not charged again. Continue?`)) {
                fetchData();
                return;
            }
        }
        setError('');
        setSuccess('');
        try {
            const response = await fetch('/api/admin/membership-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ membershipId: membership.id, status: newStatus }),
            });
            const data = await response.json();
            if (!response.ok || !data.success) {
                setError(data.error || 'Failed to update status');
            } else if (data.message) {
                setSuccess(data.message);
            }
        } catch (err) {
            console.error('Error updating status:', err);
            setError('Failed to update status');
        } finally {
            fetchData();
        }
    };

    const cancelSubscription = async (membership: Membership, mode: 'immediately' | 'period_end' = 'immediately') => {
        if (!membership.stripe_subscription_id) {
            setError('This membership does not have a Stripe subscription.');
            return;
        }

        const name = `${membership.profile?.first_name || ''} ${membership.profile?.last_name || ''}`.trim();
        const prompt = mode === 'period_end'
            ? `Stop ${name}'s subscription renewing? They keep access until the end of the period they have paid for, then the membership ends automatically.`
            : `Cancel ${name}'s subscription now? Their Stripe subscription is cancelled immediately and the membership is marked cancelled today.`;
        if (!confirm(prompt)) {
            return;
        }

        try {
            setSuccess('');
            setError('');

            const response = await fetch('/api/admin/membership-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    membershipId: membership.id,
                    status: mode === 'period_end' ? 'cancel_at_period_end' : 'cancelled',
                }),
            });

            const data = await response.json();

            if (response.ok && data.success) {
                setSuccess(data.message || 'Subscription cancelled successfully!');
                fetchData();
            } else {
                setError(data.error || 'Failed to cancel subscription');
            }
        } catch (err: any) {
            setError(err.message || 'Failed to cancel subscription');
        }
    };

    const runBillingCheck = async () => {
        setShowBilling(true);
        setBillingLoading(true);
        setBillingError('');
        setBillingNotice('');
        setConfirmSub(null);
        try {
            const res = await fetch('/api/admin/billing-check');
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Billing check failed');
            setBilling({ connected: data.connected, totals: data.totals, issues: data.issues });
        } catch (err: any) {
            setBilling(null);
            setBillingError(err.message || 'Billing check failed');
        } finally {
            setBillingLoading(false);
        }
    };

    const stopBilling = async (issue: BillingIssue) => {
        setStoppingSub(issue.subscriptionId);
        setBillingError('');
        setBillingNotice('');
        try {
            const res = await fetch('/api/admin/billing-check', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ subscriptionId: issue.subscriptionId }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Failed to cancel subscription');
            setBillingNotice(data.message || 'Subscription cancelled.');
            setBilling(prev => prev ? {
                ...prev,
                issues: prev.issues.filter(i => i.subscriptionId !== issue.subscriptionId),
                totals: { ...prev.totals, live: prev.totals.live - 1, issues: prev.totals.issues - 1 },
            } : prev);
            fetchData();
        } catch (err: any) {
            setBillingError(err.message || 'Failed to cancel subscription');
        } finally {
            setStoppingSub(null);
            setConfirmSub(null);
        }
    };

    const formatCharge = (issue: BillingIssue) => {
        if (issue.amount === null) return 'Amount not available';
        const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: (issue.currency || 'gbp').toUpperCase() }).format(issue.amount);
        return issue.interval ? `${money} / ${issue.interval}` : money;
    };

    const formatDay = (date: string | null) =>
        date ? new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;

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
                    <h1 className="dashboard-title">Memberships</h1>
                    <p className="dashboard-subtitle">
                        Manage member enrollments at locations
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                    <button
                        onClick={runBillingCheck}
                        className="btn btn-outline"
                        title="Find Stripe subscriptions still charging for cancelled or deleted members"
                    >
                        <ShieldCheck size={18} />
                        Billing check
                    </button>
                    <button onClick={() => openModal()} className="btn btn-primary">
                        <UserPlus size={18} />
                        Add Membership
                    </button>
                </div>
            </div>

            <div ref={noticeRef} aria-live="polite">
                {error && (
                    <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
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
            </div>

            {/* Stats */}
            <div className="stats-grid" style={{ marginBottom: 'var(--space-6)' }}>
                <div className="stat-card glass-card">
                    <p className="stat-label">Total Memberships</p>
                    <p className="stat-value">{memberships.length}</p>
                </div>
                <div className="stat-card glass-card">
                    <p className="stat-label">Active</p>
                    <p className="stat-value" style={{ color: 'var(--color-green)' }}>{activeCount}</p>
                </div>
                <div className="stat-card glass-card">
                    <p className="stat-label">Payment due</p>
                    <p className="stat-value" style={{ color: 'var(--color-gold)' }}>{pendingCount}</p>
                </div>
                <div className="stat-card glass-card">
                    <p className="stat-label">Ended</p>
                    <p className="stat-value" style={{ color: 'var(--text-secondary)' }}>{endedCount}</p>
                </div>
            </div>

            {/* Filters */}
            <div style={{ display: 'flex', gap: 'var(--space-4)', marginBottom: 'var(--space-6)', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', flex: '1', minWidth: '200px' }}>
                    <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
                    <input
                        type="text"
                        className="form-input"
                        placeholder="Search by name or email..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        style={{ paddingLeft: '40px' }}
                    />
                </div>
                <select
                    className="form-input"
                    value={filterLocation}
                    onChange={(e) => setFilterLocation(e.target.value)}
                    style={{ width: 'auto', minWidth: '150px' }}
                >
                    <option value="all">All Locations</option>
                    {locations.map(loc => (
                        <option key={loc.id} value={loc.id}>{loc.name}</option>
                    ))}
                </select>
                <select
                    className="form-input"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    style={{ width: 'auto', minWidth: '120px' }}
                >
                    <option value="all">All Status</option>
                    <option value="active">Active</option>
                    <option value="pending">Payment due</option>
                    <option value="ended">Ended (former members)</option>
                </select>
                <select
                    className="form-input"
                    value={filterMultisite}
                    onChange={(e) => setFilterMultisite(e.target.value)}
                    style={{ width: 'auto', minWidth: '130px' }}
                >
                    <option value="all">All Memberships</option>
                    <option value="primary">Primary Only</option>
                    <option value="multisite">Multisite Only</option>
                </select>
            </div>

            {/* Table */}
            <div className="card">
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border-light)' }}>
                                <th style={{ padding: 'var(--space-3) var(--space-4)', textAlign: 'left', fontWeight: '600', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>Member</th>
                                <th style={{ padding: 'var(--space-3) var(--space-4)', textAlign: 'left', fontWeight: '600', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>Location</th>
                                <th style={{ padding: 'var(--space-3) var(--space-4)', textAlign: 'left', fontWeight: '600', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>Plan</th>
                                <th style={{ padding: 'var(--space-3) var(--space-4)', textAlign: 'left', fontWeight: '600', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>Status</th>
                                <th style={{ padding: 'var(--space-3) var(--space-4)', textAlign: 'left', fontWeight: '600', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>Started / ended</th>
                                <th style={{ padding: 'var(--space-3) var(--space-4)', textAlign: 'right', fontWeight: '600', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredMemberships.map((membership) => (
                                <tr key={membership.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                                    <td style={{ padding: 'var(--space-3) var(--space-4)' }}>
                                        <div>
                                            <p style={{ fontWeight: '600', margin: 0 }}>
                                                {membership.profile?.first_name} {membership.profile?.last_name}
                                                {membership.profile?.is_child && (
                                                    <span className="badge badge-gold" style={{ marginLeft: 'var(--space-1)', fontSize: 'var(--text-xs)' }}>Child</span>
                                                )}
                                            </p>
                                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', margin: 0 }}>
                                                {membership.profile?.is_child && membership.guardian_email ? (
                                                    <span>
                                                        <span style={{ color: 'var(--text-tertiary)', fontSize: 'var(--text-xs)' }}>Guardian: </span>
                                                        {membership.guardian_email}
                                                    </span>
                                                ) : (
                                                    membership.profile?.email
                                                )}
                                            </p>
                                        </div>
                                    </td>
                                    <td style={{ padding: 'var(--space-3) var(--space-4)' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                                            <MapPin size={14} color="var(--text-tertiary)" />
                                            {membership.location?.name}
                                        </div>
                                    </td>
                                    <td style={{ padding: 'var(--space-3) var(--space-4)' }}>
                                        {membership.membership_type?.name ? (
                                            <span className="badge badge-gold" style={{ fontSize: 'var(--text-xs)' }}>
                                                {membership.membership_type.name}
                                            </span>
                                        ) : (
                                            <span style={{ color: 'var(--text-tertiary)', fontSize: 'var(--text-sm)' }}>—</span>
                                        )}
                                    </td>
                                    <td style={{ padding: 'var(--space-3) var(--space-4)' }}>
                                        <select
                                            className="form-input"
                                            value={membership.status}
                                            onChange={(e) => updateStatus(membership, e.target.value)}
                                            style={{
                                                width: 'auto',
                                                padding: 'var(--space-1) var(--space-2)',
                                                fontSize: 'var(--text-sm)',
                                                background: membership.status === 'active' ? 'rgba(34, 197, 94, 0.1)' :
                                                    membership.status === 'pending' ? 'rgba(234, 179, 8, 0.1)' : 'var(--bg-secondary)',
                                            }}
                                        >
                                            {statusOptionsFor(membership.status).map(status => (
                                                <option key={status} value={status}>
                                                    {statusLabel(status)}
                                                </option>
                                            ))}
                                        </select>
                                    </td>
                                    <td style={{ padding: 'var(--space-3) var(--space-4)', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                                        {membership.start_date ? new Date(membership.start_date).toLocaleDateString('en-GB', {
                                            day: 'numeric',
                                            month: 'short',
                                            year: 'numeric',
                                        }) : '-'}
                                        {isEndedStatus(membership.status) && (
                                            <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)' }}>
                                                {membership.end_date ? `Ended ${formatDay(membership.end_date)}` : 'Ended (date not recorded)'}
                                            </span>
                                        )}
                                    </td>
                                    <td style={{ padding: 'var(--space-3) var(--space-4)', textAlign: 'right' }}>
                                        <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                                            <button onClick={() => openModal(membership)} className="btn btn-ghost btn-sm">
                                                Edit
                                            </button>
                                            {membership.profile?.stripe_customer_id && (
                                                <a
                                                    href={`https://dashboard.stripe.com/customers/${membership.profile.stripe_customer_id}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="btn btn-ghost btn-sm"
                                                    style={{ color: 'var(--color-gold)' }}
                                                    title="View payments in Stripe"
                                                >
                                                    <Receipt size={14} />
                                                    Payments
                                                </a>
                                            )}
                                            {membership.stripe_subscription_id && membership.status === 'active' && !membership.end_date && (
                                                <button
                                                    onClick={() => cancelSubscription(membership, 'period_end')}
                                                    className="btn btn-ghost btn-sm"
                                                    style={{ color: '#F59E0B' }}
                                                    title="Stop renewal — access continues until the paid period ends"
                                                >
                                                    <Calendar size={14} />
                                                    End at period end
                                                </button>
                                            )}
                                            {membership.stripe_subscription_id && membership.status === 'active' && membership.end_date && (
                                                <span style={{ fontSize: 'var(--text-xs)', color: '#F59E0B', alignSelf: 'center' }} title="Renewal stopped">
                                                    Ends {new Date(membership.end_date).toLocaleDateString('en-GB')}
                                                </span>
                                            )}
                                            {membership.stripe_subscription_id && membership.status === 'active' && (
                                                <button
                                                    onClick={() => cancelSubscription(membership, 'immediately')}
                                                    className="btn btn-ghost btn-sm"
                                                    style={{ color: 'var(--color-red)' }}
                                                    title="Cancel the Stripe subscription immediately"
                                                >
                                                    <Ban size={14} />
                                                    Cancel now
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {filteredMemberships.length === 0 && (
                                <tr>
                                    <td colSpan={6} style={{ padding: 'var(--space-8)', textAlign: 'center', color: 'var(--text-secondary)' }}>
                                        No memberships found matching your criteria.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Modal */}
            {showModal && (
                <ModalPortal>
                <div className="modal-overlay" onClick={() => setShowModal(false)}>
                    <div className="modal" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">
                                {editingMembership ? 'Edit Membership' : 'Add Membership'}
                            </h2>
                        </div>

                        <form onSubmit={handleSubmit}>
                            <div className="modal-body">
                                {/* A failed save used to show only on the page behind this window */}
                                {error && (
                                    <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
                                        <AlertCircle size={18} />
                                        {error}
                                    </div>
                                )}
                                {!editingMembership && (
                                    <div className="form-group">
                                        <label className="form-label">Member*</label>
                                        <select
                                            className="form-input"
                                            value={formData.user_id}
                                            onChange={(e) => setFormData({ ...formData, user_id: e.target.value })}
                                            required
                                        >
                                            <option value="">Select member...</option>
                                            {members.map(member => (
                                                <option key={member.id} value={member.user_id}>
                                                    {member.first_name} {member.last_name} ({contactFor(member.email).email || 'no email'})
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div className="form-group">
                                    <label className="form-label">Location*</label>
                                    <select
                                        className="form-input"
                                        value={formData.location_id}
                                        onChange={(e) => setFormData({ ...formData, location_id: e.target.value })}
                                        required
                                    >
                                        <option value="">Select location...</option>
                                        {locations.map(loc => (
                                            <option key={loc.id} value={loc.id}>{loc.name}</option>
                                        ))}
                                    </select>
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Status</label>
                                    <select
                                        className="form-input"
                                        value={formData.status}
                                        onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                                    >
                                        {statusOptionsFor(editingMembership?.status).map(status => (
                                            <option key={status} value={status}>
                                                {statusLabel(status)}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="modal-footer">
                                <button type="button" onClick={() => setShowModal(false)} className="btn btn-ghost">
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary">
                                    {editingMembership ? 'Save Changes' : 'Create Membership'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
                </ModalPortal>
            )}

            {/* Billing check */}
            {showBilling && (
                <ModalPortal>
                <div className="modal-overlay" onClick={() => setShowBilling(false)}>
                    <div className="modal" style={{ maxWidth: '720px' }} onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">Billing check</h2>
                        </div>

                        <div className="modal-body">
                            <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', marginBottom: 'var(--space-4)' }}>
                                Compares the subscriptions Stripe is still charging with your membership records, and lists any
                                that belong to a cancelled membership, a deleted member, or a member who is paying twice.
                            </p>

                            {billingLoading && (
                                <div style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-8)' }}>
                                    <div className="loading-spinner" />
                                </div>
                            )}

                            {billingError && (
                                <div className="alert alert-error" style={{ marginBottom: 'var(--space-4)' }}>
                                    <AlertCircle size={18} />
                                    {billingError}
                                </div>
                            )}

                            {billingNotice && (
                                <div className="alert alert-success" style={{ marginBottom: 'var(--space-4)' }}>
                                    <CheckCircle size={18} />
                                    {billingNotice}
                                </div>
                            )}

                            {!billingLoading && billing && !billing.connected && (
                                <p style={{ color: 'var(--text-secondary)' }}>
                                    This club has not connected Stripe, so there are no subscriptions to check.
                                </p>
                            )}

                            {!billingLoading && billing && billing.connected && (
                                <>
                                    <p style={{ fontSize: 'var(--text-sm)', marginBottom: 'var(--space-4)' }}>
                                        <strong>{billing.totals.live}</strong> subscription{billing.totals.live === 1 ? '' : 's'} charging in Stripe
                                        {' · '}<strong>{billing.totals.healthy + billing.totals.unlinked}</strong> match a current membership
                                        {billing.totals.ending > 0 && <>{' · '}<strong>{billing.totals.ending}</strong> already set to stop</>}
                                        {billing.totals.unmanaged > 0 && <>{' · '}<strong>{billing.totals.unmanaged}</strong> not created by ClubForge</>}
                                    </p>

                                    {billing.issues.length === 0 ? (
                                        <div className="alert alert-success">
                                            <CheckCircle size={18} />
                                            Nothing to fix — nobody without a current membership is being charged.
                                        </div>
                                    ) : (
                                        <>
                                            <p style={{ fontWeight: 600, color: 'var(--color-red)', marginBottom: 'var(--space-3)' }}>
                                                {billing.issues.length} subscription{billing.issues.length === 1 ? ' is' : 's are'} still charging and should not be
                                            </p>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                                                {billing.issues.map(issue => (
                                                    <div
                                                        key={issue.subscriptionId}
                                                        style={{
                                                            border: '1px solid var(--border-light)',
                                                            borderLeft: '4px solid var(--color-red)',
                                                            borderRadius: 'var(--radius-lg)',
                                                            padding: 'var(--space-3) var(--space-4)',
                                                            display: 'flex',
                                                            justifyContent: 'space-between',
                                                            alignItems: 'center',
                                                            gap: 'var(--space-3)',
                                                            flexWrap: 'wrap',
                                                        }}
                                                    >
                                                        <div style={{ minWidth: 0, flex: '1 1 260px' }}>
                                                            <p style={{ fontWeight: 600, margin: 0 }}>
                                                                {issue.memberName}
                                                                {issue.locationName ? <span style={{ fontWeight: 400, color: 'var(--text-secondary)' }}> · {issue.locationName}</span> : null}
                                                            </p>
                                                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', margin: '2px 0 0' }}>
                                                                {issue.reason}
                                                            </p>
                                                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', margin: '4px 0 0', overflowWrap: 'anywhere' }}>
                                                                {formatCharge(issue)}
                                                                {issue.nextChargeDate ? ` · next charge ${formatDay(issue.nextChargeDate)}` : ''}
                                                                {issue.stripeStatus !== 'active' ? ` · Stripe status: ${issue.stripeStatus.replace('_', ' ')}` : ''}
                                                                {issue.customerEmail ? ` · ${contactFor(issue.customerEmail).email || issue.customerEmail}` : ''}
                                                                {` · ${issue.subscriptionId}`}
                                                            </p>
                                                        </div>
                                                        {confirmSub === issue.subscriptionId ? (
                                                            <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                                                                <button
                                                                    onClick={() => stopBilling(issue)}
                                                                    className="btn btn-danger btn-sm"
                                                                    disabled={stoppingSub === issue.subscriptionId}
                                                                >
                                                                    {stoppingSub === issue.subscriptionId ? 'Cancelling…' : 'Yes, cancel in Stripe'}
                                                                </button>
                                                                <button
                                                                    onClick={() => setConfirmSub(null)}
                                                                    className="btn btn-ghost btn-sm"
                                                                    disabled={stoppingSub === issue.subscriptionId}
                                                                >
                                                                    Keep
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <button
                                                                onClick={() => setConfirmSub(issue.subscriptionId)}
                                                                className="btn btn-outline btn-sm"
                                                                style={{ color: 'var(--color-red)' }}
                                                                disabled={!!stoppingSub}
                                                            >
                                                                <Ban size={14} />
                                                                Stop billing
                                                            </button>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', marginTop: 'var(--space-3)' }}>
                                                Stopping billing cancels the subscription in Stripe straight away. It does not refund
                                                payments already taken — refund those from your Stripe dashboard if needed.
                                            </p>
                                        </>
                                    )}
                                </>
                            )}
                        </div>

                        <div className="modal-footer">
                            <button type="button" onClick={runBillingCheck} className="btn btn-ghost" disabled={billingLoading}>
                                <RefreshCw size={16} />
                                Check again
                            </button>
                            <button type="button" onClick={() => setShowBilling(false)} className="btn btn-primary">
                                Done
                            </button>
                        </div>
                    </div>
                </div>
                </ModalPortal>
            )}
        </div>
    );
}
