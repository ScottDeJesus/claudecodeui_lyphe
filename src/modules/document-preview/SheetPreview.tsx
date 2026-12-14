import { useContext, useEffect, useState } from 'react';
import type { WorkSheet } from 'xlsx';

import { EmptyState, Spinner, Tabs } from '@/shared/ui';
import type { DocumentViewProps } from '@/shared/types';
import { DocumentFrameContext } from '@/modules/document-preview/DocumentPreview';

/** The most rows the grid draws. The read asks for one more, which is how a cut is told from an end. */
const MAX_ROWS = 1000;
/** The most columns the grid draws, however wide the sheet is. */
const MAX_COLUMNS = 100;

/**
 * The window of the sheet the grid holds against what the sheet has; the footer says the difference in
 * words. Rows and columns are counted from 0 here, as SheetJS counts them: row 0 is "1", column 0 is "A".
 */
type SheetExtent = {
  /** Rows drawn in the grid — at most 1,000. */
  shownRows: number;
  /** The sheet's last row number, when its range says so; null when the file does not record one. */
  totalRows: number | null;
  /** True when the sheet has more rows than the grid draws. */
  rowsCut: boolean;
  /** The sheet row the grid's first row is: 0, or the data's own first row when it would not fit from row 1. */
  firstRow: number;
  /** The sheet column the grid's first column is: 0, or the data's own first column when it would not fit from A. */
  firstColumn: number;
  /** The last sheet column the grid draws. */
  lastColumn: number;
  /** The sheet's own last column: past `lastColumn` when the grid stops short of it. */
  sheetLastColumn: number;
};

/** One workbook as the grid reads it: every sheet's name, its window of cells, and its extent. */
type SheetBook = {
  names: string[];
  rows: Map<string, string[][]>;
  extents: Map<string, SheetExtent>;
};

/** What a sheet is before its cells are read, and what a genuinely empty sheet keeps. */
const EMPTY_EXTENT: SheetExtent = {
  shownRows: 0,
  totalRows: null,
  rowsCut: false,
  firstRow: 0,
  firstColumn: 0,
  lastColumn: 0,
  sheetLastColumn: 0,
};

/** A cell as the grid draws it: text. A date keeps its day, because that is what the sheet meant. */
function cellText(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell);
}

/** `0` → `A`, `25` → `Z`, `26` → `AA`: the letters a spreadsheet reader navigates by. */
function columnLetter(index: number): string {
  let letters = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}

/** `0` → `1`, `1499` → `1,500`: a row as its header numbers it, in the reader's grouping. */
const rowNumber = (index: number) => (index + 1).toLocaleString('en-US');

/** A count in the reader's grouping, with its noun made singular for one. */
const countOf = (value: number, noun: string) => `${value.toLocaleString('en-US')} ${noun}${value === 1 ? '' : 's'}`;

/** `column CZ`, or `columns CZ to DA`: a run of the sheet named by its two ends. */
const spanOf = (noun: string, first: string, last: string) =>
  first === last ? `${noun} ${first}` : `${noun}s ${first} to ${last}`;

/**
 * The footer's sentence: how much of the sheet is on screen, and when the grid stopped short. A grid that
 * starts at its data instead of at A1 names the rows or columns it draws and says the ones before them are
 * empty, so a first header that reads "CZ" is an answer and not a puzzle.
 */
function extentText(extent: SheetExtent): string {
  const { shownRows, totalRows, rowsCut, firstRow, firstColumn, lastColumn, sheetLastColumn } = extent;
  let text: string;
  if (firstRow > 0) {
    const drawn = spanOf('row', rowNumber(firstRow), rowNumber(firstRow + Math.max(shownRows, 1) - 1));
    text =
      rowsCut && totalRows !== null
        ? `Showing ${drawn} of ${totalRows.toLocaleString('en-US')}`
        : drawn.charAt(0).toUpperCase() + drawn.slice(1);
  } else if (!rowsCut) {
    text = countOf(totalRows ?? shownRows, 'row');
  } else if (totalRows === null) {
    text = `Showing the first ${countOf(shownRows, 'row')}`;
  } else {
    text = `Showing the first ${shownRows.toLocaleString('en-US')} of ${countOf(totalRows, 'row')}`;
  }

  const columnsCut = sheetLastColumn > lastColumn;
  if (firstColumn > 0) {
    text += ` in ${spanOf('column', columnLetter(firstColumn), columnLetter(lastColumn))}`;
  } else if (columnsCut) {
    text += ' and the first 100 columns';
  }

  const empty = [
    firstRow > 0 ? spanOf('row', '1', rowNumber(firstRow - 1)) : '',
    firstColumn > 0 ? spanOf('column', 'A', columnLetter(firstColumn - 1)) : '',
  ].filter(Boolean);
  const notes = [
    empty.length > 0 ? `${empty.join(' and ')} ${/ to | and /.test(empty.join(' and ')) ? 'are' : 'is'} empty` : '',
    firstColumn > 0 && columnsCut ? `the sheet runs on to column ${columnLetter(sheetLastColumn)}` : '',
  ].filter(Boolean);
  return notes.length > 0 ? `${text}; ${notes.join(', and ')}` : text;
}

/**
 * A spreadsheet or a CSV/TSV file, drawn as a grid a reader can scan.
 *
 * Used by this module's DocumentPreview (through the registry) for a workbook (`sheet`) and for
 * the Table view of a `.csv`/`.tsv` file (`delimited`).
 *
 * The grid is its own scroll container on both axes, so the column letters stay pinned to its top
 * and the row numbers to its left however far the reader goes. It draws at most 1,000 rows and 100
 * columns, from A1 — or from the data's own first row or column when it would not fit that window — and
 * the footer says in words what is drawn, because a grid that silently stops looks like a sheet that
 * ends. A workbook shows its sheet names as tabs; a CSV has one sheet and shows none.
 */
export function SheetPreview({ kind, name, blob }: DocumentViewProps) {
  // The workbook as read once per blob. Null until the read settles, which is a state the pane says
  // out loud — see the reading notice below — rather than drawing a grid of nothing.
  const [book, setBook] = useState<SheetBook | null>(null);
  // Which sheet of the workbook the grid is drawing. The file holds several and the reader picks
  // one; the grid, the footer and the tabs all read this one choice.
  const [activeSheet, setActiveSheet] = useState('');
  const frame = useContext(DocumentFrameContext);
  const sheets = book?.names ?? [];
  const rows = book?.rows.get(activeSheet) ?? [];
  const extent = book?.extents.get(activeSheet) ?? EMPTY_EXTENT;

  const columnCount = rows.reduce((widest, row) => Math.max(widest, row.length), 0);
  const columns = Array.from({ length: columnCount }, (_, index) => columnLetter(extent.firstColumn + index));

  // One read per blob, with SheetJS imported here: the library is fetched when a sheet or a CSV is
  // opened and never with the Files tab. `sheetRows` asks for one row past the window, which is what
  // lets a workbook that runs on past 1,000 rows say so instead of stopping at the grid's edge.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const XLSX = await import('xlsx');
        const source = kind === 'delimited' ? await blob.text() : new Uint8Array(await blob.arrayBuffer());
        const type = kind === 'delimited' ? 'string' : 'array';
        const workbook = XLSX.read(source, { type, sheetRows: MAX_ROWS + 1 });
        if (cancelled) {
          return;
        }
        const rangeOf = (reference: unknown) =>
          typeof reference === 'string' && reference ? XLSX.utils.decode_range(reference) : null;

        const rowsBySheet = new Map<string, string[][]>();
        const extentsBySheet = new Map<string, SheetExtent>();
        workbook.SheetNames.forEach((sheetName, sheetIndex) => {
          const firstRead: WorkSheet | undefined = workbook.Sheets[sheetName];
          if (!firstRead) return;
          // The range the FILE holds: `!fullref` where this read stopped early, because SheetJS then clips
          // `!ref` to the cells it read; else `!ref` itself.
          const fileRange = rangeOf(firstRead['!fullref']) ?? rangeOf(firstRead['!ref']);
          // The window starts at A1, not where the used range starts: SheetJS otherwise hands back the
          // block at `!ref`'s start, and a grid numbered from 1 and lettered from A would draw a sheet
          // whose data starts at B3 with its B3 cell under "A" in row "1". Leading blank rows and columns
          // are drawn as a spreadsheet app draws them — as long as the data then fits the window. When it
          // does not (it starts past A or row 1 and runs past CV or row 1,000), a window pinned to A1
          // would spend itself on blanks and leave data out of reach, so on that axis it starts at the
          // data's own first row or column, and the headers and the footer carry that start.
          const firstRow = fileRange && fileRange.s.r > 0 && fileRange.e.r >= MAX_ROWS ? fileRange.s.r : 0;
          const firstColumn = fileRange && fileRange.s.c > 0 && fileRange.e.c >= MAX_COLUMNS ? fileRange.s.c : 0;
          // The sheet's last column is the file's, never the clipped read's: a column filled only below
          // the rows read is still a column of the sheet, and the cut is judged against the window.
          const sheetLastColumn = fileRange?.e.c ?? 0;
          const lastColumn = Math.min(sheetLastColumn, firstColumn + MAX_COLUMNS - 1);
          // A window that starts below row 1 needs rows the first read stopped short of. That one sheet
          // is read again, down to one row past its window; the rows before its first hold nothing, so
          // the second read parses no more rows than the first is allowed.
          const deeperRead: WorkSheet | undefined =
            fileRange && firstRow > 0 && fileRange.e.r > MAX_ROWS
              ? XLSX.read(source, { type, sheetRows: firstRow + MAX_ROWS + 1, sheets: [sheetIndex] }).Sheets[sheetName]
              : undefined;
          const sheet = deeperRead ?? firstRead;
          const ownRange = rangeOf(sheet['!ref']);
          // The rows end at the read's own last row, clamped to one past the window (which tells a cut
          // from an end), so a range far down is never built cell by cell only to be sliced away.
          const cells = XLSX.utils.sheet_to_json<unknown[]>(
            sheet,
            ownRange
              ? {
                  header: 1,
                  defval: '',
                  range: {
                    s: { r: firstRow, c: firstColumn },
                    e: { r: Math.min(ownRange.e.r, firstRow + MAX_ROWS), c: lastColumn },
                  },
                }
              : { header: 1, defval: '' },
          );
          const window = cells
            .slice(0, MAX_ROWS)
            .map((row) => row.slice(0, MAX_COLUMNS).map(cellText));
          // `!fullref` is the range the FILE holds, and SheetJS writes it only where the read stopped
          // early. It is therefore the one place a total may be taken from: `!ref` ends at the window's
          // own edge instead — `A1:B1001` for a 1,501-row CSV read with `sheetRows: 1001` — and printing
          // that as the total would say "of 1,001 rows" about a file that has 1,501. A CSV carries no
          // `!fullref` at all, so its total is simply not on the page, and the footer says only how many
          // rows it is showing (I8).
          // The total is the sheet's last row number, so the footer's "of N" agrees with the row headers
          // beside it wherever the window starts.
          const fullRange = rangeOf(sheet['!fullref']);
          const totalRows = fullRange ? fullRange.e.r + 1 : null;
          // The read asks for one row PAST the window, so a window that came back full is itself proof
          // that rows were left off, whatever the file records — which is how a 1,501-row CSV still
          // says it stopped short. Exactly a window of rows is not cut, and says its own total.
          const rowsCut = totalRows !== null ? totalRows > firstRow + window.length : cells.length > MAX_ROWS;
          rowsBySheet.set(sheetName, window);
          extentsBySheet.set(sheetName, {
            shownRows: window.length,
            totalRows,
            rowsCut,
            firstRow,
            firstColumn,
            lastColumn,
            sheetLastColumn,
          });
        });
        if (cancelled) {
          return;
        }
        setBook({ names: [...workbook.SheetNames], rows: rowsBySheet, extents: extentsBySheet });
        setActiveSheet(workbook.SheetNames[0] ?? '');
      } catch (cause) {
        // Reported, not thrown: a file SheetJS cannot read is an answer the frame draws, and a
        // throw from here would reach the browser's own error channel before it reached the boundary.
        if (!cancelled) {
          frame.reportFailure?.(cause);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [blob, frame, kind]);

  // The read is still running. Said off `book` rather than off a second
  // piece of state, because `book` is null for exactly as long as the read is. Without this the pane
  // would say "This sheet is empty" about a file whose cells are still being parsed — and the frame
  // is `ready` throughout, since the bytes it fetched are in hand.
  if (book === null) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-6">
        <Spinner label={`Reading ${name}…`} />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {kind === 'sheet' && (
        <div className="flex-none overflow-x-auto border-b border-border px-3.5">
          <Tabs
            variant="underline"
            ariaLabel="Sheets"
            tabs={sheets.map((sheet) => ({ id: sheet, label: sheet }))}
            active={activeSheet}
            onChange={setActiveSheet}
          />
        </div>
      )}

      {rows.length === 0 ? (
        <div className="p-5">
          <EmptyState title="This sheet is empty" message="It has no cells with anything in them." />
        </div>
      ) : (
        <div role="region" aria-label={name} tabIndex={0} className="min-h-0 flex-1 overflow-auto">
          <table className="border-separate border-spacing-0 text-[12.5px] tabular-nums">
            <thead>
              <tr>
                <th aria-label="Row" className="sticky left-0 top-0 z-20 min-w-11 border-b border-r border-border bg-muted" />
                {columns.map((letter) => (
                  <th key={letter} scope="col" className="sticky top-0 z-10 border-b border-r border-border bg-muted px-2.5 py-1.5 text-center text-xs font-medium text-ink-faint">
                    {letter}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                // The sheet's own row number is the row's identity: rows are drawn from the top
                // and never reordered, and two rows may hold the same cells.
                <tr key={rowIndex}>
                  <th scope="row" className="sticky left-0 z-10 border-b border-r border-border bg-muted px-2.5 py-1.5 text-right text-xs font-medium text-ink-faint">
                    {rowNumber(extent.firstRow + rowIndex)}
                  </th>
                  {columns.map((letter, columnIndex) => (
                    <td key={letter} className="border-b border-r border-border bg-card px-2.5 py-1.5">
                      <span className="block max-w-[320px] truncate">{String(row[columnIndex] ?? '')}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex-none border-t border-border px-3.5 py-2 text-[12.5px] text-muted-foreground">
        {extentText(extent)}
      </div>
    </div>
  );
}
