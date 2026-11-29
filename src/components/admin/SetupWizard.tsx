'use client';

// ===============================================
// ClubForge — Setup guide (admin dashboard)
//
// What a new club owner sees first. A numbered list in the order that works,
// with ONE step open at a time: what to do, why, how long, and a button.
// Steps and their ticks come from /api/admin/setup-progress (the club's real
// data). Hiding the guide leaves a one-line bar so it can be brought back.
// ===============================================

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import s from './SetupWizard.module.css';

interface SetupStep {
    id: string;
    title: string;
    why: string;
    cta: string;
    href: string;
    minutes: number;
    completed: boolean;
}

interface SetupData {
    steps: SetupStep[];
    completedCount: number;
    totalSteps: number;
    percentage: number;
    minutesLeft: number;
    clubName: string;
    dismissed: boolean;
    allComplete: boolean;
    acknowledged: boolean;
    trialEndsAt: string | null;
}

const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
const minutesText = (n: number) => (n <= 1 ? 'about a minute' : `about ${n} minutes`);

export default function SetupWizard() {
    const [data, setData] = useState<SetupData | null>(null);
    const [hidden, setHidden] = useState(false);
    const [justArrived, setJustArrived] = useState(false);

    useEffect(() => {
        // "?welcome=1" is where signup lands a new owner
        setJustArrived(new URLSearchParams(window.location.search).get('welcome') === '1');
        fetch('/api/admin/setup-progress')
            .then(res => (res.ok ? res.json() : null))
            .then((json: SetupData | null) => {
                if (!json?.steps) return;
                setData(json);
                setHidden(json.dismissed);
            })
            .catch(err => console.error('Failed to fetch setup progress:', err));
    }, []);

    const post = (action: 'dismiss' | 'reopen' | 'complete') =>
        fetch('/api/admin/setup-progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action }),
        }).catch(err => console.error('Failed to update setup guide:', err));

    if (!data) return null;

    // ---- Everything done: say so once, then get out of the way
    if (data.allComplete) {
        if (data.acknowledged || hidden) return null;
        return (
            <section className={s.guide} aria-label="Setup guide">
                <h2 className={s.title}>{data.clubName} is ready for members</h2>
                <p className={s.sub}>Everything is set up. Share your joining link whenever you are ready.</p>
                <div className={s.readyActions}>
                    <Link href="/admin/invite" className={s.action}>Invite members <ArrowRight size={16} aria-hidden="true" /></Link>
                    <button type="button" className={s.hide} onClick={() => { setHidden(true); post('complete'); }}>Close</button>
                </div>
            </section>
        );
    }

    // ---- Hidden by the owner: keep a way back
    if (hidden) {
        return (
            <div className={s.collapsed}>
                <span><strong>Setup guide</strong> · {data.completedCount} of {data.totalSteps} done</span>
                <button type="button" className={s.hide} onClick={() => { setHidden(false); post('reopen'); }}>Show setup guide</button>
            </div>
        );
    }

    const next = data.steps.find(step => !step.completed);

    return (
        <section className={s.guide} aria-label="Setup guide">
            {justArrived && (
                <p className={s.welcome}>
                    <strong>Welcome to ClubForge. {data.clubName} is set up.</strong>{' '}
                    {data.trialEndsAt ? `Your free trial runs until ${longDate(data.trialEndsAt)}. ` : ''}
                    Follow the steps below to get ready for your members.
                </p>
            )}

            <div className={s.head}>
                <div>
                    <h2 className={s.title}>Get {data.clubName} ready for members</h2>
                    <p className={s.sub}>
                        {data.completedCount} of {data.totalSteps} done
                        {data.minutesLeft > 0 ? ` · ${minutesText(data.minutesLeft)} left` : ''}
                        . Do them in order, or come back any time.
                    </p>
                </div>
                <button type="button" className={s.hide} onClick={() => { setHidden(true); post('dismiss'); }}>Hide guide</button>
            </div>

            <div className={s.bar} role="progressbar" aria-valuemin={0} aria-valuemax={data.totalSteps} aria-valuenow={data.completedCount} aria-label="Setup progress">
                <div className={s.barFill} style={{ width: `${Math.max(data.percentage, 4)}%` }} />
            </div>

            <ol className={s.steps}>
                {data.steps.map((step, index) => {
                    if (step.completed) {
                        return (
                            <li key={step.id} className={`${s.step} ${s.stepDone}`}>
                                <div className={s.row}>
                                    <span className={`${s.mark} ${s.markDone}`} aria-hidden="true"><Check size={16} /></span>
                                    <div className={s.text}>
                                        <p className={s.stepTitle}>{step.title}</p>
                                        {step.id === 'grading' && <p className={s.why}>{step.why}</p>}
                                    </div>
                                    <span className={s.doneTag}>Done</span>
                                </div>
                            </li>
                        );
                    }

                    if (next?.id === step.id) {
                        return (
                            <li key={step.id} className={`${s.step} ${s.next}`}>
                                <div className={s.row}>
                                    <span className={`${s.mark} ${s.markNext}`} aria-hidden="true">{index + 1}</span>
                                    <div className={s.text}>
                                        <p className={s.stepTitle}>{step.title}</p>
                                        <p className={s.why}>{step.why}</p>
                                    </div>
                                </div>
                                <div className={s.nextBody}>
                                    <Link href={step.href} className={s.action}>{step.cta} <ArrowRight size={16} aria-hidden="true" /></Link>
                                    <span className={s.time}>Takes {minutesText(step.minutes)}</span>
                                </div>
                            </li>
                        );
                    }

                    return (
                        <li key={step.id} className={s.step}>
                            <Link href={step.href} className={s.row}>
                                <span className={s.mark} aria-hidden="true">{index + 1}</span>
                                <div className={s.text}>
                                    <p className={s.stepTitle}>{step.title}</p>
                                    <p className={s.why}>{step.why}</p>
                                </div>
                                <span className={s.go}><span>Start</span> <ArrowRight size={16} aria-hidden="true" /></span>
                            </Link>
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}
