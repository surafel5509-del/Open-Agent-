import { chromium as playwright } from "@playwright/test";
import chromium, { inflate } from "@sparticuz/chromium";

const base = process.env.APP_URL || "http://localhost:3000";
const connectionId = "22222222-2222-4222-8222-222222222222";
const conversationId = "33333333-3333-4333-8333-333333333333";
const model = {
  id: "nvidia/nemotron-3.5-super-vl:free",
  name: "NVIDIA: Nemotron",
  provider: "openrouter",
  connectionId,
  pricing: "free",
  capabilities: ["Vision", "Tools"],
  availability: "available",
};
const user = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "test@example.com",
  name: "Test User",
};
const prompt =
  "Help me build a new application. First, ask me a few questions about the idea and stack, then create a plan.";
const frame = (event) => `data: ${JSON.stringify(event)}\n\n`;

await inflate("node_modules/@sparticuz/chromium/bin/al2023.tar.br");
const browser = await playwright.launch({
  args: chromium.args,
  executablePath: await chromium.executablePath(),
  headless: true,
  env: {
    ...process.env,
    LD_LIBRARY_PATH: "/tmp/al2023/lib:" + (process.env.LD_LIBRARY_PATH || ""),
  },
});
const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
let mode = "http-error";
const requests = [];

// Inject a test identity into the public preview's RSC payload. The resulting
// hydration mismatch is expected only in this fixture; the normal smoke checks
// real unauthenticated hydration separately. No production auth is bypassed.
await page.route(`${base}/`, async (route) => {
  const response = await route.fetch();
  const body = (await response.text()).replace(
    '\\"initialUser\\":null',
    `\\"initialUser\\":${JSON.stringify(user).replace(/"/g, '\\"')}`,
  );
  await route.fulfill({ response, body });
});
await page.route("**/api/bootstrap", (route) =>
  route.fulfill({
    json: {
      connections: [
        {
          id: connectionId,
          provider: "openrouter",
          name: "OpenRouter",
          status: "connected",
        },
      ],
      github: null,
      daytonaConfigured: false,
      conversations: [],
      projects: [],
    },
  }),
);
await page.route(/\/api\/models(?:\?.*)?$/, (route) =>
  route.fulfill({ json: { models: [model], errors: [] } }),
);
await page.route("**/api/activity", (route) =>
  route.fulfill({ json: { events: [] } }),
);
await page.route("**/api/chat", async (route) => {
  const body = route.request().postDataJSON();
  requests.push(body);
  const attempt = requests.length;
  if (mode === "http-error" && attempt === 1)
    return route.fulfill({ status: 503, body: "" });
  if (mode === "stream-error" && attempt === 3)
    return route.fulfill({
      status: 200,
      headers: {
        "Content-Type": "text/event-stream",
        "X-Conversation-Id": conversationId,
      },
      body:
        frame({ type: "text", text: "Partial response" }) +
        frame({
          type: "error",
          error: "The provider rate limit was reached. Wait and retry.",
        }),
    });
  return route.fulfill({
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "X-Conversation-Id": conversationId,
    },
    body:
      frame({ type: "status", message: "Connecting" }) +
      frame({ type: "text", text: "What would you like to build?" }) +
      frame({ type: "done" }),
  });
});

try {
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Build an application" }).click();
  await page.getByRole("button", { name: "Send message" }).click();
  await page.locator(".chat-error").waitFor();
  const error = await page.locator(".chat-error").innerText();
  if (
    !/temporarily unavailable|timed out/i.test(error) ||
    /Unexpected end of JSON/i.test(error)
  )
    throw new Error(`Unexpected empty-response error: ${error}`);
  if (
    (await page
      .getByRole("textbox", { name: "Message composer" })
      .inputValue()) !== prompt
  )
    throw new Error("Prompt was not restored after HTTP failure");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await page
    .getByText("What would you like to build?", { exact: true })
    .waitFor();
  if (requests[1].regenerate !== false)
    throw new Error("HTTP failure retry duplicated a conversation");

  mode = "stream-error";
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Build an application" }).click();
  await page.getByRole("button", { name: "Send message" }).click();
  await page.locator(".chat-error").waitFor();
  await page.getByText("Partial response", { exact: true }).waitFor();
  if (!/rate limit/i.test(await page.locator(".chat-error").innerText()))
    throw new Error("Stream error was not displayed");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await page
    .getByText("What would you like to build?", { exact: true })
    .waitFor();
  if (
    requests[3].regenerate !== true ||
    requests[3].conversationId !== conversationId
  )
    throw new Error("Stream retry did not regenerate the same conversation");
  console.log(
    "Chat browser smoke passed: empty HTTP error, restored prompt, streamed response, retained partial response, and non-duplicating retry.",
  );
} finally {
  await browser.close();
}
