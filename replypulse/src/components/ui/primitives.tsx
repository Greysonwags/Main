import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ChevronDown, Star } from 'lucide-react';
import type { Platform, Rating } from '../../types';
import { platformLabel } from '../../data/businesses';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

const BUTTON = {
  primary: 'bg-ink text-white hover:bg-[#2b2f36] disabled:bg-edge disabled:text-mute',
  secondary: 'border border-edge bg-panel text-ink shadow-lift hover:bg-wash disabled:text-mute',
  quiet: 'text-body hover:bg-ink/5 hover:text-ink disabled:text-mute',
};

export function Button({
  variant = 'secondary',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTON }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed pointer-coarse:min-h-11',
        BUTTON[variant],
        className,
      )}
    />
  );
}

export function Stars({ rating, size = 13 }: { rating: Rating; size?: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5 stars`} className="inline-flex gap-px">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} strokeWidth={1.75} className={n <= rating ? 'fill-star text-star' : 'fill-line text-edge'} />
      ))}
    </span>
  );
}

const MARKS: Record<Platform, { letter: string; color: string }> = {
  google: { letter: 'G', color: '#1a73e8' },
  yelp: { letter: 'y', color: '#c41200' },
  facebook: { letter: 'f', color: '#0866ff' },
};

/** Letter mark, not the official logo. Swap in brand assets once you have permission. */
export function PlatformMark({ platform, size = 20 }: { platform: Platform; size?: number }) {
  const mark = MARKS[platform];
  return (
    <span
      role="img"
      aria-label={platformLabel(platform)}
      title={platformLabel(platform)}
      className="inline-grid shrink-0 place-items-center rounded-[5px] leading-none font-bold text-white"
      style={{ width: size, height: size, background: mark.color, fontSize: size * 0.62 }}
    >
      {mark.letter}
    </span>
  );
}

const BADGE = {
  urgent: 'bg-urgent-wash text-urgent',
  wait: 'bg-wait-wash text-wait',
  good: 'bg-good-wash text-good',
  gold: 'bg-gold-wash text-gold',
  plain: 'bg-wash text-body border border-line',
};

export function Badge({ tone, icon, children }: { tone: keyof typeof BADGE; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={cx('inline-flex h-[22px] items-center gap-1 rounded px-1.5 text-[13px] font-medium whitespace-nowrap', BADGE[tone])}>
      {icon}
      {children}
    </span>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative h-[22px] w-9 shrink-0 rounded-full transition-colors after:absolute after:-inset-2.5 after:content-[""]',
        checked ? 'bg-accent' : 'bg-[#a4a9b2]',
      )}
    >
      <span className={cx('absolute top-[3px] left-[3px] size-4 rounded-full bg-white shadow-lift transition-transform', checked && 'translate-x-3.5')} />
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-[13px] text-mute">{hint}</p>}
    </div>
  );
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (next: T) => void;
  options: { id: T; label: string }[];
  label: string;
  className?: string;
}) {
  return (
    <span className={cx('relative inline-block', className)}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="field h-9 appearance-none truncate py-0 pr-7 pointer-coarse:h-11"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-mute" />
    </span>
  );
}

/** One choice out of a few, shown side by side. Arrow keys move between them. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (next: T) => void;
  options: { id: T; label: ReactNode }[];
  label: string;
  className?: string;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={cx('grid gap-0.5 rounded-lg bg-[#eceef1] p-0.5 sm:flex sm:*:flex-auto', className)}>
      {options.map((o) => (
        <label
          key={o.id}
          className={cx(
            'flex min-h-8 cursor-pointer items-center justify-center rounded-md px-2 text-center leading-tight font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent pointer-coarse:min-h-10',
            o.id === value ? 'bg-panel text-ink shadow-lift' : 'text-body hover:text-ink',
          )}
        >
          <input type="radio" name={name} className="sr-only" checked={o.id === value} onChange={() => onChange(o.id)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}

/** Dropdown panel that closes on Escape, on an outside click, and after a choice. */
export function Popover({
  trigger,
  children,
  align = 'left',
  width = 'w-72',
  label,
  triggerClass,
}: {
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  width?: string;
  label: string;
  triggerClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      close();
    }
    if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const items = [...(root.current?.querySelectorAll<HTMLElement>('[data-item]:not(:disabled)') ?? [])];
      if (!items.length) return;
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const at = items.indexOf(document.activeElement as HTMLElement);
      items[(at + step + items.length) % items.length].focus();
    }
  };

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button ref={button} type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} className={triggerClass}>
        {trigger}
      </button>
      {open && (
        <div
          className={cx(
            'animate-rise absolute top-full z-40 mt-1.5 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-panel p-1.5 text-left shadow-float',
            width,
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 px-6 py-14 text-center">
      <span className="text-mute">{icon}</span>
      <p className="text-[15px] font-semibold">{title}</p>
      <div className="max-w-xs text-body">{children}</div>
    </div>
  );
}
