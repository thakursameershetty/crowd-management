import { useId, type ReactNode } from 'react';

/** A setting row: title and explanation on the left, its control on the right. */
export function Pref({ title, about, children, disabled }: { title: ReactNode; about: ReactNode; children?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className={`pref ${disabled ? 'is-disabled' : ''}`} role="group" aria-labelledby={id}>
      <div className="pref__text">
        <p id={id} className="pref__title">
          {title}
        </p>
        <div className="pref__about">{about}</div>
      </div>
      {children && <div className="pref__control">{children}</div>}
    </div>
  );
}

/** A titled group of setting rows on the settings page. */
export function SettingsSection({ id, title, subtitle, children }: { id: string; title: string; subtitle: string; children: ReactNode }) {
  return (
    <section id={id} className="settings__section" aria-labelledby={`${id}-title`}>
      <header className="settings__section-head">
        <h2 id={`${id}-title`}>{title}</h2>
        <p>{subtitle}</p>
      </header>
      {children}
    </section>
  );
}
