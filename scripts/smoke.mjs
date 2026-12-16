import { chromium as playwright } from "@playwright/test";
import chromium, { inflate } from "@sparticuz/chromium";
import { mkdirSync } from "node:fs";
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
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (message) => {
  if (message.type() === "error" && /hydration|hydrated/i.test(message.text()))
    errors.push(message.text());
});
await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
await page
  .getByRole("heading", { name: "What will you build today?" })
  .waitFor();
mkdirSync("artifacts", { recursive: true });
await page.screenshot({
  path: "artifacts/workspace.png",
  fullPage: true,
  caret: "initial",
});
await page.getByRole("button", { name: "Build an application" }).click();
if (
  !(
    await page.getByRole("textbox", { name: "Message composer" }).inputValue()
  ).includes("build a new application")
)
  throw new Error("Suggestion did not populate composer");
await page.getByRole("button", { name: "Select model" }).first().click();
await page.getByRole("heading", { name: "Choose your model" }).waitFor();
await page.getByRole("button", { name: "Close dialog" }).click();
await page.getByRole("button", { name: "Settings", exact: true }).click();
await page.getByRole("heading", { name: "AI Providers" }).waitFor();
await page.screenshot({
  path: "artifacts/providers.png",
  fullPage: true,
  caret: "initial",
});
await page
  .getByRole("button", { name: "Connect", exact: true })
  .first()
  .click();
await page.getByRole("heading", { name: "Connect OpenRouter" }).waitFor();
await page.getByRole("button", { name: "Close dialog" }).click();
await page.goto("http://localhost:3000/signin", { waitUntil: "networkidle" });
await page.getByRole("heading", { name: "Welcome back." }).waitFor();
await page.screenshot({
  path: "artifacts/signin.png",
  fullPage: true,
  caret: "initial",
});
await page.goto("http://localhost:3000/landing", { waitUntil: "networkidle" });
await page.getByRole("heading", { name: /From idea to production/ }).waitFor();
await page.screenshot({
  path: "artifacts/landing.png",
  fullPage: true,
  caret: "initial",
});
if (
  await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
)
  throw new Error("Landing page overflows horizontally");
await page.goto("http://localhost:3000/dashboard", {
  waitUntil: "networkidle",
});
if (!page.url().includes("/signin"))
  throw new Error("Dashboard route is not protected");
await page.setViewportSize({ width: 390, height: 844 });
await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
await page
  .getByRole("heading", { name: "What will you build today?" })
  .waitFor();
await page.getByRole("button", { name: "Open navigation" }).click();
await page.getByRole("button", { name: "New chat" }).waitFor();
if (
  await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
)
  throw new Error("Mobile workspace overflows horizontally");
await page.goto("http://localhost:3000/landing", { waitUntil: "networkidle" });
await page.getByRole("heading", { name: /From idea to production/ }).waitFor();
if (
  await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
)
  throw new Error("Mobile landing page overflows horizontally");
if (errors.length) throw new Error(errors.join("\n"));
console.log(
  "Browser smoke passed: workspace, suggestions, model dialog, settings, provider dialog, sign-in, landing, protected route, mobile navigation.",
);
await browser.close();
