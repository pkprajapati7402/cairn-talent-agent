import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

function readLocalAdminPassword(): string | undefined {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return undefined;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (line.startsWith("ADMIN_PASSWORD=")) {
      return line.slice("ADMIN_PASSWORD=".length).trim();
    }
  }
  return undefined;
}

test.describe("Cairn E2E Smoke Test", () => {
  test("health endpoint, grounded chat, message info, feedback, and sample resume on desktop", async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    const healthRes = await request.get("/api/health");
    expect(healthRes.ok()).toBe(true);
    const healthJson = (await healthRes.json()) as { ok: boolean };
    expect(healthJson.ok).toBe(true);

    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Grounded Alumnx Assistant/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Admin Dashboard/i }),
    ).toBeVisible();

    await page.getByRole("link", { name: /Launch WhatsApp Chat/i }).click();
    await expect(page).toHaveURL(/\/chat$/);

    await expect(
      page.getByRole("heading", { name: /Ask anything about Alumnx AI Labs/i }),
    ).toBeVisible();

    // Verify drag-and-drop Resume Upload dialog opens & closes cleanly
    await page.getByRole("button", { name: "Upload PDF/DOCX" }).click();
    await expect(
      page.getByRole("heading", { name: /Upload Resume & Match Alumnx Jobs/i }),
    ).toBeVisible();
    await expect(page.getByText(/Drag & drop your resume here/i)).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();

    // Tap first starter question
    await page
      .getByRole("button", {
        name: /What is the AI FDE Accelerator fee and weekly schedule\?/i,
      })
      .click();

    // Wait for assistant reply & Info button
    const infoBtn = page.getByRole("button", { name: "Message info" }).first();
    await expect(infoBtn).toBeVisible({ timeout: 20_000 });

    // Open Message Info modal
    await infoBtn.click();
    await expect(
      page.getByRole("heading", { name: "Message Info" }),
    ).toBeVisible();
    await expect(page.getByText(/Cited Knowledge Base Sources/i)).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();

    // Submit thumbs-up feedback
    await page.getByRole("button", { name: "Thumbs up" }).first().click();

    // Start new chat and test conversational resume flow (prompt -> sample attachment bubble -> follow-up)
    await page.getByRole("button", { name: "New chat" }).click();
    await page
      .getByRole("button", {
        name: /Can you review my resume and suggest relevant job opportunities\?/i,
      })
      .click();
    await expect(
      page.locator("section").getByText(/upload your resume in PDF or Word/i),
    ).toBeVisible({ timeout: 15_000 });

    await page
      .getByRole("button", { name: "Try sample resume" })
      .first()
      .click();
    await expect(
      page.getByRole("heading", { name: /Sample Resume Profile/i }),
    ).toBeVisible();
    await expect(page.getByText(/personal items? redacted/i)).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();

    await expect(
      page.getByText("Sample_Resume.pdf", { exact: true }),
    ).toBeVisible();

    await page
      .getByLabel("Type a message")
      .fill("Can you also share the key skills I should highlight for these roles?");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(
      page
        .locator("section")
        .getByText(/key skills you should highlight|you can highlight:/i)
        .last(),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.locator("section").getByText(/Python/i).last(),
    ).toBeVisible();
  });

  test("mobile 360px layout renders cleanly with back navigation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/chat");

    await expect(page.getByLabel("Type a message")).toBeVisible();
    const backBtn = page.getByRole("button", { name: "Back to chat list" });
    await expect(backBtn).toBeVisible();
    await backBtn.click();
    await expect(
      page.getByRole("button", { name: "Delete my data" }),
    ).toBeVisible();
  });

  test("admin dashboard enforces password gate and loads all analytics tabs", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin");

    await expect(
      page.getByRole("heading", { name: "Cairn Analytics Dashboard" }),
    ).toBeVisible();

    const adminPassword = readLocalAdminPassword();
    test.skip(!adminPassword, "ADMIN_PASSWORD not set for admin login smoke test");

    await page.getByLabel("Admin Password").fill(adminPassword!);
    await page.getByRole("button", { name: "Sign in to Dashboard" }).click();

    await expect(
      page.getByRole("heading", { name: /Cairn Analytics & Cost Dashboard/i }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByRole("button", { name: "Ping Live MCP" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Export CSV" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Question Types" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Sentiment Distribution" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Feedback Source" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Token Usage & Cost Trend/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Recent Conversations" }),
    ).toBeVisible();

    await page.getByRole("tab", { name: /Sentiment & Feedback/i }).click();
    await expect(
      page.getByRole("heading", { name: "Human Provided" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "AI Evaluated" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Human vs\. AI Sentiment Distribution/i }),
    ).toBeVisible();

    await page.getByRole("tab", { name: /Tokens & Cost/i }).click();
    await expect(
      page.getByRole("heading", { name: /Tokens & Cost by Stage/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Token Mix by Pipeline Stage/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Query Latency & Token Trajectory/i }),
    ).toBeVisible();

    await page.getByRole("tab", { name: /Gap & Conflict Desk/i }).click();
    await expect(
      page.getByRole("heading", { name: /KB Audit Conflicts/i }),
    ).toBeVisible();
  });
});
