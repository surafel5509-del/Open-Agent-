import { describe, expect, it } from "vitest";
import {
  assertAgentCommand,
  branchSchema,
  isPrivate,
  repoSchema,
  safePath,
  shellQuote,
} from "@/lib/server/security";

describe("path and Git validation", () => {
  it("accepts project-relative files and rejects traversal and secrets", () => {
    expect(safePath("src/index.ts")).toBe("src/index.ts");
    for (const path of [
      "../secret",
      ".git/config",
      ".env",
      "src/.env.local",
      "/etc/passwd",
      "src\\file",
      "a\0b",
    ])
      expect(() => safePath(path)).toThrow();
  });
  it("validates repository names", () => {
    expect(repoSchema.parse("owner/repo")).toBe("owner/repo");
    for (const repo of [
      "../repo",
      "owner/..",
      "https://github.com/a/b",
      "a/b/c",
    ])
      expect(() => repoSchema.parse(repo)).toThrow();
  });
  it("validates branch names without shell injection", () => {
    expect(branchSchema.parse("feature/add-tests")).toBe("feature/add-tests");
    for (const branch of ["-bad", "a..b", "a b", "a;rm", "a//b"])
      expect(() => branchSchema.parse(branch)).toThrow();
  });
  it("quotes shell arguments", () => {
    expect(shellQuote("it's safe")).toBe("'it'\"'\"'s safe'");
  });
  it("blocks agent commit and push commands, including wrappers and options", () => {
    for (const command of [
      "git commit -m x",
      "git --no-pager push origin main",
      "bash -c 'git push'",
      "git -c user.name=x commit -m x",
      "g''it push",
      "git restore src/app/page.tsx",
      "git checkout -- src/app/page.tsx",
      "gh pr merge 1",
    ])
      expect(() => assertAgentCommand(command)).toThrow(
        /explicit user authorization/i,
      );
    expect(() =>
      assertAgentCommand("npm test && git status --short"),
    ).not.toThrow();
    expect(() => assertAgentCommand("git status && echo commit")).not.toThrow();
  });
});
describe("SSRF protection", () => {
  it("blocks private and local addresses", () => {
    for (const ip of [
      "127.0.0.1",
      "10.0.0.1",
      "192.168.1.1",
      "172.16.0.1",
      "169.254.169.254",
      "0.0.0.0",
      "::1",
      "fc00::1",
      "fe80::1",
    ])
      expect(isPrivate(ip)).toBe(true);
  });
  it("allows public addresses", () => {
    expect(isPrivate("8.8.8.8")).toBe(false);
    expect(isPrivate("1.1.1.1")).toBe(false);
  });
});
