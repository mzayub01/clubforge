#!/usr/bin/env node
// ===============================================
// ClubForge - Tests for the member category rule (no DB)
//
//   node scripts/test-member-category.mjs
//
// Transpiles src/lib/member-category.ts (pure, no imports) and runs it against
// hand-built profiles and membership rows. Exit code 1 on failure.
// ===============================================
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src/lib/member-category.ts'), 'utf8');
const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tmp = path.join(os.tmpdir(), `member-category-${process.pid}.mjs`);
fs.writeFileSync(tmp, js);
const { ownStanding, categoriseClub, isCurrentPerson, isTrainingMember } = await import(pathToFileURL(tmp).href);
fs.unlinkSync(tmp);

let failed = 0;
const check = (name, actual, expected) => {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n       expected ${JSON.stringify(expected)}\n       actual   ${JSON.stringify(actual)}`}`);
};

const m = (userId, status, over = {}) => ({ user_id: userId, status, stripe_subscription_id: null, end_date: null, ...over });
const p = (id, over = {}) => ({ id: `profile-${id}`, user_id: id, role: 'member', parent_guardian_id: null, ...over });
const childOf = (id, guardian, over = {}) => p(id, { parent_guardian_id: `profile-${guardian}`, ...over });

// ── A person's own memberships ─────────────────────────────
check('no rows → none', ownStanding([]).state, 'none');
check('null rows → none', ownStanding(null).state, 'none');
check('active wins over everything else',
    ownStanding([m('a', 'cancelled', { end_date: '2026-01-01' }), m('a', 'pending'), m('a', 'active')]).state, 'active');
check('pending without a subscription → sign-up not completed',
    ownStanding([m('a', 'pending')]).paymentDue, 'signup_incomplete');
check('pending with a subscription → payment failed',
    ownStanding([m('a', 'pending', { stripe_subscription_id: 'sub_1' })]).paymentDue, 'payment_failed');
check('pending beats an older cancelled membership',
    ownStanding([m('a', 'cancelled', { end_date: '2026-01-01' }), m('a', 'pending')]).state, 'payment_due');
check('cancelled → ended, with the end date', (() => {
    const s = ownStanding([m('a', 'cancelled', { end_date: '2026-10-12' })]);
    return [s.state, s.endedOn];
})(), ['ended', '2026-10-12']);
check('inactive counts as ended too', ownStanding([m('a', 'inactive', { end_date: '2026-09-01' })]).state, 'ended');
check('latest end date is used when several memberships ended',
    ownStanding([m('a', 'cancelled', { end_date: '2026-03-01' }), m('a', 'inactive', { end_date: '2026-10-30' })]).endedOn, '2026-10-30');
check('ended without a recorded date → endedOn null', ownStanding([m('a', 'cancelled')]).endedOn, null);
check('timestamps are cut to a date', ownStanding([m('a', 'cancelled', { end_date: '2026-10-12T09:30:00Z' })]).endedOn, '2026-10-12');
check('a waitlist row alone is not a membership', ownStanding([m('a', 'waitlist')]).state, 'none');

// ── Whole club ─────────────────────────────────────────────
const profiles = [
    p('active'),
    p('failed'),
    p('unpaid'),
    p('left'),
    p('never'),
    p('instructor', { role: 'instructor' }),
    p('instructor-left', { role: 'instructor' }),
    p('admin-member', { role: 'admin' }),

    p('mum-current'), childOf('kid-active', 'mum-current'), childOf('kid-left-a', 'mum-current'),
    p('dad-all-left'), childOf('kid-left-b', 'dad-all-left'), childOf('kid-left-c', 'dad-all-left'),
    p('parent-not-joined'), childOf('kid-never', 'parent-not-joined'),
    p('parent-left-kid-trains'), childOf('kid-active-2', 'parent-left-kid-trains'),
    p('parent-trains'), childOf('kid-left-d', 'parent-trains'),
    p('parent-kid-unpaid'), childOf('kid-unpaid', 'parent-kid-unpaid'),
    p('parent-mixed'), childOf('kid-left-e', 'parent-mixed'), childOf('kid-never-2', 'parent-mixed'),
];
const memberships = [
    m('active', 'active', { stripe_subscription_id: 'sub_a' }),
    m('failed', 'pending', { stripe_subscription_id: 'sub_f' }),
    m('unpaid', 'pending'),
    m('left', 'cancelled', { end_date: '2026-10-12' }),
    m('instructor-left', 'cancelled', { end_date: '2026-02-01' }),
    m('admin-member', 'active'),
    m('kid-active', 'active'),
    m('kid-left-a', 'cancelled', { end_date: '2026-08-01' }),
    m('kid-left-b', 'cancelled', { end_date: '2026-06-30' }),
    m('kid-left-c', 'inactive', { end_date: '2026-09-15' }),
    m('parent-left-kid-trains', 'cancelled', { end_date: '2026-04-01' }),
    m('kid-active-2', 'active'),
    m('parent-trains', 'active'),
    m('kid-left-d', 'cancelled', { end_date: '2026-05-05' }),
    m('kid-unpaid', 'pending'),
    m('kid-left-e', 'cancelled', { end_date: '2026-07-07' }),
    m('orphan-row', 'active'), // membership without a profile: ignored
];

const club = categoriseClub(profiles, memberships);
const cat = id => { const c = club.get(id); return c ? [c.category, c.reason] : null; };

check('one result per profile', club.size, profiles.length);
check('active member', cat('active'), ['active', 'own']);
check('failed payment', [cat('failed'), club.get('failed').paymentDue], [['payment_due', 'own'], 'payment_failed']);
check('never paid', [cat('unpaid'), club.get('unpaid').paymentDue], [['payment_due', 'own'], 'signup_incomplete']);
check('cancelled member → former', [cat('left'), club.get('left').endedOn], [['former', 'own'], '2026-10-12']);
check('registered, never chose a plan', cat('never'), ['not_member', 'never_joined']);
check('instructor without a membership is staff', cat('instructor'), ['not_member', 'staff']);
check('instructor whose old membership ended stays staff, not former', cat('instructor-left'), ['not_member', 'staff']);
check('admin who also pays is an active member', cat('admin-member'), ['active', 'own']);

check('guardian with a current child stays current', cat('mum-current'), ['not_member', 'guardian']);
check('child who left is former even though a sibling trains', cat('kid-left-a'), ['former', 'own']);
check('guardian whose children have all left follows them',
    [cat('dad-all-left'), club.get('dad-all-left').endedOn], [['former', 'guardian_of_former'], '2026-09-15']);
check('guardian whose child never joined is not a former member', cat('parent-not-joined'), ['not_member', 'guardian']);
check('parent who stopped training while their child carries on stays current', cat('parent-left-kid-trains'), ['not_member', 'guardian']);
check('parent who trains is active whatever their children did', cat('parent-trains'), ['active', 'own']);
check('guardian of a child with payment due stays current', cat('parent-kid-unpaid'), ['not_member', 'guardian']);
check('guardian with one child who left and one who never joined follows the one who left', cat('parent-mixed'), ['former', 'guardian_of_former']);

// ── Who shows where ────────────────────────────────────────
const ids = fn => profiles.map(x => x.user_id).filter(id => fn(club.get(id)));
check('check-in list holds people who train',
    ids(isTrainingMember),
    ['active', 'failed', 'unpaid', 'admin-member', 'kid-active', 'kid-active-2', 'parent-trains', 'kid-unpaid']);
check('former members are the only people outside the current list',
    profiles.map(x => x.user_id).filter(id => !isCurrentPerson(club.get(id))),
    ['left', 'kid-left-a', 'dad-all-left', 'kid-left-b', 'kid-left-c', 'kid-left-d', 'parent-mixed', 'kid-left-e']);
check('unknown person is neither current nor training', [isCurrentPerson(undefined), isTrainingMember(null)], [false, false]);

const counts = {};
for (const c of club.values()) counts[c.category] = (counts[c.category] || 0) + 1;
check('categories are exclusive and add up',
    [counts, Object.values(counts).reduce((a, b) => a + b, 0)],
    [{ active: 5, payment_due: 3, former: 8, not_member: 9 }, 25]);

console.log(`\n${failed === 0 ? 'All checks passed' : `${failed} check(s) FAILED`}`);
process.exit(failed ? 1 : 0);
