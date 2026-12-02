import { describe, expect, it } from 'vitest';
import type { WorkflowRun } from '../github/client';
import { publishRunMessage } from './PublishDialog';

describe('publish run status', () => {
    const dispatched = Date.parse('2026-01-01T10:00:00Z');
    const run = (created_at: string): WorkflowRun => ({
        id: 1,
        html_url: '',
        display_title: 'Data build',
        status: 'queued',
        conclusion: null,
        created_at,
    });

    it('reports the lookup while waiting for GitHub', () => {
        expect(publishRunMessage('loading', [], dispatched)).toBe('Checking for the workflow run…');
    });

    it('distinguishes a missing new run from older runs and a failed lookup', () => {
        expect(publishRunMessage('loaded', [], dispatched)).toContain('hasn’t appeared yet');
        expect(publishRunMessage('loaded', [run('2026-01-01T09:00:00Z')], dispatched)).toContain(
            'hasn’t appeared yet',
        );
        expect(publishRunMessage('loaded', [run('2026-01-01T10:00:01Z')], dispatched)).toBe(
            'Recent workflow runs loaded.',
        );
        expect(publishRunMessage('error', [], dispatched)).toContain(
            'Could not load workflow runs',
        );
    });
});
