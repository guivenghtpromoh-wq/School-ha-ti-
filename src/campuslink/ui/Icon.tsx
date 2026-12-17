/// <reference types="vite/client" />
/**
 * Icônes CampusLink: fichiers SVG locaux (src/assets/icons/<catégorie>/<nom>.svg), sans bibliothèque tierce.
 * Les SVG sont des fichiers statiques du dépôt: leur contenu interne est injecté tel quel.
 */
import React from 'react';

const files = import.meta.glob('/src/assets/icons/**/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const registry: Record<string, string> = {};
for (const [path, raw] of Object.entries(files)) {
  const key = path.replace('/src/assets/icons/', '').replace(/\.svg$/, '');
  const inner = raw.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  registry[key] = inner;
}

export type IconName = string;

export function Icon({ name, size = 24, active = false, label, className, style }: {
  name: IconName; size?: number; active?: boolean; label?: string; className?: string; style?: React.CSSProperties;
}) {
  const inner = (active && registry[`${name}-active`]) || registry[name] || registry['system/info'] || '';
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={size} height={size}
      fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className={className} style={{ flexShrink: 0, ...style }}
      dangerouslySetInnerHTML={{ __html: inner }}
    />
  );
}

export function hasIcon(name: string) { return Boolean(registry[name]); }
