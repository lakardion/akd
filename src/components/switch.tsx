export const Switch = ({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <button
    type="button"
    role="switch"
    aria-label={label}
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="h-4 w-8 rounded-full bg-gray-400 p-0.5 transition-colors aria-checked:bg-green-500"
  >
    <span
      className={`block size-3 rounded-full bg-gray-100 transition-transform ${checked ? 'translate-x-4' : ''}`}
    />
  </button>
);
