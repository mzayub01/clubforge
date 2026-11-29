import { Metadata } from 'next';

// Claims here must match the signup itself: a card IS taken at signup (charged
// only after the 14-day trial) and there is no free tier.
export const metadata: Metadata = {
    title: 'Start Your Free Trial — Set Up Your Club in Minutes',
    description: 'Create your ClubForge account and set up your club in a few minutes. Free for 14 days, not charged until your trial ends, cancel any time. Belt tracking, class scheduling, membership payments and more.',
    alternates: {
        canonical: 'https://clubforgehq.com/get-started',
    },
    openGraph: {
        title: 'Start Your Free Trial — ClubForge',
        description: 'Set up your club on ClubForge in a few minutes. Free for 14 days, cancel any time.',
        url: 'https://clubforgehq.com/get-started',
    },
    keywords: [
        'ClubForge sign up',
        'martial arts software free trial',
        'gym management software free trial',
        'start martial arts club software',
        'club management software',
    ],
};

export default function GetStartedLayout({ children }: { children: React.ReactNode }) {
    return children;
}
