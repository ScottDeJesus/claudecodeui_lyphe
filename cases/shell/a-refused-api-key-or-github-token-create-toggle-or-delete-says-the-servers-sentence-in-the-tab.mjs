// With the API & Tokens tab's lists loaded and each write refused with {success:false, error}, each press shows the server's
// sentence in the tab: create, toggle and delete of an API key, and of a GitHub token. An unanswered write (the request aborted)
// changes the tab's words too, and a refused create's sentence is gone once the next create lands. At 1440x900 and 390x844.
// Every request is answered in the page; nothing reaches the server and nothing is written.
//
// protects: src/modules/settings/hooks/useCredentialsSettings.ts, src/modules/settings/tabs/api-settings/CredentialsSettingsTab.tsx, src/modules/settings/tabs/api-settings/sections/ApiKeysSection.tsx, src/modules/settings/tabs/api-settings/sections/GithubCredentialsSection.tsx, src/shared/api.ts
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { SIZES, answerCredentials, openApiTab, reopenApiTab, rowOf, until, windowText, words, WINDOW } from "../lib/api_tab.mjs";

const PLACES = { keys: "ApiKeysSection.tsx", tokens: "GithubCredentialsSection.tsx" };
// The runner keeps 400 characters of a verdict line: it opens with every failing file, then the details.
const lead = (faults) => "fails in useCredentialsSettings.ts, CredentialsSettingsTab.tsx" + ["ApiKeysSection.tsx", "GithubCredentialsSection.tsx"].filter((n) => faults.some((f) => f.includes(n))).map((n) => ", " + n).join("") + " — ";
const refuse = (error) => ({ status: 400, body: { success: false, error } });
const ISO = new Date().toISOString();

runCase(async (t) => {
  const faults = [];
  for (const viewport of SIZES) {
    const at = viewport.width + "x" + viewport.height;
    const page = await withPage(t, { viewport });
    page.on("dialog", (dialog) => dialog.accept());
    // One mutable answer per list: "refuse" says the sentence, "abort" drops the request, "land" lets a create succeed.
    const mode = { keys: "refuse", creds: "refuse" };
    const door = await answerCredentials(page, {
      keys: (method, path) => {
        if (method === "GET") return null;
        if (mode.keys === "abort") return "abort";
        if (mode.keys === "land") return { status: 200, body: { success: true, apiKey: { id: "case-new", keyName: "case key", apiKey: "ck_full", createdAt: ISO } } };
        return refuse("case: " + method + " key refused");
      },
      creds: (method) => {
        if (method === "GET") return null;
        if (mode.creds === "abort") return "abort";
        if (mode.creds === "land") return { status: 200, body: { success: true } };
        return refuse("case: " + method + " token refused");
      },
    });
    await openApiTab(page);
    const win = page.locator(WINDOW);

    // A press, then a wait for what it must say; the fault names the press.
    const expectSentence = async (places, label, sentence, press) => {
      await press();
      if (!(await until(async () => (await windowText(page)).includes(sentence), 6000))) {
        faults.push(places + " at " + at + ": " + label + " refused shows no \"" + sentence + "\" in the tab");
        return false;
      }
      return true;
    };
    const expectChange = async (places, label, press) => {
      const before = await windowText(page);
      await press();
      await page.waitForTimeout(1500);
      if ((await windowText(page)) === before) faults.push(places + " at " + at + ": " + label + " with no answer changes none of the tab's words");
    };

    // API keys
    await reopenApiTab(page);
    const openKeyForm = async () => {
      await win.getByRole("button", { name: words.newButton, exact: true }).first().click();
      await win.getByPlaceholder(words.form.placeholder).fill("case key");
    };
    await openKeyForm();
    const createdKey = await expectSentence(PLACES.keys, "a create", "case: POST key refused", () => win.getByRole("button", { name: words.form.createButton, exact: true }).first().click());
    if (createdKey) {
      mode.keys = "land";
      if ((await win.getByPlaceholder(words.form.placeholder).count()) === 0) await openKeyForm();
      await win.getByRole("button", { name: words.form.createButton, exact: true }).first().click();
      if (!(await until(async () => !(await windowText(page)).includes("case: POST key refused"), 6000))) faults.push(PLACES.keys + " at " + at + ": the refused create's sentence stays after the next create landed");
    }
    mode.keys = "refuse";
    await reopenApiTab(page);
    await expectSentence(PLACES.keys, "a toggle", "case: PATCH key refused", () => rowOf(page, "Case key").locator("button").first().click());
    await reopenApiTab(page);
    await expectSentence(PLACES.keys, "a delete", "case: DELETE key refused", () => rowOf(page, "Case key").locator("button").last().click());
    mode.keys = "abort";
    await reopenApiTab(page);
    await expectChange(PLACES.keys, "a toggle", () => rowOf(page, "Case key").locator("button").first().click());

    // GitHub tokens
    mode.keys = "refuse";
    await reopenApiTab(page);
    await win.getByRole("button", { name: words.github.addButton, exact: true }).first().click();
    await win.getByPlaceholder(words.github.form.namePlaceholder).fill("case token");
    await win.getByPlaceholder(words.github.form.tokenPlaceholder).fill("ghp_case_not_a_real_token");
    await expectSentence(PLACES.tokens, "an add", "case: POST token refused", () => win.getByRole("button", { name: words.github.form.addButton, exact: true }).last().click());
    await reopenApiTab(page);
    await expectSentence(PLACES.tokens, "a toggle", "case: PATCH token refused", () => rowOf(page, "Case token").locator("button").first().click());
    await reopenApiTab(page);
    await expectSentence(PLACES.tokens, "a delete", "case: DELETE token refused", () => rowOf(page, "Case token").locator("button").last().click());
    mode.creds = "abort";
    await reopenApiTab(page);
    await expectChange(PLACES.tokens, "a toggle", () => rowOf(page, "Case token").locator("button").first().click());

    const live = door.requests.filter((r) => r.method !== "GET").length;
    if (live === 0) faults.push("the case's presses sent no write at " + at + " — it judged nothing");
  }
  if (faults.length) return broken(lead(faults) + faults.join(" | "));
  return held("a refused key and token create, toggle and delete each show the server's sentence, an unanswered toggle changes the tab, and a landed create clears the old sentence, at 1440x900 and 390x844");
});
