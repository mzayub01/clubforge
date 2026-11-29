import * as React from 'react';
import { Text, Link, Hr } from '@react-email/components';
import { BaseEmailLayout, baseStyles } from './base-layout';

interface SubscriptionActivatedEmailProps {
    firstName: string;
    clubName: string;
    planName: string;           // e.g. "Pro"
    price: string;              // e.g. "£129/month"
    trialEndDate: string;       // e.g. "13 March 2026"
    /** The club's own address, e.g. https://sams-karate.clubforgehq.com */
    clubUrl?: string;
    dashboardUrl?: string;
    features: string[];         // e.g. ["Up to 750 members", "3 locations", ...]
}

export function SubscriptionActivatedEmail({
    firstName,
    clubName,
    planName,
    price,
    trialEndDate,
    clubUrl,
    dashboardUrl = 'https://clubforgehq.com/admin',
    features,
}: SubscriptionActivatedEmailProps) {
    const clubAddress = clubUrl ? clubUrl.replace(/^https?:\/\//, '') : null;
    return (
        <BaseEmailLayout previewText={`${clubName} is set up. Keep this email: it has your sign-in link.`}>
            <Text style={baseStyles.heading}>
                {clubName} is set up
            </Text>

            <Text style={baseStyles.text}>
                Hi {firstName},
            </Text>

            <Text style={baseStyles.text}>
                <strong>{clubName}</strong> is ready on ClubForge and your free trial has started.
                Keep this email: it has the link you sign in with.
            </Text>

            {clubAddress && (
                <div style={{
                    backgroundColor: '#f8f9fa',
                    borderRadius: '8px',
                    padding: '16px',
                    marginBottom: '16px',
                }}>
                    <Text style={{ ...baseStyles.text, margin: '0 0 4px', fontWeight: '600' }}>
                        Your club&apos;s web address
                    </Text>
                    <Text style={{ ...baseStyles.text, margin: '0 0 8px' }}>
                        <Link href={clubUrl}>{clubAddress}</Link>
                    </Text>
                    <Text style={{ ...baseStyles.text, margin: 0 }}>
                        You sign in here with your email and the password you chose. Your members will use the same address to join and to sign in.
                    </Text>
                </div>
            )}

            <div style={baseStyles.buttonContainer}>
                <Link href={dashboardUrl} style={baseStyles.button}>
                    Sign in to {clubName}
                </Link>
            </div>

            <Text style={baseStyles.text}>
                When you sign in you will see a short setup guide: add your address, your membership prices and your first class, then invite your members. Most clubs finish it in about 15 minutes.
            </Text>

            <Hr style={{ borderColor: '#e5e5e5', margin: '24px 0' }} />

            <Text style={{ ...baseStyles.text, fontWeight: '600' }}>
                Your plan
            </Text>

            <div style={{
                backgroundColor: '#f8f9fa',
                borderRadius: '8px',
                padding: '16px',
                marginBottom: '16px',
            }}>
                <Text style={{ ...baseStyles.text, margin: '0 0 8px' }}>
                    <strong>Plan:</strong> {planName}
                </Text>
                <Text style={{ ...baseStyles.text, margin: '0 0 8px' }}>
                    <strong>Free trial:</strong> 14 days (ends {trialEndDate})
                </Text>
                <Text style={{ ...baseStyles.text, margin: 0 }}>
                    <strong>After the trial:</strong> {price}
                </Text>
            </div>

            <Text style={{ ...baseStyles.text, fontWeight: '600' }}>
                What is included
            </Text>

            <Text style={{ ...baseStyles.text, paddingLeft: '8px' }}>
                {features.map((feature, i) => (
                    <React.Fragment key={i}>
                        ✅ {feature}
                        {i < features.length - 1 && <br />}
                    </React.Fragment>
                ))}
            </Text>

            <Text style={baseStyles.text}>
                Your card will not be charged until the trial ends on <strong>{trialEndDate}</strong>.
                You can change or cancel your plan at any time under Settings, then Plan.
            </Text>

            <Text style={baseStyles.text}>
                Stuck on anything? Reply to this email and we will help you get set up.
            </Text>

            <Text style={baseStyles.text}>
                <strong>The ClubForge Team</strong>
            </Text>
        </BaseEmailLayout>
    );
}

/**
 * Render subscription activated email to HTML string
 */
export function renderSubscriptionActivatedEmail(props: SubscriptionActivatedEmailProps): string {
    const { renderToStaticMarkup } = require('react-dom/server');
    return renderToStaticMarkup(<SubscriptionActivatedEmail {...props} />);
}
