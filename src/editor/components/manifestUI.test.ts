import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ManifestEntry, ManifestStatus } from '../manifest';
import {
    currentPickerEntry,
    HashIdentity,
    ManifestPicker,
    ManifestStatusBadge,
    manifestBadgeState,
} from './ManifestUI';

const manifest = vi.hoisted(() => ({
    status: { state: 'disabled', reason: 'No API key' } as ManifestStatus,
    entries: [] as ManifestEntry[],
}));
vi.mock('../manifest', async (original) => ({
    ...(await original<typeof import('../manifest')>()),
    useManifest: () => ({
        status: manifest.status,
        lookup: () => undefined,
        search: () => [],
        searchGroups: () => [manifest.entries],
        subclasses: () => [],
        refresh: () => {},
    }),
}));

function picker() {
    return renderToStaticMarkup(
        createElement(ManifestPicker, {
            title: 'Add',
            onPick: () => {},
            onClose: () => {},
            onCreateBlank: () => {},
            filter: () => true,
        }),
    );
}

describe('manifest availability and picker states', () => {
    it('shows hashes after names in compact identities and preserves full identity details', () => {
        const compact = renderToStaticMarkup(
            createElement(HashIdentity, { hash: 123456, name: 'Shared name', compact: true }),
        );
        expect(compact).toContain(
            '<span title="Shared name">Shared name</span><small class="mono muted identity-hash" title="123456">123456</small>',
        );

        const full = renderToStaticMarkup(
            createElement(HashIdentity, { hash: 123456, name: 'Shared name' }),
        );
        expect(full).toContain('class="mono muted identity-hash"');
        expect(full).toContain('123456');
    });
    it('shows the disabled reason without a retry button and offers a blank draft', () => {
        manifest.status = { state: 'disabled', reason: 'No API key' };
        const badge = renderToStaticMarkup(createElement(ManifestStatusBadge));
        expect(badge).toContain('No API key');
        expect(badge).not.toContain('Retry');
        expect(badge).not.toContain('Refresh manifest</button>');
        expect(picker()).toContain('Create blank draft');
        expect(picker()).not.toContain('No matching entries');
    });
    it('reserves retry for errors and distinguishes loading from no matches', () => {
        manifest.status = { state: 'error', error: 'Network unavailable' };
        const badge = renderToStaticMarkup(createElement(ManifestStatusBadge));
        expect(badge).toContain('>Retry</button>');
        expect(badge).toContain('Manifest unavailable: Network unavailable');
        expect(picker()).toContain('Network unavailable');
        expect(picker()).toContain('Create blank draft');
        manifest.status = { state: 'loading', step: 'Downloading items' };
        expect(picker()).toContain('Manifest loading: Downloading items');
        expect(picker()).not.toContain('No matching entries');
    });
    it('shows the ready badge as a status with the refresh action in its popover', () => {
        manifest.status = { state: 'ready', version: 'test' };
        const badge = renderToStaticMarkup(createElement(ManifestStatusBadge));
        expect(badge).toContain('aria-label="Manifest status: Manifest test is ready."');
        expect(badge).toContain('>Refresh manifest</button>');
        expect(badge).not.toContain('↻');
    });
    it('keeps the top-bar manifest text short for every state, so the toolbar never resizes', () => {
        const states: ManifestStatus[] = [
            { state: 'disabled', reason: 'No API key' },
            { state: 'loading', step: 'Checking local cache' },
            { state: 'loading', step: 'Building compact index', progress: 45 },
            { state: 'ready', version: 'v', refreshing: true },
            { state: 'ready', version: 'v', refreshError: 'HTTP 500' },
            { state: 'ready', version: 'v' },
            { state: 'error', error: 'Network unavailable' },
        ];
        for (const status of states)
            expect(manifestBadgeState(status).text.length).toBeLessThanOrEqual(8);
        expect(manifestBadgeState(states[2]!).text).toBe('45%');
    });
    it('uses one search box with suggested and other groups, without a search-all checkbox', () => {
        manifest.status = { state: 'ready', version: 'test' };
        const html = picker();
        expect(html.match(/type="search"/g)).toHaveLength(1);
        expect(html).toContain('Suggested');
        expect(html).toContain('Other matches');
        expect(html).toContain('No matching entries');
        expect(html).not.toContain('type="checkbox"');
    });

    it('shows cached results and their alternate hashes when a refresh fails', () => {
        manifest.status = { state: 'ready', version: 'cached-v1', refreshError: 'Network error' };
        manifest.entries = [
            { table: 'item', hash: 12345, name: 'Shared name' },
            { table: 'item', hash: 67890, name: 'Shared name' },
        ];
        try {
            const html = picker();
            expect(html).toContain(
                'Using cached manifest cached-v1. Refresh failed (Network error).',
            );
            expect(html).toContain('12345');
            expect(html).toContain('67890');
            expect(html).not.toContain('Create blank draft');
        } finally {
            manifest.entries = [];
        }
    });

    it('blocks Enter selection until displayed results match the live input', () => {
        const previous = { table: 'item', hash: 12345, name: 'Old' } as const;
        const next = { table: 'item', hash: 67890, name: 'New' } as const;
        expect(currentPickerEntry('67890', 'old', [[previous]])).toBeUndefined();
        expect(currentPickerEntry('67890', '67890', [[], [next]])).toBe(next);
        expect(currentPickerEntry('67890', '67890', [])).toBeUndefined();
    });
});
