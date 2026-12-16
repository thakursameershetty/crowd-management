import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { AnimatedIcon } from './animated';
import { useIconAnimation } from './useIconAnimation';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: AnimatedIcon;
  size?: number;
  iconClassName?: string;
  /** Optional label after the icon (e.g. "Retry"). */
  children?: ReactNode;
  'data-tooltip'?: string;
};

/** A button whose animated icon plays while the button is hovered or focused. */
export function AnimatedIconButton({ icon: Icon, size = 18, iconClassName = '', children, type = 'button', ...props }: Props) {
  const anim = useIconAnimation();
  return (
    <button type={type} {...props} {...anim.trigger}>
      <Icon ref={anim.ref} size={size} className={`aicon ${iconClassName}`} />
      {children}
    </button>
  );
}
