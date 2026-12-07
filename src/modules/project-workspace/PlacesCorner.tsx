import { ArrowLeft } from 'lucide-react';

import { PlacesMenu } from '@/modules/project-workspace/PlacesMenu';
import { HEAD_PRESS, HEAD_ROW, HOLDS_TRAIL } from '@/shared/constants';
import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils';

type PlacesCornerProps = {
  /**
   * The page's block at its widest, in px: where the window is wider, the row keeps to the block, in the middle of the window, so the
   * presses stand over the block's edges. Left off, the window's width.
   */
  frame?: number;
  /**
   * The page's way back: its name (where it goes) and its press. Drawn as every head's back arrow, at the row's start, and held it
   * opens the trail of places (`HOLDS_TRAIL`). Escape is the page's own to bind to the same press. Left off, no arrow.
   */
  back?: { label: string; onBack: () => void };
};

/**
 * THE CORNERS OF A PAGE WITH NO HEAD OF ITS OWN: every head's row (`HEAD_ROW`) laid over the page's top, empty but for every head's
 * two presses on their spots, the way back (`back`) and the menu (`PlacesMenu`, which draws itself only where the places' rail is a
 * drawer, first in the row). Over a page that stands in a block of its own in the middle of a wide window (the station's companion
 * and panel), it keeps to that block (`frame`), so the presses stand over the block's edges and not at the window's corners. The row
 * itself takes no press; only the presses do.
 *
 * Exported for the station module's `StationShell`, which lays it over the station's scene with the station's way back.
 */
export function PlacesCorner({ frame, back }: PlacesCornerProps) {
  return (
    <div
      data-places-corner=""
      className={cn(HEAD_ROW, 'pointer-events-none absolute inset-x-0 top-0 z-20 mx-auto justify-start')}
      style={frame === undefined ? undefined : { maxWidth: frame }}
    >
      <div className="pointer-events-auto flex gap-3 finger:gap-4">
        {back !== undefined && (
          <Button
            data-places-corner-back=""
            {...HOLDS_TRAIL}
            variant="outline"
            size="icon"
            className={HEAD_PRESS}
            aria-label={back.label}
            title={back.label}
            onClick={back.onBack}
          >
            <ArrowLeft aria-hidden="true" />
          </Button>
        )}
        <PlacesMenu />
      </div>
    </div>
  );
}
