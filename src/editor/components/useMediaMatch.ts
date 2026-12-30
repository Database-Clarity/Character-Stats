import { useEffect, useState } from 'react';

/** Layout class S: one drill-in column that scrolls as a whole. Keep in sync with styles.css. */
export const PHONE_LAYOUT_QUERY = '(max-width: 699px), (max-height: 500px)';

export function useMediaMatch(query: string): boolean {
    const [matches, setMatches] = useState(
        () => typeof window === 'undefined' || window.matchMedia(query).matches,
    );
    useEffect(() => {
        const media = window.matchMedia(query);
        const update = () => setMatches(media.matches);
        media.addEventListener('change', update);
        update();
        return () => media.removeEventListener('change', update);
    }, [query]);
    return matches;
}
