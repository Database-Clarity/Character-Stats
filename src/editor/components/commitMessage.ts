import type { EditorChange } from '../state/editing';

/**
 * A prefilled, public-safe commit message for the Review → Save handoff: stat and entity names
 * only (no values, paths or internal identifiers). `Update Class: Arbor Warden, Icefall Mantle`,
 * `Update Class (3 items) and Grenade (2 items)`, or `Update Class, Grenade and Movement`.
 */
export function commitMessage(changes: readonly Pick<EditorChange, 'stat' | 'item'>[]): string {
    const stats = [...new Set(changes.map((change) => change.stat))];
    if (!stats.length) return '';
    const items = (stat: string) => [
        ...new Set(
            changes
                .filter((change) => change.stat === stat && change.item)
                .map((change) => change.item!),
        ),
    ];
    const join = (parts: string[]) =>
        parts.length <= 1
            ? (parts[0] ?? '')
            : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
    if (stats.length === 1) {
        const stat = stats[0]!;
        const names = items(stat);
        if (!names.length) return `Update ${stat}`;
        const shown = names.slice(0, 3);
        return `Update ${stat}: ${shown.join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`;
    }
    if (stats.length <= 3)
        return `Update ${join(
            stats.map((stat) => {
                const count = items(stat).length;
                return count ? `${stat} (${count} item${count === 1 ? '' : 's'})` : stat;
            }),
        )}`;
    return `Update ${join(stats)}`;
}
