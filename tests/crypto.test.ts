import { beforeAll, describe, expect, it } from "vitest";
import { decrypt, encrypt, fingerprint } from "@/lib/server/crypto";
beforeAll(() => {
  process.env.ENCRYPTION_KEY = "a".repeat(64);
});
describe("credential encryption", () => {
  it("round-trips credentials without plaintext", () => {
    const key = "test-provider-key";
    const encrypted = encrypt(key);
    expect(encrypted).not.toContain(key);
    expect(decrypt(encrypted)).toBe(key);
  });
  it("uses fresh nonces", () => {
    expect(encrypt("same")).not.toBe(encrypt("same"));
  });
  it("rejects tampering", () => {
    const encrypted = encrypt("secret");
    const parts = encrypted.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decrypt(parts.join(":"))).toThrow();
  });
  it("masks keys", () => {
    expect(fingerprint("abcdef1234")).toBe("•••• 1234");
  });
});
