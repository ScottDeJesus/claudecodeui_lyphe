import { Fragment } from 'react';

type GitPathLabelProps = {
  /** The path as git wrote it. A folder's trailing slash stays with its name. */
  path: string;
  /** The type of the place it is drawn in: its font, its size and how it flexes. */
  className: string;
};

/**
 * A changed file's path, drawn whole at any width with the file's NAME kept in one piece.
 *
 * A path is read from its end: the name tells two rows apart, the directory only says where.
 * So nothing here is cut. The directory may break after any of its slashes (each carries a
 * <wbr>), at a hyphen when that falls later on the line, and inside a word only when one
 * segment is longer than a whole line. The name is one block that drops to the next line when
 * the line cannot hold it, and breaks only when it is longer than a whole line. A phone has no
 * hover, so a path cut behind a tooltip is a path nobody there can read.
 *
 * Drawn by the Changes tab's rows and their open header, and by a commit's file list.
 */
export default function GitPathLabel({ path, className }: GitPathLabelProps) {
  // Where the name starts: after the last slash that is not the path's own trailing one.
  const nameStart = path.replace(/\/+$/, '').lastIndexOf('/') + 1;
  // The directory, one piece per segment with its slash. Chrome offers no line break after a
  // slash by itself, so each piece is followed by a <wbr>. A piece is keyed by where it starts.
  const pieces = Array.from(path.slice(0, nameStart).matchAll(/[^/]*\/+/g), (match) => ({
    at: match.index ?? 0,
    text: match[0],
  }));

  return (
    <span data-git-path className={`min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] ${className}`}>
      {pieces.length > 0 && (
        <span className="text-muted-foreground">
          {pieces.map((piece) => (
            <Fragment key={piece.at}>
              {piece.text}
              <wbr />
            </Fragment>
          ))}
        </span>
      )}
      <span className="inline-block max-w-full font-medium text-foreground">{path.slice(nameStart)}</span>
    </span>
  );
}
