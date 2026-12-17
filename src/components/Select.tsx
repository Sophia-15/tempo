import { useId } from 'react';
import ReactSelect from 'react-select';

type Option<T> = { value: T; label: string };

interface SelectProps<T extends string | number> {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  showLabel?: boolean;
}

export default function Select<T extends string | number>({
  label, options, value, onChange, disabled, showLabel,
}: SelectProps<T>) {
  const id = useId();
  return (
    <div className="min-w-0 font-bold" onKeyDown={e => {
      // Escape dismisses the open menu before the surrounding dialog.
      if (e.key === 'Escape' && e.defaultPrevented) e.stopPropagation();
    }}>
      <label htmlFor={id} className={showLabel ? 'block mb-2' : 'sr-only'}>{label}</label>
      <ReactSelect<Option<T>, false>
        inputId={id}
        options={options}
        value={options.find(option => option.value === value) ?? null}
        getOptionValue={option => String(option.value)}
        onChange={option => { if (option) onChange(option.value); }}
        isDisabled={disabled}
        isSearchable={false}
        menuPortalTarget={document.body}
        menuPosition="fixed"
        menuPlacement="auto"
        unstyled
        styles={{ menuPortal: base => ({ ...base, zIndex: 60 }) }}
        classNames={{
          control: ({ isFocused, isDisabled }) => [
            'min-h-12 rounded-xl bg-card border-2 px-3 py-2 gap-1 text-ink',
            isFocused ? 'border-cobalt' : 'border-line',
            isDisabled ? 'opacity-50' : '!cursor-pointer hover:border-[var(--line-strong)]',
          ].join(' '),
          dropdownIndicator: () => 'text-muted',
          menu: () => 'my-1 rounded-xl border-2 border-line bg-card p-1 shadow-lg font-bold text-ink',
          option: ({ isFocused, isSelected }) => [
            'rounded-lg px-3 py-2 !cursor-pointer break-words',
            isSelected ? 'bg-cobalt-tint text-[var(--cobalt-text)]' : isFocused ? 'bg-card-soft' : '',
          ].join(' '),
        }}
      />
    </div>
  );
}
