'use client';

import { useState, useEffect } from 'react';
import { CheckCircle, Search, Calendar, Clock, User, UserPlus, AlertCircle } from 'lucide-react';
import { useGuardianContacts } from '@/hooks/useGuardianContacts';
import { useMemberCategories } from '@/hooks/useMemberCategories';
import { adminFetch, adminInsert, adminDeleteById } from '@/lib/admin-api';
import type { Class, Profile, Attendance } from '@/lib/types';

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function AdminAttendancePage() {
    const { contactFor } = useGuardianContacts();
    // The list shows people who train (active members, or a payment due) unless
    // "show everyone" is ticked. If categories can't be loaded it shows everyone.
    const { categoryOf, trains, ready: categoriesReady } = useMemberCategories();
    const [showEveryone, setShowEveryone] = useState(false);
    const [classes, setClasses] = useState<Class[]>([]);
    const [members, setMembers] = useState<Profile[]>([]);
    const [memberMap, setMemberMap] = useState<Record<string, Profile>>({});
    const [attendance, setAttendance] = useState<Attendance[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedClass, setSelectedClass] = useState<string>('');
    const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
    const [searchQuery, setSearchQuery] = useState('');
    const [success, setSuccess] = useState('');
    const [error, setError] = useState('');



    useEffect(() => {
        fetchData();
    }, []);

    useEffect(() => {
        if (selectedClass && selectedDate) {
            fetchAttendance();
        }
    }, [selectedClass, selectedDate]);

    const fetchData = async () => {
        const [classesRes, membersRes] = await Promise.all([
            adminFetch<Class>('classes', {
                select: '*, location:locations(name)',
                filters: [{ column: 'is_active', value: true }],
                order: [{ column: 'day_of_week' }],
            }),
            adminFetch<Profile>('profiles', {
                order: [{ column: 'first_name' }],
            }),
        ]);

        setClasses(classesRes.data || []);
        const allMembers = membersRes.data || [];
        setMembers(allMembers);
        // Build member lookup by user_id
        const mMap: Record<string, Profile> = {};
        for (const m of allMembers) {
            mMap[m.user_id] = m;
        }
        setMemberMap(mMap);
        setLoading(false);
    };

    const fetchAttendance = async () => {

        const { data, error } = await adminFetch<Attendance>('attendance', {
            filters: [
                { column: 'class_id', value: selectedClass },
                { column: 'class_date', value: selectedDate },
            ],
        });


        setAttendance(data || []);
    };

    const checkInMember = async (memberId: string) => {
        setError('');
        setSuccess('');

        if (!selectedClass) {
            setError('Please select a class first');
            return;
        }

        const insertData = {
            class_id: selectedClass,
            user_id: memberId,
            class_date: selectedDate,
            check_in_time: new Date().toISOString(),
            checked_in_by: '__CURRENT_USER__',
        };


        const { data, error } = await adminInsert('attendance', insertData);


        if (error) {
            if (error.includes('23505') || error.includes('unique') || error.includes('duplicate')) {
                setError('This member is already checked in for this class');
            } else {
                console.error('Attendance insert error:', error);
                setError(error);
            }
        } else {
            setSuccess('Member checked in successfully');
            await fetchAttendance();
        }
    };

    const removeCheckIn = async (attendanceId: string) => {
        await adminDeleteById('attendance', attendanceId);
        fetchAttendance();
    };

    const matchesSearch = (member: Profile) => {
        const query = searchQuery.toLowerCase();
        const fullName = `${member.first_name} ${member.last_name}`.toLowerCase();
        const email = (member.email || '').toLowerCase();
        return fullName.includes(query) || email.includes(query);
    };
    const trainingOnly = categoriesReady && !showEveryone;
    const listedMembers = trainingOnly ? members.filter(m => trains(m.user_id)) : members;
    const filteredMembers = listedMembers.filter(matchesSearch);
    // People the search would find if "show everyone" were ticked
    const hiddenMatches = trainingOnly && searchQuery
        ? members.filter(m => !trains(m.user_id) && matchesSearch(m)).length
        : 0;

    /** Small tag for anyone on the list who is not an ordinary active member */
    const categoryTag = (userId: string): { text: string; className: string } | null => {
        const c = categoryOf(userId);
        if (!c || c.category === 'active') return null;
        if (c.category === 'payment_due') return { text: 'Payment due', className: 'badge badge-gold' };
        if (c.category === 'former') return { text: 'Former member', className: 'badge badge-gray' };
        return { text: 'Not a member', className: 'badge badge-gray' };
    };

    const checkedInIds = new Set(attendance.map(a => a.user_id));

    return (
        <div>
            <div className="dashboard-header">
                <h1 className="dashboard-title">Attendance Management</h1>
                <p className="dashboard-subtitle">Check in members to classes on their behalf</p>
            </div>

            {success && (
                <div className="alert alert-success" style={{ marginBottom: 'var(--space-4)' }}>
                    <CheckCircle size={18} />
                    {success}
                </div>
            )}

            {error && (
                <div className="alert alert-error" style={{ marginBottom: 'var(--space-4)' }}>
                    <AlertCircle size={18} />
                    {error}
                </div>
            )}

            {/* Filters */}
            <div className="glass-card" style={{ marginBottom: 'var(--space-6)' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 'var(--space-4)' }}>
                    <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                            <Calendar size={16} />
                            Select Class
                        </label>
                        <select
                            className="form-input"
                            value={selectedClass}
                            onChange={(e) => setSelectedClass(e.target.value)}
                        >
                            <option value="">Choose a class...</option>
                            {classes.map((cls) => (
                                <option key={cls.id} value={cls.id}>
                                    {cls.name} - {DAYS_OF_WEEK[cls.day_of_week]} ({(cls.location as unknown as { name: string })?.name})
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                            <Clock size={16} />
                            Date
                        </label>
                        <input
                            type="date"
                            className="form-input"
                            value={selectedDate}
                            onChange={(e) => setSelectedDate(e.target.value)}
                        />
                    </div>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-6)' }}>
                {/* Member Search */}
                <div className="card">
                    <div className="card-header">
                        <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                            <UserPlus size={20} />
                            Check In Member
                        </h3>
                    </div>
                    <div className="card-body">
                        <div className="form-group">
                            <div style={{ position: 'relative' }}>
                                <Search size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
                                <input
                                    type="text"
                                    className="form-input"
                                    style={{ paddingLeft: '42px' }}
                                    placeholder="Search members..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                            </div>
                            {categoriesReady && (
                                <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', marginTop: 'var(--space-3)', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                                    <input
                                        type="checkbox"
                                        checked={showEveryone}
                                        onChange={(e) => setShowEveryone(e.target.checked)}
                                    />
                                    <span>
                                        Show everyone
                                        <span style={{ color: 'var(--text-tertiary)' }}>
                                            {showEveryone
                                                ? ` — all ${members.length} profiles, including former members, guardians and staff`
                                                : ` — listing the ${listedMembers.length} current members; tick for a drop-in, former member or member of staff`}
                                        </span>
                                    </span>
                                </label>
                            )}
                        </div>

                        <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
                            {loading ? (
                                <div style={{ textAlign: 'center', padding: 'var(--space-6)' }}>
                                    <div className="spinner" />
                                </div>
                            ) : filteredMembers.length === 0 ? (
                                <p style={{ color: 'var(--text-secondary)', textAlign: 'center' }}>
                                    {trainingOnly ? 'No current members found' : 'No members found'}
                                </p>
                            ) : (
                                filteredMembers.slice(0, 20).map((member) => {
                                    const isCheckedIn = checkedInIds.has(member.user_id);
                                    const tag = categoryTag(member.user_id);
                                    return (
                                        <div
                                            key={member.id}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                padding: 'var(--space-3)',
                                                borderBottom: '1px solid var(--border-light)',
                                            }}
                                        >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                                                <div className="avatar avatar-sm">
                                                    {member.first_name?.[0]}{member.last_name?.[0]}
                                                </div>
                                                <div>
                                                    <p style={{ fontWeight: '500', margin: 0, fontSize: 'var(--text-sm)', display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                                                        {member.first_name} {member.last_name}
                                                        {tag && <span className={tag.className} style={{ fontSize: '10px' }}>{tag.text}</span>}
                                                    </p>
                                                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', margin: 0 }}>
                                                        {contactFor(member.email).label}
                                                    </p>
                                                </div>
                                            </div>
                                            {isCheckedIn ? (
                                                <span className="badge badge-green">
                                                    <CheckCircle size={12} style={{ marginRight: '4px' }} />
                                                    Checked In
                                                </span>
                                            ) : (
                                                <button
                                                    className="btn btn-primary btn-sm"
                                                    onClick={() => checkInMember(member.user_id)}
                                                    disabled={!selectedClass}
                                                >
                                                    Check In
                                                </button>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                        {/* The search also matched people kept off the default list */}
                        {hiddenMatches > 0 && (
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ marginTop: 'var(--space-3)', width: '100%', whiteSpace: 'normal' }}
                                onClick={() => setShowEveryone(true)}
                            >
                                {hiddenMatches} more match{hiddenMatches === 1 ? '' : 'es'} among people who are not current members — show everyone
                            </button>
                        )}
                    </div>
                </div>

                {/* Today's Attendance */}
                <div className="card">
                    <div className="card-header">
                        <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                            <CheckCircle size={20} />
                            Checked In ({attendance.length})
                        </h3>
                    </div>
                    <div className="card-body">
                        {attendance.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: 'var(--space-6)', color: 'var(--text-secondary)' }}>
                                {selectedClass ? 'No check-ins yet for this class' : 'Select a class to view attendance'}
                            </div>
                        ) : (
                            <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
                                {attendance.map((record) => (
                                    <div
                                        key={record.id}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            padding: 'var(--space-3)',
                                            borderBottom: '1px solid var(--border-light)',
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                                            <div className="avatar avatar-sm">
                                                {memberMap[record.user_id]?.first_name?.[0]}{memberMap[record.user_id]?.last_name?.[0]}
                                            </div>
                                            <div>
                                                <p style={{ fontWeight: '500', margin: 0, fontSize: 'var(--text-sm)' }}>
                                                    {memberMap[record.user_id]?.first_name} {memberMap[record.user_id]?.last_name}
                                                </p>
                                                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--text-tertiary)', margin: 0 }}>
                                                    {new Date(record.check_in_time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                                                    {record.checked_in_by && ' • By admin'}
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => removeCheckIn(record.id)}
                                            style={{ color: 'var(--color-error)' }}
                                        >
                                            Remove
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
