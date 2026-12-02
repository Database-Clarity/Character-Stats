// Playable subclasses from the Bungie Manifest, keyed by class and element.
export const subclassHashes = {
    Hunter: {
        Arc: 2328211300,
        Solar: 2240888816,
        Void: 2453351420,
        Stasis: 873720784,
        Strand: 3785442599,
        Prismatic: 4282591831,
    },
    Titan: {
        Arc: 2932390016,
        Solar: 2550323932,
        Void: 2842471112,
        Stasis: 613647804,
        Strand: 242419885,
        Prismatic: 1616346845,
    },
    Warlock: {
        Arc: 3168997075,
        Solar: 3941205951,
        Void: 2849050827,
        Stasis: 3291545503,
        Strand: 4204413574,
        Prismatic: 3893112950,
    },
} as const;

const hashes = new Set<number>(
    Object.values(subclassHashes).flatMap((elements) => Object.values(elements)),
);

export function isSubclassHash(hash: number): boolean {
    return hashes.has(hash);
}
