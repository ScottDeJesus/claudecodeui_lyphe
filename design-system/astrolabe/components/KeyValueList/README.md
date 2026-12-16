# KeyValueList

Label/value rows on the telemetry grid: a label column (`size-label`, 78px, unless `labelWidth` sets it), values in the rest.

- **Provide** `items` as `[label, value]` pairs or `{label, value}`; a value may be an element (Status).
- Labels are uppercase `ink-muted`; values are `ink` and drawn whole: a long value wraps under itself, and an unbroken run (a path) breaks where the column ends. A missing value shows an em dash.
- The 78px column holds about eleven characters. A list with longer labels gives `labelWidth`: `'fit'` sizes the column to the longest label, up to half the list; a number is a width in px, for several lists that share one column. It sets `--ast-kv-label`. A label stays on one line: widen the column, never shorten a source's own field name. It sits on the first line of its value, whatever the value's height.
- Units follow the number after a space ("312 ms"); separate qualifiers with a middle dot ("312 ms · pre-roll 320").
- It is words and numbers, so it lives in what a click opened: an Opening or a Sheet. Never place it on a screen by default.
