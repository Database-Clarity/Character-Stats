/**
 * Display-only number formatting. Core calculators return exact values; round them only where
 * they are shown.
 */

/**
 * Rounds half away from zero at `decimals` places and prints exactly that many decimals.
 * `toFixed` alone rounds the binary value, so `7.225` (stored as 7.22499…) would print `7.22`.
 */
export function formatDecimal(value: number, decimals: number): string {
    const factor = 10 ** decimals;
    const rounded =
        Math.round((value + Number.EPSILON * Math.max(1, Math.abs(value))) * factor) / factor;
    return rounded.toFixed(decimals);
}

/** A rounded value without trailing zeros: `trimDecimal(0.9000001, 3)` is `0.9`. */
export const trimDecimal = (value: number, decimals: number) =>
    String(Number(formatDecimal(value, decimals)));

/** Movement speeds and jump heights in meters (per second), always with two decimals. */
export const formatMovementSpeed = (speed: number) => formatDecimal(speed, 2);

/** Strips floating-point noise for an "exact value" readout: `0.9900000000000001` → `0.99`. */
export const cleanNumber = (value: number) => Number(value.toPrecision(6));
