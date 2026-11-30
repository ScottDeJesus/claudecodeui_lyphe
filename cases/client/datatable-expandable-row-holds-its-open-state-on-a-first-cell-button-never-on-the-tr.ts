// protects: src/shared/ui/DataTable.tsx
// writes: none
//
// The kit's DataTable (src/shared/ui/DataTable.tsx), handed onExpand and renderExpanded, lets a row open under itself.
// A plain table row may not carry aria-expanded (axe-core: aria-conditional-attr, "supported with treegrid rows, but not
// table"), so a screen reader may never say whether a row is open. THE OPEN STATE LIVES ON A REAL BUTTON IN THE ROW'S
// FIRST CELL: no body <tr> carries aria-expanded or a tab stop; the first cell wraps its content in a
// <button type="button"> whose aria-expanded is the row's state; the open row's button names its panel in
// aria-controls, and that id is the panel's and unique even with two tables of the same row keys on one page (the Web
// walks section draws Apps and Autocorrection side by side). A table with no onExpand stays plain: no row button, no
// aria-expanded.
//
// The component is imported in node and rendered to static markup with React's own server renderer; the markup is read
// with plain patterns. Nothing is drawn on a screen and nothing leaves the process. The props are DataTable's own
// (rows, columns, rowKey, label, expanded, onExpand, renderExpanded); a rename is a change to how this case finds it.

import { broken, held, runCase } from "../lib/case.mjs";

type Row = { name: string; count: number };
const ROWS: Row[] = [
  { name: "Alpha", count: 3 },
  { name: "Beta", count: 7 },
];
const PLACE = "src/shared/ui/DataTable.tsx";

type Tr = { attrs: string; inner: string; whole: string };
const bodies = (html: string): string[] =>
  [...html.matchAll(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/g)].map((m) => m[1]);
const rowsOf = (body: string): Tr[] =>
  [...body.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g)].map((m) => ({ attrs: m[1], inner: m[2], whole: m[0] }));
const attr = (tag: string, key: string): string | null => {
  const m = tag.match(new RegExp(`\\s${key}="([^"]*)"`));
  return m ? m[1] : null;
};
const countId = (html: string, id: string): number => html.split(` id="${id}"`).length - 1;

runCase(async () => {
  const { createElement, Fragment } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const mod = await import("../../src/shared/ui/DataTable.tsx");
  const DataTable = (mod as Record<string, unknown>).DataTable;
  if (typeof DataTable !== "function") return broken(`${PLACE}: exports no DataTable function`);

  const columns = [
    { key: "name", label: "Name", sortValue: (r: Row) => r.name, render: (r: Row) => r.name },
    { key: "count", label: "Count", align: "end", sortValue: (r: Row) => r.count, render: (r: Row) => String(r.count) },
  ];
  const table = (label: string, openable: boolean) =>
    createElement(DataTable as never, {
      rows: ROWS,
      columns,
      rowKey: (r: Row) => r.name.toLowerCase(),
      label,
      ...(openable
        ? { expanded: "beta", onExpand: () => {}, renderExpanded: (r: Row) => createElement("p", null, `detail of ${r.name}`) }
        : {}),
    } as never);

  const one = renderToStaticMarkup(table("Apps", true));
  const two = renderToStaticMarkup(createElement(Fragment, null, table("Apps", true), table("Autocorrection", true)));
  const plain = renderToStaticMarkup(table("Plain", false));

  const wrong: string[] = [];
  const trs = rowsOf(bodies(one)[0] ?? "");
  const panel = trs.find((r) => r.inner.includes("detail of Beta"));
  if (!panel) wrong.push("the open row draws no panel holding its renderExpanded");
  let controlsSeen = "";
  for (const [name, state] of [["Alpha", "false"], ["Beta", "true"]] as const) {
    const tr = trs.find((r) => !r.inner.includes("detail of") && r.inner.includes(name));
    if (!tr) {
      wrong.push(`no body row draws ${name}`);
      continue;
    }
    if (attr(tr.attrs, "aria-expanded") !== null) wrong.push(`the <tr> of row ${name} carries aria-expanded="${attr(tr.attrs, "aria-expanded")}"`);
    if (attr(tr.attrs, "tabindex") !== null) wrong.push(`the <tr> of row ${name} takes a tab stop (tabindex="${attr(tr.attrs, "tabindex")}")`);
    if (attr(tr.attrs, "role") === "button") wrong.push(`the <tr> of row ${name} is role="button"`);
    const cell = tr.inner.match(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/);
    const button = cell?.[1].match(/<button\b([^>]*)>([\s\S]*?)<\/button>/);
    if (!button) {
      wrong.push(`row ${name}'s first cell holds no <button> carrying its open state`);
      continue;
    }
    if (attr(button[1], "type") !== "button") wrong.push(`row ${name}'s button is type="${attr(button[1], "type")}", not "button"`);
    if (attr(button[1], "aria-expanded") !== state) {
      wrong.push(`row ${name}'s button says aria-expanded="${attr(button[1], "aria-expanded")}" where the row is ${state === "true" ? "open" : "closed"}`);
    }
    if (!button[2].includes(name)) wrong.push(`row ${name}'s button does not wrap its first cell's content "${name}"`);
    if (state === "true") {
      const controls = attr(button[1], "aria-controls");
      if (!controls) wrong.push("the open row's button carries no aria-controls");
      else if (!panel || !panel.whole.includes(` id="${controls}"`)) wrong.push(`the open row's aria-controls="${controls}" names no id in its panel`);
      else controlsSeen = controls;
    }
  }
  const expandedCount = (one.match(/\saria-expanded="/g) ?? []).length;
  if (expandedCount !== 2) wrong.push(`a table of two openable rows carries aria-expanded ${expandedCount} times, not once per row's button (2)`);

  const ids = [...two.matchAll(/\saria-controls="([^"]*)"/g)].map((m) => m[1]);
  if (ids.length !== 2) wrong.push(`two tables with one open row each carry ${ids.length} aria-controls, not 2`);
  else {
    if (ids[0] === ids[1]) wrong.push(`two tables of the same row keys give both open rows one aria-controls id "${ids[0]}"`);
    for (const id of new Set(ids)) {
      const n = countId(two, id);
      if (n !== 1) wrong.push(`id "${id}" stands ${n} times on a page of two tables`);
    }
  }

  const plainBody = bodies(plain).join("");
  if (/<button\b/.test(plainBody)) wrong.push("a table with no onExpand draws a button in its rows");
  if (/\saria-expanded="/.test(plain)) wrong.push("a table with no onExpand carries aria-expanded");
  if (/\stabindex="/.test(plainBody)) wrong.push("a table with no onExpand gives a row a tab stop");

  if (wrong.length > 0) return broken(`${PLACE}: ${wrong.join("; ")}`);
  return held(`rows carry no aria-expanded or tab stop; the first-cell buttons say false/true, the open one controls "${controlsSeen}", two tables give ids ${ids.join(" and ")}, a plain table draws no row button`);
});
