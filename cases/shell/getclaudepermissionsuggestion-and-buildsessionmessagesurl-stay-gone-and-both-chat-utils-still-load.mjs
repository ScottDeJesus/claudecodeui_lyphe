// protects: src/modules/chat/utils/chatPermissions.ts, src/modules/chat/utils/sessionMessagePagination.ts, src/shared/api.ts, src/shared/types.ts
// writes: none
//
// Card "chat/utils: getClaudePermissionSuggestion has no caller, and the buildSessionMessagesUrl re-export outlived the
// tests it was kept for": chatPermissions.ts declared getClaudePermissionSuggestion, which nothing called, and
// sessionMessagePagination.ts re-exported sessionMessagesUrl as buildSessionMessagesUrl "because the pagination tests
// cover its shape" — tests long removed. The card removes both. This case holds that they stay gone and that what they
// sat beside stays: a signed-in page at 1440x900 and 390x844 imports both modules from the dev client and reads their
// export lists — no getClaudePermissionSuggestion, no buildSessionMessagesUrl, and buildClaudeToolPermissionEntry,
// grantClaudeToolPermission, formatToolInputForDisplay and mergeLatestServerPage still there (the modules still load);
// no tracked file outside cases/ names either removed name; sessionMessagesUrl is still exported by src/shared/api and
// ClaudePermissionSuggestion still declared in src/shared/types. A BROKEN line names each thing found wrong.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const PERMS = "/src/modules/chat/utils/chatPermissions.ts";
const PAGES = "/src/modules/chat/utils/sessionMessagePagination.ts";
const GONE = ["getClaudePermissionSuggestion", "buildSessionMessagesUrl"];
const KEPT_PERMS = ["buildClaudeToolPermissionEntry", "grantClaudeToolPermission", "formatToolInputForDisplay"];
const KEPT_PAGES = ["mergeLatestServerPage", "SESSION_MESSAGES_PAGE_SIZE"];
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function gitGrep(args) {
  try {
    return execFileSync("git", ["grep", "-n", ...args], { cwd: REPO, encoding: "utf8" }).split("\n").filter(Boolean);
  } catch (error) {
    if (error.status === 1) return []; // git grep: no match
    throw error;
  }
}

const text = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");

runCase(async (t) => {
  const wrong = [];
  const said = [];
  for (const gone of GONE) {
    const namers = gitGrep(["-w", gone, "--", ".", ":!cases/"]);
    if (namers.length) wrong.push(`${gone} still named at ${namers.join(", ")}`);
  }
  if (!/export\s+(const|function)\s+sessionMessagesUrl\b/.test(text("src/shared/api.ts"))) wrong.push("src/shared/api.ts no longer exports sessionMessagesUrl");
  if (!/\bClaudePermissionSuggestion\b/.test(text("src/shared/types.ts"))) wrong.push("src/shared/types.ts no longer declares ClaudePermissionSuggestion");
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async ({ perms, pages }) => {
      const keys = async (p) => {
        try { return { names: Object.keys(await import(p)) }; } catch (e) { return { error: String(e && e.message || e).slice(0, 160) }; }
      };
      return { perms: await keys(perms), pages: await keys(pages) };
    }, { perms: PERMS, pages: PAGES });
    for (const [label, mod, kept] of [["chatPermissions", got.perms, KEPT_PERMS], ["sessionMessagePagination", got.pages, KEPT_PAGES]]) {
      if (mod.error) { wrong.push(`at ${size.name} ${label} would not load: ${mod.error}`); continue; }
      for (const gone of GONE) if (mod.names.includes(gone)) wrong.push(`at ${size.name} ${label} still exports ${gone}`);
      const lost = kept.filter((k) => !mod.names.includes(k));
      if (lost.length) wrong.push(`at ${size.name} ${label} lost ${lost.join(", ")}`);
    }
    if (!got.perms.error && !got.pages.error) said.push(`${size.name}: chatPermissions ${got.perms.names.length} exports, sessionMessagePagination ${got.pages.names.length}`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`neither getClaudePermissionSuggestion nor buildSessionMessagesUrl is named or exported, sessionMessagesUrl and ClaudePermissionSuggestion stand, and ${said.join("; ")}`);
});
