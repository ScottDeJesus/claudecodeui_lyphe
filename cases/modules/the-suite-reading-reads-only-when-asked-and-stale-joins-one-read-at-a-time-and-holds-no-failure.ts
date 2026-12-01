// protects: server/modules/test-suite/test-suite.reading.ts
// writes: none
// The test suite's one held reading (test-suite-screen, seam C): nothing reads but a current() that finds the reading
// stale or absent; callers of one generation join one read; a stale() that lands while a read is out makes that read's
// answer stale on arrival, and the caller behind it waits for it to end before it reads (one read at a time); a failed
// read answers its own error and holds nothing, so the next current() reads again. The read is a stand-in resolved by hand.

import { broken, held, runCase } from "../lib/case.mjs";

const READING = new URL("../../server/modules/test-suite/test-suite.reading.ts", import.meta.url).href;
const settle = async () => { for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve)); };
const firstLine = (error: unknown): string => String((error as any)?.message ?? error).split("\n")[0].slice(0, 160);

runCase(async () => {
  let mod: any;
  try {
    mod = await import(READING);
  } catch (error) {
    return broken("test-suite.reading.ts would not load: " + firstLine(error));
  }
  if (typeof mod.createSuiteReading !== "function") return broken("test-suite.reading.ts exports no createSuiteReading");
  let reads = 0;
  let active = 0;
  let most = 0;
  const out: Array<{ resolve: (v: any) => void; reject: (e: Error) => void }> = [];
  const reading = mod.createSuiteReading(() => {
    reads += 1;
    active += 1;
    most = Math.max(most, active);
    return new Promise((resolve, reject) => out.push({
      resolve: (v: any) => { active -= 1; resolve(v); },
      reject: (e: Error) => { active -= 1; reject(e); },
    }));
  });
  const answer = (tag: string) => ({ at: Date.now(), cases: [], stats: { ok: false, error: tag } });
  const tagOf = (r: any) => r?.stats?.error;
  const next = () => out.shift() as { resolve: (v: any) => void; reject: (e: Error) => void };

  reading.stale();
  await settle();
  if (reads !== 0) return broken("a stale() with no caller read " + reads + " time(s)");
  const a1 = reading.current();
  const a2 = reading.current();
  await settle();
  if (reads !== 1) return broken("two callers of a reading never taken started " + reads + " reads, not one they share");
  next().resolve(answer("A"));
  const [g1, g2] = await Promise.all([a1, a2]);
  if (tagOf(g1) !== "A" || tagOf(g2) !== "A") return broken("the two joined callers got " + tagOf(g1) + " and " + tagOf(g2) + ", not A");
  const g3 = await reading.current();
  if (reads !== 1 || tagOf(g3) !== "A") return broken("a current() with no stale() since read again (reads " + reads + ", got " + tagOf(g3) + ")");

  reading.stale();
  const b1 = reading.current();
  await settle();
  if (reads !== 2) return broken("a current() after stale() did not read (reads " + reads + ")");
  reading.stale();
  const c1 = reading.current();
  await settle();
  if (reads !== 2) return broken("a stale() while a read was out started a second read beside it (reads " + reads + ")");
  next().resolve(answer("B"));
  if (tagOf(await b1) !== "B") return broken("the caller whose read was out did not get that read's answer");
  await settle();
  if (reads !== 3) return broken("the reading made stale while its read was out was not read again for the waiting caller (reads " + reads + ")");
  next().resolve(answer("C"));
  const c = tagOf(await c1);
  if (c !== "C") return broken("the waiting caller got " + c + ", not the read that started after its stale()");
  if (tagOf(await reading.current()) !== "C" || reads !== 3) return broken("the reading C was not held");

  reading.stale();
  const d1 = reading.current();
  await settle();
  next().reject(new Error("athena door said no"));
  let said = "";
  try {
    await d1;
  } catch (error) {
    said = firstLine(error);
  }
  if (said !== "athena door said no") return broken("a failed read answered its caller " + (said ? "\"" + said + "\"" : "a reading") + ", not its error");
  const e1 = reading.current();
  await settle();
  if (reads !== 5) return broken("the current() after a failed read did not read again (reads " + reads + "): a failure was held");
  next().resolve(answer("E"));
  if (tagOf(await e1) !== "E") return broken("the read after a failure did not answer");
  if (most !== 1) return broken(most + " reads ran at once");
  return held("5 reads for 8 current() calls: none on stale() alone, joined callers shared one, a stale() mid-read made the waiter read once after it, one read at a time, a failed read held nothing");
});
