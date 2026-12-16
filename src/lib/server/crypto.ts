import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const version = "v1";
function key() {
  const value = process.env.ENCRYPTION_KEY;
  if (!value)
    throw new Error(
      "ENCRYPTION_KEY is not configured. Set a 32-byte hex key on the server.",
    );
  if (!/^[a-fA-F0-9]{64}$/.test(value))
    throw new Error("ENCRYPTION_KEY must be 64 hexadecimal characters.");
  return Buffer.from(value, "hex");
}
export function encrypt(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return [
    version,
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}
export function decrypt(value: string): string {
  const [v, iv, tag, encrypted] = value.split(":");
  if (v !== version || !iv || !tag || !encrypted)
    throw new Error("Unsupported encrypted credential format.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(),
    Buffer.from(iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
export function fingerprint(value: string) {
  return `•••• ${value.slice(-4)}`;
}
