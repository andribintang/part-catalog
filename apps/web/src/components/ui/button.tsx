import type { ComponentProps } from 'react';
import { LoaderCircle } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700',
  secondary: 'border border-line bg-white text-ink hover:bg-canvas',
  ghost: 'text-ink hover:bg-black/5',
};

interface Props extends ComponentProps<'button'> {
  variant?: keyof typeof VARIANTS;
  loading?: boolean;
}

export const buttonClass = (variant: keyof typeof VARIANTS = 'primary') =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors disabled:opacity-55 ${VARIANTS[variant]}`;

export function Button({ variant, loading, disabled, className = '', children, type = 'button', ...rest }: Props) {
  return (
    <button type={type} disabled={disabled || loading} className={`${buttonClass(variant)} ${className}`} {...rest}>
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
