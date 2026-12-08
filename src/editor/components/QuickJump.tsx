import { useState } from 'react';
import { isRecord, movementSpec, statRegistry } from '../../core';
import { useEditor } from '../state/store';
import { entityRowKeys, identityKey, type ChangeTarget } from '../state/editing';
import { statFilePath } from '../state/paths';
import { isMovementView } from '../state/views';
import { Modal } from './Modal';
import { collectionLabel } from './textFormat';
export function QuickJump({
    onClose,
    onGo,
}: {
    onClose(): void;
    onGo(target: ChangeTarget): void;
}) {
    const { values } = useEditor(),
        [query, setQuery] = useState('');
    const options = [...statRegistry, movementSpec]
        .flatMap((spec) => {
            const filePath = statFilePath(values, spec.name),
                file = filePath && values[filePath];
            return [
                {
                    stat: spec.name,
                    tab: 'Fields',
                    field: '',
                    label: `${spec.name} / ${isMovementView(spec) ? 'Rules' : 'Fields'}`,
                },
                { stat: spec.name, tab: 'Text', field: '', label: `${spec.name} / Text` },
                ...Object.entries(spec.collections).flatMap(([tab, entity]) => [
                    {
                        stat: spec.name,
                        tab,
                        field: '',
                        label: `${spec.name} / ${collectionLabel(tab)}`,
                    },
                    ...Array.from(
                        entityRowKeys(
                            isRecord(file) && Array.isArray(file[tab])
                                ? file[tab].filter(isRecord)
                                : [],
                            identityKey(entity),
                        ),
                    ).map(([key, item]) => ({
                        stat: spec.name,
                        tab,
                        field: '',
                        itemKey: key,
                        aliases:
                            entity.aliasesKey && Array.isArray(item[entity.aliasesKey])
                                ? (item[entity.aliasesKey] as unknown[]).join(' ')
                                : '',
                        label: `${spec.name} / ${collectionLabel(tab)} / ${item.Name} ${item[identityKey(entity)]}`,
                    })),
                ]),
            ];
        })
        .filter((option) =>
            `${option.label} ${option.tab} ${'aliases' in option ? option.aliases : ''}`
                .toLowerCase()
                .includes(query.toLowerCase()),
        )
        .slice(0, 80);
    return (
        <Modal title="Quick jump" onClose={onClose}>
            <label>
                Find a stat, tab, item or hash
                <input
                    data-autofocus
                    type="search"
                    value={query}
                    placeholder="Type to navigate…"
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            e.currentTarget
                                .closest('dialog')
                                ?.querySelector<HTMLButtonElement>('.picker-results button')
                                ?.focus();
                        }
                        if (e.key === 'Enter' && options[0]) onGo(options[0]);
                    }}
                />
            </label>
            <div
                className="picker-results"
                onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                        e.preventDefault();
                        const buttons = Array.from(
                            e.currentTarget.querySelectorAll<HTMLButtonElement>('button'),
                        );
                        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                        buttons[
                            (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
                                buttons.length
                        ]?.focus();
                    }
                }}
            >
                {options.map((option, i) => (
                    <button key={i} onClick={() => onGo(option)}>
                        {option.label}
                    </button>
                ))}
                {options.length === 0 && (
                    <p className="empty-state" role="status">
                        No matching items.
                    </p>
                )}
            </div>
            <p className="help">
                Ctrl+K to jump · / to filter collection · Alt+↑ / Alt+↓ to review changes · F8 next
                issue
            </p>
        </Modal>
    );
}
