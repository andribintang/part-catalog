import { type ComponentProps, type ReactNode, useId } from 'react';

const CONTROL =
  'min-h-11 w-full rounded-xl border bg-white px-3.5 text-base sm:text-sm placeholder:text-zinc-400 focus:outline-2 focus:outline-offset-0 focus:outline-brand-600';

interface Common {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
}

function Wrapper({ id, label, error, hint, children }: Common & { id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children}
      {(error || hint) && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? 'font-medium text-red-700' : 'text-muted'}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

const describe = (id: string, { error, hint }: Common) => ({
  id,
  'aria-invalid': error ? true : undefined,
  'aria-describedby': error || hint ? `${id}-note` : undefined,
  className: `${CONTROL} ${error ? 'border-red-600' : 'border-zinc-300'}`,
});

export function TextField({ label, error, hint, ...rest }: Common & ComponentProps<'input'>) {
  const id = useId();
  return (
    <Wrapper {...{ id, label, error, hint }}>
      <input {...describe(id, { label, error, hint })} {...rest} />
    </Wrapper>
  );
}

export function SelectField({ label, error, hint, children, ...rest }: Common & ComponentProps<'select'>) {
  const id = useId();
  return (
    <Wrapper {...{ id, label, error, hint }}>
      <select {...describe(id, { label, error, hint })} {...rest}>
        {children}
      </select>
    </Wrapper>
  );
}
