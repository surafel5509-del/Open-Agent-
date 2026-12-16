import { describe, expect, it, vi } from "vitest";
import {
  capabilities,
  discoverModels,
  priceStatus,
} from "@/lib/server/providers";
vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async () => [{ address: "1.1.1.1", family: 4 }]),
}));
describe("verified model pricing", () => {
  it("requires explicit prompt and completion prices", () => {
    expect(priceStatus({ prompt: "0", completion: "0" })).toBe("free");
    expect(priceStatus({ prompt: "0.0001", completion: "0" })).toBe("paid");
    expect(priceStatus({ prompt: "0" })).toBe("unknown");
    expect(priceStatus(undefined)).toBe("unknown");
  });
  it("does not label request-priced models free", () => {
    expect(priceStatus({ prompt: "0", completion: "0", request: "0.01" })).toBe(
      "paid",
    );
  });
  it("does not infer free from model names", () => {
    expect(priceStatus({})).toBe("unknown");
  });
});
describe("model capabilities", () => {
  it("detects supported tags without hardcoded model IDs", () => {
    expect(
      capabilities(
        "provider/coder-mini",
        "vision reasoning",
        ["image"],
        ["tools"],
      ),
    ).toEqual(
      expect.arrayContaining([
        "Coding",
        "Fast",
        "Vision",
        "Reasoning",
        "Tools",
      ]),
    );
  });
});
describe("live model discovery", () => {
  it("uses the official OpenRouter catalog and normalizes live metadata", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: [
              {
                id: "vendor/example:free",
                name: "Example",
                pricing: { prompt: "0", completion: "0" },
                context_length: 128000,
                architecture: { input_modalities: ["text", "image"] },
                supported_parameters: ["tools"],
              },
            ],
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const models = await discoverModels(
      "openrouter",
      "test",
      "https://openrouter.ai/api/v1",
      "connection-id",
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "https://openrouter.ai/api/v1/models",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer test" }),
      }),
    );
    expect(models[0]).toMatchObject({
      id: "vendor/example:free",
      pricing: "free",
      contextLength: 128000,
      connectionId: "connection-id",
    });
    expect(models[0].capabilities).toContain("Vision");
    vi.unstubAllGlobals();
  });
});
