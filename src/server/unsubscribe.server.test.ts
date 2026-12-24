import { describe, expect, it } from "vitest";
import { unsubKey, validUnsub } from "./unsubscribe.server";

describe("unsubscribe link", () => {
  it("only accepts the key for that email (any case)", () => {
    const k = unsubKey("Ann@Example.com", "s");
    expect(validUnsub("ann@example.com", k, "s")).toBe(true);
    expect(validUnsub("bob@example.com", k, "s")).toBe(false);
    expect(validUnsub("ann@example.com", "x", "s")).toBe(false);
  });
});
