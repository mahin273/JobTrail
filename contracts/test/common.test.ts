import { describe, expect, it } from "vitest";
import { isSafeHttpUrl, optionalSafeUrlSchema, safeUrlSchema } from "../src/common.js";

describe("URL safety validation", () => {
  it("accepts http and https URLs", () => {
    expect(isSafeHttpUrl("https://example.com/jobs/1")).toBe(true);
    expect(isSafeHttpUrl("http://localhost:5173/test")).toBe(true);
    expect(safeUrlSchema().safeParse("https://linkedin.com/jobs/view/123").success).toBe(true);
  });

  it("rejects unsafe URL schemes", () => {
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "file:///etc/passwd",
      "vbscript:msgbox(1)",
      "not-a-url",
    ]) {
      expect(isSafeHttpUrl(bad)).toBe(false);
      expect(safeUrlSchema().safeParse(bad).success).toBe(false);
      expect(optionalSafeUrlSchema().safeParse(bad).success).toBe(false);
    }
  });

  it("allows empty string for optionalSafeUrlSchema", () => {
    expect(optionalSafeUrlSchema().safeParse("").success).toBe(true);
  });
});
