import { chromium as playwright } from "@playwright/test";
import chromium, { inflate } from "@sparticuz/chromium";
import { mkdirSync } from "node:fs";

const base = process.env.APP_URL || "http://localhost:3000";
const connectionId = "22222222-2222-4222-8222-222222222222";
const conversationId = "33333333-3333-4333-8333-333333333333";
const runId = "44444444-4444-4444-8444-444444444444";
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
const agentRun = (status) => ({
  id: runId,
  status,
  phase: status === "completed" ? "completed" : "testing",
  round: status === "completed" ? 2 : 1,
  maxRounds: 12,
  steps: 6,
  plan: [
    {
      id: "plan-1",
      title: "Implement dashboard",
      agent: "Coding",
      status: "completed",
    },
    {
      id: "plan-2",
      title: "Verify dashboard",
      agent: "Testing",
      status: status === "completed" ? "completed" : "running",
    },
  ],
  checks: [
    {
      id: "check-1",
      name: "Tests",
      command: "npm test",
      status: status === "completed" ? "passed" : "running",
    },
  ],
  changes: { created: 2, edited: 1, deleted: 1 },
  commands: 2,
  sandboxReady: true,
  startedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...(status === "waiting"
    ? {
        pendingCommand: {
          id: "pending",
          sessionId: "session",
          commandId: "cmd-1",
          command: "npm test",
          name: "Tests",
          startedAt: new Date().toISOString(),
          timeout: 120,
        },
      }
    : { finishedAt: new Date().toISOString() }),
});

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
await page.route(`**/api/conversations/${conversationId}`, (route) =>
  route.fulfill({
    json: {
      conversation: {
        id: conversationId,
        model_id: model.id,
        provider: model.provider,
        connection_id: connectionId,
        agent_run: agentRun("waiting"),
      },
      messages: [
        { id: "restored-user", role: "user", content: prompt },
        {
          id: "restored-assistant",
          role: "assistant",
          content: "Restored checkpoint",
        },
      ],
    },
  }),
);
await page.route("**/api/chat", async (route) => {
  const body = route.request().postDataJSON();
  requests.push(body);
  const attempt = requests.length;
  if (mode === "agent") {
    const completed = Boolean(body.continueRun);
    const events = completed
      ? []
      : [
          {
            id: "event-create",
            tool: "create_file",
            phase: "creating",
            agent: "Coding",
            message: "Created src/app/page.tsx",
            status: "completed",
          },
          {
            id: "event-edit",
            tool: "edit_file",
            phase: "editing",
            agent: "Coding",
            message: "Edited src/app/globals.css",
            status: "running",
          },
          {
            id: "event-delete",
            tool: "delete_file",
            phase: "deleting",
            agent: "Coding",
            message: "Deleted old.css",
            status: "completed",
          },
          {
            id: "event-install",
            tool: "install_dependencies",
            phase: "installing",
            agent: "Coding",
            message: "Installed dependencies",
            status: "completed",
          },
          {
            id: "event-test",
            tool: "run_command",
            phase: "testing",
            agent: "Testing",
            message: "Running tests",
            status: "running",
          },
          {
            id: "event-verify",
            tool: "verify_project",
            phase: "verifying",
            agent: "Testing",
            message: "Verifying project",
            status: "running",
          },
          {
            id: "event-failed",
            tool: "run_command",
            phase: "failed",
            agent: "Testing",
            message: "Previous check failed; retrying",
            status: "error",
          },
          {
            id: "event-passed",
            tool: "run_command",
            phase: "passed",
            agent: "Testing",
            message: "Typecheck passed",
            status: "completed",
          },
        ];
    return route.fulfill({
      status: 200,
      headers: {
        "Content-Type": "text/event-stream",
        "X-Conversation-Id": conversationId,
      },
      body:
        frame({
          type: "run",
          run: agentRun(completed ? "completed" : "waiting"),
        }) +
        events
          .map((event) =>
            frame({
              type: "activity",
              created_at: new Date().toISOString(),
              ...event,
            }),
          )
          .join("") +
        frame({
          type: "text",
          text: completed ? "All checks passed." : "Working on the dashboard.",
        }) +
        frame({ type: "done" }),
    });
  }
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
  await page.evaluate(() => sessionStorage.clear());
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
  mode = "agent";
  await page.evaluate(() => sessionStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Build an application" }).click();
  await page.getByRole("button", { name: "Send message" }).click();
  await page.getByText("Continuing automatically", { exact: true }).waitFor();
  await page.getByText("Created src/app/page.tsx", { exact: true }).waitFor();
  if (
    (await page
      .locator('.event-item[data-phase="editing"] .event-dot svg')
      .evaluate((node) => getComputedStyle(node).animationName)) !==
    "phase-pulse"
  )
    throw new Error("Editing animation did not start");
  if (
    (await page
      .locator('.event-item[data-phase="installing"] .event-dot svg')
      .evaluate((node) => getComputedStyle(node).animationName)) !==
    "phase-bounce"
  )
    throw new Error("Installation animation did not start");
  if (
    (await page
      .locator('.event-item[data-phase="verifying"] .event-dot svg')
      .evaluate((node) => getComputedStyle(node).animationName)) !==
    "phase-pulse"
  )
    throw new Error("Verification animation did not start");
  await page
    .getByText("Previous check failed; retrying", { exact: true })
    .waitFor();
  await page.getByText("Typecheck passed", { exact: true }).waitFor();
  if (
    (await page
      .locator(".agent-run")
      .evaluate((node) => getComputedStyle(node).animationName)) !== "scaletion"
  )
    throw new Error("Scaling animation did not start");
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({
    path: "artifacts/agent-run.png",
    fullPage: true,
    caret: "initial",
  });
  await page
    .getByText("Task completed", { exact: true })
    .waitFor({ timeout: 10000 });
  await page.getByText("All checks passed.", { exact: true }).waitFor();
  if (!requests.at(-1)?.continueRun || requests.at(-1)?.runId !== runId)
    throw new Error("Waiting run did not continue automatically");
  const beforeRestore = requests.length;
  await page.evaluate(
    (id) => sessionStorage.setItem("open-agent-conversation", id),
    conversationId,
  );
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText("Restored checkpoint", { exact: true }).waitFor();
  await page.getByText("Continuing automatically", { exact: true }).waitFor();
  await page
    .getByText("Task completed", { exact: true })
    .waitFor({ timeout: 10000 });
  if (requests.length <= beforeRestore || !requests.at(-1)?.continueRun)
    throw new Error("Saved run did not resume after refresh");
  console.log(
    "Chat browser smoke passed: empty HTTP error, restored prompt, streamed response, retained partial response, non-duplicating retry, live animations, automatic continuation, and refresh restoration.",
  );
} finally {
  await browser.close();
}
