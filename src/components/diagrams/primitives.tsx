import { createContext, useContext, useId, type ReactNode } from 'react';

import styles from './diagrams.module.css';

const MarkerContext = createContext('diag-arrow');

export interface FigureProps {
  title: string;
  description: string;
  caption: ReactNode;
  viewBox: string;
  children: ReactNode;
}

/**
 * Accessible figure wrapper for inline SVG diagrams. The `title` and
 * `description` become the SVG's accessible name and description, so screen
 * readers announce the diagram instead of reading raw box labels.
 */
export function Figure({ title, description, caption, viewBox, children }: FigureProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const markerId = `arrow-${uid}`;
  const titleId = `diagram-${uid}-title`;
  const descId = `diagram-${uid}-desc`;

  return (
    <figure className={styles.figure}>
      <div className={styles.scroll}>
        <svg
          className={styles.svg}
          viewBox={viewBox}
          role="img"
          aria-labelledby={titleId}
          aria-describedby={descId}
          focusable="false"
        >
          <title id={titleId}>{title}</title>
          <desc id={descId}>{description}</desc>
          <defs>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 9 5 L 0 9 z" fill="var(--diag-accent)" />
            </marker>
            <marker
              id={`${markerId}-muted`}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 9 5 L 0 9 z" fill="var(--diag-muted)" />
            </marker>
          </defs>
          <MarkerContext.Provider value={markerId}>{children}</MarkerContext.Provider>
        </svg>
      </div>
      <figcaption className={styles.caption}>{caption}</figcaption>
    </figure>
  );
}

export type Tone = 'default' | 'accent' | 'muted' | 'warn' | 'danger';

const toneClass: Record<Tone, string> = {
  default: styles.box,
  accent: styles.boxAccent,
  muted: styles.boxMuted,
  warn: styles.boxWarn,
  danger: styles.boxDanger,
};

export interface NodeProps {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  lines?: string[];
  tone?: Tone;
  titleSize?: number;
}

/** A labelled box. `lines` render below the title, one per entry. */
export function Node({ x, y, w, h, title, lines = [], tone = 'default', titleSize }: NodeProps) {
  const cx = x + w / 2;
  const titleY = y + 30;
  return (
    <g>
      <rect className={toneClass[tone]} x={x} y={y} width={w} height={h} rx="10" />
      <text className={styles.nodeTitle} x={cx} y={titleY} textAnchor="middle" fontSize={titleSize}>
        {title}
      </text>
      {lines.map((line, index) => (
        <text key={index} className={styles.nodeLine} x={cx} y={titleY + 24 + index * 21} textAnchor="middle">
          {line}
        </text>
      ))}
    </g>
  );
}

export interface ZoneProps {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  tone?: 'default' | 'accent';
  labelAnchor?: 'start' | 'end';
}

/** A dashed trust/placement boundary with a small uppercase label. */
export function Zone({ x, y, w, h, label, tone = 'default', labelAnchor = 'start' }: ZoneProps) {
  const lx = labelAnchor === 'end' ? x + w - 14 : x + 14;
  return (
    <g>
      <rect
        className={`${styles.zone} ${tone === 'accent' ? styles.zoneAccent : ''}`}
        x={x}
        y={y}
        width={w}
        height={h}
        rx="14"
      />
      <text className={styles.zoneLabel} x={lx} y={y + 22} textAnchor={labelAnchor}>
        {label}
      </text>
    </g>
  );
}

export interface ArrowProps {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
  subLabel?: string;
  dashed?: boolean;
  muted?: boolean;
  /** Offset of the label from the arrow midpoint (dx, dy). */
  labelDx?: number;
  labelDy?: number;
  labelAnchor?: 'start' | 'middle' | 'end';
}

/** A straight arrow with an optional label above its midpoint. */
export function Arrow({
  x1,
  y1,
  x2,
  y2,
  label,
  subLabel,
  dashed = false,
  muted = false,
  labelDx = 0,
  labelDy = -8,
  labelAnchor = 'middle',
}: ArrowProps) {
  const markerId = useContext(MarkerContext);
  const mx = (x1 + x2) / 2 + labelDx;
  const my = (y1 + y2) / 2 + labelDy;
  const classes = [muted ? styles.arrowReverse : styles.arrowLine, dashed ? styles.arrowDashed : ''].join(' ');
  return (
    <g>
      <line
        className={classes}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        markerEnd={`url(#${muted ? `${markerId}-muted` : markerId})`}
      />
      {label ? (
        <text className={styles.arrowLabel} x={mx} y={my} textAnchor={labelAnchor}>
          {label}
        </text>
      ) : null}
      {subLabel ? (
        <text className={styles.arrowSubLabel} x={mx} y={my + 18} textAnchor={labelAnchor}>
          {subLabel}
        </text>
      ) : null}
    </g>
  );
}

export interface PathArrowProps {
  /** SVG path `d` for an elbow/branch route. Should end at the arrow head. */
  d: string;
  label?: string;
  subLabel?: string;
  labelX?: number;
  labelY?: number;
  labelAnchor?: 'start' | 'middle' | 'end';
  dashed?: boolean;
  muted?: boolean;
}

/** A freeform (elbow/branching) arrow path with a label at a fixed point. */
export function PathArrow({
  d,
  label,
  subLabel,
  labelX = 0,
  labelY = 0,
  labelAnchor = 'middle',
  dashed = false,
  muted = false,
}: PathArrowProps) {
  const markerId = useContext(MarkerContext);
  const classes = [muted ? styles.arrowReverse : styles.arrowLine, dashed ? styles.arrowDashed : ''].join(' ');
  return (
    <g>
      <path className={classes} d={d} markerEnd={`url(#${muted ? `${markerId}-muted` : markerId})`} />
      {label ? (
        <text className={styles.arrowLabel} x={labelX} y={labelY} textAnchor={labelAnchor}>
          {label}
        </text>
      ) : null}
      {subLabel ? (
        <text className={styles.arrowSubLabel} x={labelX} y={labelY + 18} textAnchor={labelAnchor}>
          {subLabel}
        </text>
      ) : null}
    </g>
  );
}

export interface BarProps {
  x: number;
  y: number;
  w: number;
  h: number;
  tone?: Tone;
}

/** A horizontal timeline bar (Gantt-style lane segment). */
export function Bar({ x, y, w, h, tone = 'default' }: BarProps) {
  return <rect className={toneClass[tone]} x={x} y={y} width={w} height={h} rx="9" />;
}

export interface BadgeProps {
  cx: number;
  cy: number;
  children: ReactNode;
}

/** A small numbered circle used for step sequences. */
export function Badge({ cx, cy, children }: BadgeProps) {
  return (
    <g>
      <circle className={styles.badgeCircle} cx={cx} cy={cy} r="13" />
      <text className={styles.badgeText} x={cx} y={cy + 5} textAnchor="middle">
        {children}
      </text>
    </g>
  );
}

export interface DiagramTextProps {
  x: number;
  y: number;
  children: ReactNode;
  anchor?: 'start' | 'middle' | 'end';
  className?: string;
  size?: number;
}

/** Freeform annotation text inside a diagram. */
export function DiagramText({ x, y, children, anchor = 'middle', className, size }: DiagramTextProps) {
  return (
    <text className={`${styles.nodeLine} ${className ?? ''}`} x={x} y={y} textAnchor={anchor} fontSize={size}>
      {children}
    </text>
  );
}
