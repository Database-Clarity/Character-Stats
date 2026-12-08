import type { CurveMode } from './curveValuesConversion';
import { NumberInput } from './NumberInput';

export default function CurveModeToggle({
    segmented,
    round,
    roundChanged,
    fieldLabel,
    onModeChange,
    onRoundChange,
}: {
    segmented: boolean;
    round: string;
    roundChanged: boolean;
    fieldLabel: string;
    onModeChange(mode: CurveMode): void;
    onRoundChange(round: number | undefined): void;
}) {
    return (
        <div className="curve-toolbar">
            {/* Switching formats back and forth without edits restores the original exactly. */}
            <div className="toolbar" role="group" aria-label={`${fieldLabel} stored format`}>
                <button
                    aria-pressed={segmented}
                    onClick={() => !segmented && onModeChange('segments')}
                >
                    Segments
                </button>
                <button
                    aria-pressed={!segmented}
                    onClick={() => segmented && onModeChange('values')}
                >
                    Values
                </button>
            </div>
            {segmented && (
                <label className="inline rounding">
                    Rounding digits
                    <NumberInput
                        aria-label={`${fieldLabel} rounding digits`}
                        step={1}
                        constraints={{ min: 0, max: 12 }}
                        allowEmpty
                        inputMode="numeric"
                        data-changed={roundChanged || undefined}
                        value={round}
                        onChangeValue={(raw) => onRoundChange(raw === '' ? undefined : Number(raw))}
                    />
                </label>
            )}
        </div>
    );
}
