export default function ToggleRow({ label, sub, on, disabled, onChange }: { label: string; sub?: string; on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-4">
      <div className="flex-1 min-w-0">
        <div className="font-extrabold text-[17px]">{label}</div>
        {sub && <div className="text-[15px] text-muted">{sub}</div>}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
        className="switch disabled:cursor-not-allowed" onClick={() => !disabled && onChange(!on)}>
        <span />
      </button>
    </div>
  );
}
