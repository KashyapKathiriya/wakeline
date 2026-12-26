import { describe, expect, it } from "vitest";
import { cleanPath } from "../src/redact.ts";

describe("cleanPath", () => {
  it("drops the query and the fragment, where shared tool settings live", () => {
    expect(cleanPath("/tools/json-formatter#o=eyJpbmRlbnQiOjJ9")).toBe("/tools/json-formatter");
    expect(cleanPath("/search?q=my+secret")).toBe("/search");
  });
  it("keeps readable slugs, including long ones with digits", () => {
    for (const path of ["/", "/tools/base64-encode-decode", "/tools/sha256-hash", "/category/pdf-and-documents", "/guides/how-to-merge-pdfs-in-2026", "/projects/totumforge"]) {
      expect(cleanPath(path)).toBe(path);
    }
  });
  it("replaces anything that looks like an id or a token", () => {
    expect(cleanPath("/v/Xk9fQ2mLp7RtZa3b")).toBe("/v/:id");
    expect(cleanPath("/h/3f2b8c1e-9a4d-4f6b-8c2e-1a2b3c4d5e6f/log")).toBe("/h/:id/log");
    expect(cleanPath("/u/jane@example.com")).toBe("/u/:id");
    expect(cleanPath("/o/123456789")).toBe("/o/:id");
    expect(cleanPath("/c/9f86d081884c7d65")).toBe("/c/:id");
    expect(cleanPath("/s/k3j9x0q8m2n5b7v1")).toBe("/s/:id");
  });
  it("applies the site's own masks, for tokens that look like words", () => {
    expect(cleanPath("/v/quietriver", ["/v/*"])).toBe("/v/:id");
    expect(cleanPath("/about", ["/v/*"])).toBe("/about");
  });
});
