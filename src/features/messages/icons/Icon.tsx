import React from 'react';
import { icons, type IconName } from './library';
import { iconSize } from '../theme/tokens';
import { useMessagesLocale } from '../i18n/strings';

export type IconSizeName = keyof typeof iconSize;

export interface IconProps {
  name: IconName;
  /** Token name (navigation, primary…) or explicit pixel size. */
  size?: IconSizeName | number;
  active?: boolean;
  /** Accessible label. When omitted the icon is decorative (aria-hidden). */
  label?: string | true;
  strokeWidth?: number;
  color?: string;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Renders a School Haïti Messages icon. Bodies are static strings from the
 * in-repo library (never user input), so innerHTML is safe here.
 */
export const Icon: React.FC<IconProps> = React.memo(({ name, size = 'secondary', active = false, label, strokeWidth, color, className, style }) => {
  const { lang } = useMessagesLocale();
  const def = icons[name];
  const px = typeof size === 'number' ? size : iconSize[size];
  const sw = strokeWidth ?? (px <= 16 ? 2 : px >= 24 ? 1.7 : 1.8);
  const body = active && 'active' in def && def.active ? def.active : def.body;
  const a11yLabel = label === true ? def.label[lang] : label;
  return (
    <svg
      viewBox="0 0 24 24"
      width={px}
      height={px}
      fill="none"
      stroke="currentColor"
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ flex: 'none', color, ...style }}
      role={a11yLabel ? 'img' : undefined}
      aria-label={a11yLabel || undefined}
      aria-hidden={a11yLabel ? undefined : true}
      focusable="false"
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
});
Icon.displayName = 'Icon';
