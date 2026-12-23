import { useRef } from 'react';
import { inputClasses } from './form/input.tsx';

/** Calls `onSearch` when the user stops typing. */
export function SearchInput({
  label,
  onSearch,
}: {
  label: string;
  onSearch: (query: string) => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <input
      type="search"
      aria-label={label}
      placeholder={`${label}...`}
      className={inputClasses}
      onChange={(e) => {
        const query = e.target.value;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => onSearch(query), 300);
      }}
    />
  );
}
