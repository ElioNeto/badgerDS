import { ICON_GLYPHS, type IconName } from './glyphs.js';
import './icon.css';

export type IconSize = 'sm' | 'md' | 'lg';

export interface IconProps {
  /** Which glyph to draw. */
  name: IconName;
  /** Accessible name. Without it (or with an empty string) the icon is decorative and hidden from assistive technology. */
  label?: string;
  /** Rendered size, from the spacing tokens: sm 16px, md 24px, lg 32px. */
  size: IconSize;
}

/** An inline SVG glyph drawn with currentColor. Labelled: `role="img"` named by `label`; otherwise `aria-hidden`. */
export function Icon({ name, label, size }: IconProps) {
  const labelled = Boolean(label);
  return (
    <svg
      className={`bds-icon bds-icon--${size}`}
      viewBox="0 0 24 24"
      focusable="false"
      role={labelled ? 'img' : undefined}
      aria-label={labelled ? label : undefined}
      aria-hidden={labelled ? undefined : 'true'}
    >
      {ICON_GLYPHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
