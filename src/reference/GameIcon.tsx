import { useState, type CSSProperties } from 'react';
import type { Icon } from './icons';

interface Props {
    icon: Icon | undefined;
    /** The item's name. Its initial stands in when there is no icon or the image fails. */
    name: string;
    size?: number;
}

/**
 * An item's Manifest icon in a small bordered square, always beside the item's name, so it is
 * decorative. Class glyphs are masks filled with the text color.
 */
export function GameIcon({ icon, name, size = 18 }: Props) {
    // Remembers the address that failed, so a new icon in the same place gets its own try.
    const [failed, setFailed] = useState<string>();
    const box = { width: size, height: size };
    if (icon?.mask) {
        return (
            <span
                className="game-icon glyph"
                style={{ ...box, '--src': `url("${icon.src}")` } as CSSProperties}
                aria-hidden
            />
        );
    }
    if (!icon || failed === icon.src) {
        return (
            <span
                className="game-icon letter"
                style={{ ...box, lineHeight: size - 2 + 'px' }}
                aria-hidden
            >
                {name[0]}
            </span>
        );
    }
    return (
        <img
            className="game-icon"
            src={icon.src}
            width={size}
            height={size}
            alt=""
            loading="lazy"
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => setFailed(icon.src)}
        />
    );
}
