import type { CurveMode } from './curveValuesConversion';
import { NumberInput } from './NumberInput';
import { Segmented } from './Segmented';

const FORMATS = [
    { value: 'segments', label: 'Segments' },
    { value: 'values', label: 'Values' },
] as const;

/** The curve toolbar: the stored format (Segments or Values) and, for segments, the rounding. */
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
    const current: CurveMode = segmented ? 'segments' : 'values';
    return (
        <div className="curve-toolbar">
            {/* Switching formats back and forth without edits restores the original exactly. */}
            <Segmented<CurveMode>
                label={`${fieldLabel} stored format`}
                value={current}
                options={FORMATS}
                onChange={(next) => {
                    if (next !== current) onModeChange(next);
                }}
            />
            {segmented && (
                <label className="curve-round">
                    <span>Round</span>
                    <NumberInput
                        aria-label={`${fieldLabel} rounding digits`}
                        step={1}
                        constraints={{ min: 0, max: 12 }}
                        allowEmpty
                        placeholder="—"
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
