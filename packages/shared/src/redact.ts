// Runs twice: in the visitor's browser before anything is sent, and again in the collector.
// Kept free of imports so the tracker can bundle it on its own.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isSecretLike(segment: string): boolean {
  if (segment.includes("@") || /%40/i.test(segment)) return true;
  if (UUID.test(segment)) return true;
  if (/^\d{6,}$/.test(segment)) return true;
  if (/^(?=.*\d)[0-9a-f]{12,}$/i.test(segment)) return true;
  // Random tokens: long, no word breaks worth reading, and a mix that slugs do not have.
  return segment.split(/[-_.~]/).some(
    (part) =>
      (part.length >= 10 && /\d/.test(part) && /[a-z]/.test(part) && /[A-Z]/.test(part)) ||
      (part.length >= 16 && /\d.*\D.*\d/.test(part) && /[a-z]/i.test(part)),
  ) || (segment.length >= 20 && /\d/.test(segment) && /[a-z]/.test(segment) && /[A-Z]/.test(segment));
}

/** `/v/*` masks whatever follows `/v/`. */
function applyMask(segments: string[], mask: string): string[] {
  const pattern = mask.split("/").filter(Boolean);
  if (pattern.length > segments.length) return segments;
  const matches = pattern.every((p, i) => p === "*" || p === segments[i]);
  return matches ? segments.map((s, i) => (pattern[i] === "*" ? ":id" : s)) : segments;
}

/** Reduces anything URL-shaped to a path that is safe to store: no query, no fragment, no tokens. */
export function cleanPath(input: string, masks: readonly string[] = []): string {
  const path = input.split(/[?#]/)[0] ?? "";
  let segments = path.split("/").filter(Boolean).slice(0, 8);
  for (const mask of masks) segments = applyMask(segments, mask);
  return ("/" + segments.map((s) => (isSecretLike(s) ? ":id" : s.slice(0, 80))).join("/")).slice(0, 200);
}
