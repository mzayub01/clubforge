'use client';

import { COOKIE_SETTINGS_EVENT } from '@/lib/marketing-tag';

/** Forgets the visitor's cookie choice and brings the banner back (privacy page). */
export default function CookieSettingsButton() {
    return (
        <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT))}
        >
            Change my cookie choice
        </button>
    );
}
