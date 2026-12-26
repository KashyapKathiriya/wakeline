export interface Env {
  DB: D1Database;
  DASHBOARD_PASSWORD: string;
  TOKEN_SECRET: string;
  DASHBOARD_ORIGINS: string;
}

export const DAY = 86_400_000;
export const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => dayOf(Date.parse(day) + n * DAY);
