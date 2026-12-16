import type React from 'react';
/* Animated icons from lucide-animated (@lucide-animated shadcn registry). */
export { LayoutGridIcon, type LayoutGridIconHandle } from './layout-grid';
export { BookTextIcon, type BookTextIconHandle } from './book-text';
export { PanelLeftCloseIcon, type PanelLeftCloseIconHandle } from './panel-left-close';
export { PanelLeftOpenIcon, type PanelLeftOpenIconHandle } from './panel-left-open';
export { LogoutIcon, type LogoutIconHandle } from './logout';
export { MapPinIcon, type MapPinIconHandle } from './map-pin';
export { CalendarDaysIcon, type CalendarDaysIconHandle } from './calendar-days';
export { ClockIcon, type ClockIconHandle } from './clock';
export { BellIcon, type BellIconHandle } from './bell';
// Upstream names this handle `RefreshCCWIconWIcon` (a typo); re-exported under the usual name.
export { RefreshCWIcon, type RefreshCCWIconWIcon as RefreshCWIconHandle } from './refresh-cw';
export { UserPlusIcon, type UserPlusIconHandle } from './user-plus';
export { HourglassIcon, type HourglassIconHandle } from './hourglass';
export { ChartSplineIcon, type ChartSplineIconHandle } from './chart-spline';
export { GaugeIcon, type GaugeIconHandle } from './gauge';
export { UsersIcon, type UsersIconHandle } from './users';
export { ChartPieIcon, type ChartPieIconHandle } from './chart-pie';
export { ActivityIcon, type ActivityIconHandle } from './activity';
export { MenuIcon, type MenuIconHandle } from './menu';

export { ChevronDownIcon, type ChevronDownIconHandle } from './chevron-down';
export { ChevronLeftIcon, type ChevronLeftIconHandle } from './chevron-left';
export { ChevronRightIcon, type ChevronRightIconHandle } from './chevron-right';
export { ArrowUpIcon, type ArrowUpIconHandle } from './arrow-up';
export { ArrowDownIcon, type ArrowDownIconHandle } from './arrow-down';
export { ArrowDownLeftIcon, type ArrowDownLeftIconHandle } from './arrow-down-left';
export { ArrowUpRightIcon, type ArrowUpRightIconHandle } from './arrow-up-right';
export { CheckIcon, type CheckIconHandle } from './check';
export { EyeIcon, type EyeIconHandle } from './eye';
export { EyeOffIcon, type EyeOffIconHandle } from './eye-off';

export { AtSignIcon, type AtSignIconHandle } from './at-sign';
export { LockIcon, type LockIconHandle } from './lock';
export { LogInIcon, type LogInIconHandle } from './login';
export { RadioIcon, type RadioIconHandle } from './radio';

/** What every animated icon accepts and exposes, for components that take any of them. */
export interface AnimatedIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}
export type AnimatedIcon = React.ForwardRefExoticComponent<
  { size?: number; className?: string } & React.RefAttributes<AnimatedIconHandle>
>;
