export { cleanPath } from "./redact.ts";

export const RAW_DAYS = 30;
export const RANGES = { today: 1, "7d": 7, "30d": 30, "90d": 90, "12m": 365 } as const;
export type Range = keyof typeof RANGES;

export const FILTERS = ["page", "source", "campaign", "country", "device", "browser", "os"] as const;
export type FilterKey = (typeof FILTERS)[number];
export type Filters = Partial<Record<FilterKey, string>>;

export const DIMS = [...FILTERS, "entry", "exit", "event", "outbound"] as const;
export type Dim = (typeof DIMS)[number];

export const EVENT_NAME = /^[a-z0-9][a-z0-9_.:-]{0,39}$/;

export interface Site { id: string; name: string; domains: string[]; public: boolean; }

export interface Totals {
  visitors: number; visits: number; views: number; bounces: number;
  /** Milliseconds a page was visible, summed. */
  duration: number;
  events: number;
}
export interface Point extends Totals { at: string; }
export interface Row { key: string; visitors: number; views: number; }
export interface Note { id: string; day: string; text: string; }
/** Visitors per day for the biggest countries or sources, lined up with `series`. */
export interface Split { key: string; values: number[]; }

/** Visits from where they came, through the page they landed on, to what happened. */
export interface Flow {
  visits: number;
  paths: { source: string; page: string; outcome: Outcome; count: number }[];
}
export type Outcome = "acted" | "explored" | "left";

export interface Insight { kind: "up" | "down" | "new" | "warn"; text: string; }

export interface Stats {
  range: Range; from: string; to: string;
  /** True when filters or retention cut the range to the raw window. */
  clamped: boolean;
  totals: Totals; previous: Totals | null;
  series: Point[]; previousSeries: number[] | null;
  dims: Record<Dim, Row[]>;
  /** Empty for "today", which is shown by the hour. */
  split: { country: Split[]; source: Split[] };
  /** Visitors by country and source in the period before, for the change beside each. */
  before: { country: Row[]; source: Row[] } | null;
  notes: Note[]; insights: Insight[];
}

export interface Live {
  visitors: number;
  pages: Row[]; countries: Row[];
  /** Page views in each of the last 30 minutes, oldest first. */
  minutes: number[];
  recent: { at: number; path: string; country: string; device: string; source: string }[];
}

export interface Journeys {
  sessions: number;
  /** One column per step. `null` means the visit ended. */
  steps: { key: string; count: number }[][];
  links: { step: number; from: string; to: string | null; count: number }[];
}

export interface FunnelStep { type: "page" | "event"; value: string; }
export interface Funnel { id: string; name: string; steps: FunnelStep[]; counts: number[]; }

export const VITALS = {
  lcp: { label: "Largest Contentful Paint", short: "LCP", good: 2500, poor: 4000, unit: "ms" },
  inp: { label: "Interaction to Next Paint", short: "INP", good: 200, poor: 500, unit: "ms" },
  cls: { label: "Cumulative Layout Shift", short: "CLS", good: 100, poor: 250, unit: "score" },
  fcp: { label: "First Contentful Paint", short: "FCP", good: 1800, poor: 3000, unit: "ms" },
  ttfb: { label: "Time to First Byte", short: "TTFB", good: 800, poor: 1800, unit: "ms" },
} as const;
export type Vital = keyof typeof VITALS;

export interface Speed {
  from: string; to: string;
  overall: Record<Vital, { p75: number | null; samples: number; good: number; poor: number }>;
  pages: ({ path: string; samples: number } & Record<Vital, number | null>)[];
}

export interface Overview {
  /** The dates, or hours for "today", that each `spark` value belongs to. */
  labels: string[];
  sites: (Site & { totals: Totals; previous: number; spark: number[]; live: number })[];
}
