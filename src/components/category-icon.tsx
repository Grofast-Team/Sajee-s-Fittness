import { createElement } from 'react';
import {
  Bell,
  CheckSquare,
  Droplet,
  Footprints,
  House,
  MessageCircleHeart,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

/**
 * Where a category's kebab-case icon string (src/lib/engines/categories.ts)
 * becomes a component, and where its colour is drawn.
 *
 * Shared by the navigation, the Dashboard tiles and the Profile list so the
 * three never disagree about which picture or colour a category has. Each
 * top-level category has a `--cat-<key>` colour and a `--cat-<key>-soft`
 * tint in globals.css; the colour marks the category, it never carries a
 * judgement (amber here is Money's colour, not a warning).
 */
const ICON_MAP: Record<string, LucideIcon> = {
  wallet: Wallet,
  footprints: Footprints,
  bell: Bell,
  'check-square': CheckSquare,
  droplet: Droplet,
  'message-circle-heart': MessageCircleHeart,
};

export const FALLBACK_ICON: LucideIcon = House;

export function categoryIcon(name: string): LucideIcon {
  return ICON_MAP[name] ?? FALLBACK_ICON;
}

/** The category's icon on its own soft tint, in its own colour. */
export function CategoryBadge({
  categoryKey,
  icon,
  size = 'md',
}: {
  categoryKey: string;
  icon: string;
  size?: 'sm' | 'md';
}) {
  const box = size === 'sm' ? 'size-10 rounded-[14px]' : 'size-12 rounded-2xl';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${box}`}
      style={{ background: `var(--cat-${categoryKey}-soft)`, color: `var(--cat-${categoryKey})` }}
      aria-hidden
    >
      {createElement(categoryIcon(icon), { size: size === 'sm' ? 19 : 22, strokeWidth: 2 })}
    </span>
  );
}
