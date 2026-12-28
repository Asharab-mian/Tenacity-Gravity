import type { ReactNode, SVGProps } from 'react';

export type IconProps = SVGProps<SVGSVGElement>;

interface IconBaseProps extends IconProps {
  children: ReactNode;
  filled?: boolean;
}

/** Shared 24px stroke-icon frame so every glyph stays optically consistent. */
function IconBase({ children, filled = false, ...props }: IconBaseProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={filled ? undefined : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <path d="M12 7.6h.01" />
    </IconBase>
  );
}

export function SoundOnIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M11 5 6.5 8.8H3.5v6.4h3L11 19V5Z" />
      <path d="M15.2 8.6a4.8 4.8 0 0 1 0 6.8" />
      <path d="M18.2 5.8a9 9 0 0 1 0 12.4" />
    </IconBase>
  );
}

export function SoundOffIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M11 5 6.5 8.8H3.5v6.4h3L11 19V5Z" />
      <path d="m16 9.5 5 5" />
      <path d="m21 9.5-5 5" />
    </IconBase>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 12h15" />
      <path d="m13 6 6 6-6 6" />
    </IconBase>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20 12H5" />
      <path d="m11 6-6 6 6 6" />
    </IconBase>
  );
}

export function JumpIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 19V5" />
      <path d="m6 11 6-6 6 6" />
    </IconBase>
  );
}

export function LeanIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m5 6 7 5 7-5" />
      <path d="m5 12 7 5 7-5" />
    </IconBase>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </IconBase>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <IconBase strokeWidth={2.2} {...props}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </IconBase>
  );
}

export function SparkIcon(props: IconProps) {
  return (
    <IconBase filled {...props}>
      <path d="M12 2.5c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7Zm6.8 12.2c.25 1.9 1 2.65 2.9 2.9-1.9.25-2.65 1-2.9 2.9-.25-1.9-1-2.65-2.9-2.9 1.9-.25 2.65-1 2.9-2.9Z" />
    </IconBase>
  );
}

export function BoltIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M13 2.8 5.5 13h5.2l-1 8.2L17.5 11h-5.2l.7-8.2Z" />
    </IconBase>
  );
}

export function PillarIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3v7.5" />
      <path d="m8.5 6.5 3.5-3.5 3.5 3.5" />
      <path d="M7 21v-5.5a1.2 1.2 0 0 1 1.2-1.2h7.6a1.2 1.2 0 0 1 1.2 1.2V21" />
      <path d="M4 21h16" />
    </IconBase>
  );
}

export function FlagIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 21V4" />
      <path d="M6 4.5h11l-2.4 4 2.4 4H6" />
    </IconBase>
  );
}

export function BirdIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z" />
      <path d="M16 8 2 22" />
      <path d="M17.5 15H9" />
    </IconBase>
  );
}

export function CapIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m2.5 9.5 9.5-4.8 9.5 4.8L12 14.3 2.5 9.5Z" />
      <path d="M6.5 11.7v4.1c0 1.4 2.5 2.7 5.5 2.7s5.5-1.3 5.5-2.7v-4.1" />
      <path d="M21.5 9.5v5.2" />
    </IconBase>
  );
}

export function BookIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 6.6C10.4 5.1 8.3 4.5 5 4.5v13.2c3.3 0 5.4.6 7 2 1.6-1.4 3.7-2 7-2V4.5c-3.3 0-5.4.6-7 2.1Z" />
      <path d="M12 6.6v13.1" />
    </IconBase>
  );
}

export function LoopIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
    </IconBase>
  );
}

export function CloudIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M7.2 18.5h9.6a4.2 4.2 0 0 0 .75-8.33A5.8 5.8 0 0 0 6.7 9.9a4.3 4.3 0 0 0 .5 8.6Z" />
    </IconBase>
  );
}

export function CompassIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2.1 4.9-4.9 2.1 2.1-4.9 4.9-2.1Z" />
    </IconBase>
  );
}

export function PencilIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 20h4.2L19.4 8.8a2 2 0 0 0 0-2.8l-1.4-1.4a2 2 0 0 0-2.8 0L4 15.8V20Z" />
      <path d="m13.8 6.2 4 4" />
    </IconBase>
  );
}

export function UserIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.5 20.2c.7-3.6 3.6-5.7 7.5-5.7s6.8 2.1 7.5 5.7" />
    </IconBase>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3 5 5.8v5.6c0 4.3 2.8 7.6 7 9.6 4.2-2 7-5.3 7-9.6V5.8L12 3Z" />
      <path d="M12 8.2v4.2" />
      <path d="M12 15.6h.01" />
    </IconBase>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9" cy="8.5" r="3.1" />
      <path d="M3 19.5c.5-3 2.8-4.8 6-4.8s5.5 1.8 6 4.8" />
      <path d="M15.5 5.8a3 3 0 0 1 0 5.7" />
      <path d="M17.6 14.9c1.7.6 2.9 2.1 3.4 4.3" />
    </IconBase>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.2V12l3.2 2" />
    </IconBase>
  );
}

export function MessageIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 5.5h16v10.3H9.2L5 19.2v-3.4H4V5.5Z" />
      <path d="M8 9.4h8" />
      <path d="M8 12.4h5.2" />
    </IconBase>
  );
}

export function FocusIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="6.2" />
      <circle cx="12" cy="12" r="1.7" />
      <path d="M12 2.8v3.2M12 18v3.2M2.8 12H6M18 12h3.2" />
    </IconBase>
  );
}

export function EyeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2.8 12c2.2-4.2 5.3-6.3 9.2-6.3s7 2.1 9.2 6.3c-2.2 4.2-5.3 6.3-9.2 6.3S5 16.2 2.8 12Z" />
      <circle cx="12" cy="12" r="2.7" />
    </IconBase>
  );
}
