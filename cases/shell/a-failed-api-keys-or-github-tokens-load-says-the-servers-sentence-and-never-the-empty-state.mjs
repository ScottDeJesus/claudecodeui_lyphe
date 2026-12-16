// With the API & Tokens tab's key list answering 500 {error} (or its GitHub token list answering 401 {error}), opening the tab shows
// that server sentence for the failed list and never its empty state ("No API keys created yet." / "No GitHub tokens added yet.")
// as if the account had none (card: API keys / GitHub credentials settings: failed create, delete, toggle and load show nothing).
// At 1440x900 and 390x844. Both lists are answered in the page; nothing reaches the server and nothing is written.
//
// protects: src/modules/settings/hooks/useCredentialsSettings.ts, src/modules/settings/tabs/api-settings/CredentialsSettingsTab.tsx, src/modules/settings/tabs/api-settings/sections/ApiKeysSection.tsx, src/modules/settings/tabs/api-settings/sections/GithubCredentialsSection.tsx, src/shared/api.ts
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { SIZES, answerCredentials, openApiTab, windowText, words } from "../lib/api_tab.mjs";

const PLACES = { keys: "ApiKeysSection.tsx", tokens: "GithubCredentialsSection.tsx" };
// The runner keeps 400 characters of a verdict line: it opens with every failing file, then the details.
const lead = (faults) => "fails in useCredentialsSettings.ts, CredentialsSettingsTab.tsx" + ["ApiKeysSection.tsx", "GithubCredentialsSection.tsx"].filter((n) => faults.some((f) => f.includes(n))).map((n) => ", " + n).join("") + " — ";
const SCENES = [
  { name: "the key list answering 500", sentence: "case: api keys unreadable", places: PLACES.keys, empty: words.empty,
    keys: () => ({ status: 500, body: { success: false, error: "case: api keys unreadable" } }), creds: null },
  { name: "the GitHub token list answering 401", sentence: "case: github tokens unreadable", places: PLACES.tokens, empty: words.github.empty,
    keys: null, creds: () => ({ status: 401, body: { error: "case: github tokens unreadable" } }) },
];

runCase(async (t) => {
  const faults = [];
  for (const viewport of SIZES) {
    const at = viewport.width + "x" + viewport.height;
    const page = await withPage(t, { viewport });
    // A route that answers one list leaves the other to the page's own door; each scene answers both here.
    for (const scene of SCENES) {
      const door = await answerCredentials(page, { keys: scene.keys, creds: scene.creds });
      await openApiTab(page);
      const text = await windowText(page);
      if (!text.includes(scene.sentence)) faults.push(scene.places + " at " + at + ": with " + scene.name + " the tab shows no \"" + scene.sentence + "\" (it says \"" + text.slice(0, 160) + "\")");
      if (text.includes(scene.empty)) faults.push(scene.places + " at " + at + ": with " + scene.name + " the tab draws its empty state \"" + scene.empty + "\", as if the account had none");
      void door;
      // The next scene starts from a fresh load of the app, its own answers laid over the last scene's.
      await page.context().unrouteAll({ behavior: "ignoreErrors" });
      await page.reload();
    }
  }
  if (faults.length) return broken(lead(faults) + faults.join(" | "));
  return held("a failed key list and a failed GitHub token list each show the server's sentence and never an empty state, at 1440x900 and 390x844");
});
