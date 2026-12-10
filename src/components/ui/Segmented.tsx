interface SegmentedProps {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Pale segmented control (RelayPay system, Dec 9 2026): a
 * --glass-strong pill container with a white selected pill. Styles
 * live in globals.css (.vf-seg / .vf-seg-btn / .vf-seg-btn-on).
 */
export function Segmented({
  options,
  value,
  onChange,
  ariaLabel,
  disabled = false,
  className = "",
}: SegmentedProps) {
  return (
    <div className={"vf-seg " + className} role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            disabled={disabled}
            aria-pressed={active}
            className={
              "vf-seg-btn pressable " + (active ? "vf-seg-btn-on" : "")
            }
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
