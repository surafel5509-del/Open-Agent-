import { describe, expect, it, vi } from "vitest";
import type { Model } from "@/lib/types";
import { resolveChatModel, toolSupport } from "@/lib/server/chat";

const model: Model = {
  id: "nvidia/nemotron-3.5-super-vl:free",
  name: "Nemotron",
  provider: "openrouter",
  pricing: "free",
  capabilities: ["Vision", "Tools"],
  availability: "available",
};
const base = {
  id: "connection",
  provider: "openrouter" as const,
  key: "test",
  base_url: "https://openrouter.ai/api/v1",
  catalog: [model],
  catalog_updated_at: new Date().toISOString(),
};

describe("chat model selection", () => {
  it("does not call discovery for a fresh cached model", async () => {
    const discover = vi.fn();
    const save = vi.fn();
    const result = await resolveChatModel(
      base,
      model.id,
      "free",
      discover,
      save,
    );
    expect(result.model).toEqual(model);
    expect(discover).not.toHaveBeenCalled();
  });
  it("uses and saves a fresh live catalog", async () => {
    const discover = vi.fn(async () => [model]);
    const save = vi.fn();
    await resolveChatModel(
      { ...base, catalog_updated_at: null },
      model.id,
      "free",
      discover,
      save,
    );
    expect(discover).toHaveBeenCalledWith(
      "openrouter",
      "test",
      base.base_url,
      base.id,
    );
    expect(save).toHaveBeenCalledWith([model]);
  });
  it("uses a stale cached selection with an explicit notice if discovery fails", async () => {
    const discover = vi.fn(async () => {
      throw new Error("network failure");
    });
    const result = await resolveChatModel(
      { ...base, catalog_updated_at: null },
      model.id,
      "free",
      discover,
      vi.fn(),
    );
    expect(result.model).toEqual(model);
    expect(result.notice).toMatch(/saved catalog/i);
  });
  it("does not silently switch a free selection to paid or unknown", async () => {
    for (const pricing of ["paid", "unknown"] as const) {
      await expect(
        resolveChatModel(
          { ...base, catalog: [{ ...model, pricing }] },
          model.id,
          "free",
          vi.fn(),
          vi.fn(),
        ),
      ).rejects.toThrow(/no longer verified as free/i);
    }
  });
  it("does not use a cached selection removed from a successful live catalog", async () => {
    await expect(
      resolveChatModel(
        { ...base, catalog_updated_at: null },
        model.id,
        "free",
        vi.fn(async () => [{ ...model, id: "other" }]),
        vi.fn(),
      ),
    ).rejects.toThrow(/no longer in the provider catalog/i);
  });
  it("rejects unavailable models and empty catalogs without a cache", async () => {
    await expect(
      resolveChatModel(
        { ...base, catalog: [{ ...model, availability: "unavailable" }] },
        model.id,
        "free",
        vi.fn(),
        vi.fn(),
      ),
    ).rejects.toThrow(/currently unavailable/i);
    await expect(
      resolveChatModel(
        { ...base, catalog: [], catalog_updated_at: null },
        model.id,
        "free",
        vi.fn(async () => []),
        vi.fn(),
      ),
    ).rejects.toThrow(/model discovery is unavailable/i);
  });
  it("enables tools only when advertised or known for a direct provider", () => {
    expect(toolSupport(model, "openrouter")).toBe(true);
    expect(toolSupport({ ...model, capabilities: [] }, "openrouter")).toBe(
      false,
    );
    expect(toolSupport({ id: "gpt-4o", capabilities: [] }, "openai")).toBe(
      true,
    );
    expect(
      toolSupport({ id: "custom-model", capabilities: [] }, "custom"),
    ).toBe(false);
  });
});
