import { BookOpen, CalendarClock, CloudUpload, FlaskConical, History, Map as MapIcon, MessageCircleQuestion, Newspaper, Plus, Radar, Wrench } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { SCREEN_FRAME } from '@/shared/constants';
import type { CerberusView } from '@/shared/types';
import { Button, Tabs } from '@/shared/ui';
import { cn } from '@/shared/utils';

/** The faces in the strip's old order, each with its name, its mark and what it holds (its hover title, after its name). */
const FACES = [
  { id: 'fleet', labelKey: 'cerberus.fleet.tabs.fleet', hintKey: 'cerberus.fleet.tabs.fleetHint', icon: Radar },
  { id: 'catalog', labelKey: 'cerberus.catalog.tab', hintKey: 'cerberus.catalog.tabHint', icon: BookOpen },
  { id: 'fixes', labelKey: 'cerberus.fixes.tab', hintKey: 'cerberus.fixes.tabHint', icon: Wrench },
  { id: 'history', labelKey: 'cerberus.fleet.tabs.history', hintKey: 'cerberus.fleet.tabs.historyHint', icon: History },
  { id: 'tours', labelKey: 'cerberus.tours.tab', hintKey: 'cerberus.tours.tabHint', icon: MapIcon },
  { id: 'bulletins', labelKey: 'cerberus.bulletins.tab', hintKey: 'cerberus.bulletins.tabHint', icon: Newspaper },
  { id: 'uploads', labelKey: 'cerberus.uploads.tab', hintKey: 'cerberus.uploads.tabHint', icon: CloudUpload },
  { id: 'scheduling', labelKey: 'cerberus.scheduling.tab', hintKey: 'cerberus.scheduling.tabHint', icon: CalendarClock },
  { id: 'proving', labelKey: 'cerberus.provingViews.tab', hintKey: 'cerberus.provingViews.tabHint', icon: FlaskConical },
  { id: 'gina', labelKey: 'cerberus.gina.tab', hintKey: 'cerberus.gina.tabHint', icon: MessageCircleQuestion },
] as const satisfies ReadonlyArray<{ id: CerberusView; labelKey: string; hintKey: string; icon: unknown }>;

type CerberusFootProps = {
  face: CerberusView;
  onFace: (face: CerberusView) => void;
  /** The checks that need a person, counted on the Fleet face while it is not the one shown. */
  needs: number;
  /** Enroll a node: the plus at the foot of the fleet. Absent while there is no fleet to enroll into. */
  onEnroll?: () => void;
  /** The instrument, docked: drawn at the foot's start while another face is the work, and a press there is the way back to it. */
  docked: ReactNode;
};

/**
 * THE FOOT OF CERBERUS: the docked instrument at the start while another face is the work above (still live: a machine that comes to
 * need you still turns the accent there, and a press on it brings the fleet back), and in the middle the ten faces (the old strip's
 * names, in its order, then Proving and Gina) with, on the fleet, the plus that enrolls a node (its mark alone: the word is its title and its name).
 * Under 440 px the ten 44 px faces do not fit one line: the strip scrolls sideways and brings the chosen face whole into view.
 * Under 420 px the plus steps aside too, and enrolling stays one press away in the fleet's
 * own Opening, where it stands with its word.
 *
 * Each face is its mark and its word where the foot holds all ten worded beside the instrument's room (1208 px inside the foot's
 * padding, a container query, so a 1440 desk's frame and not a 1280 one; worded, a face is 8 px a side), and its mark alone below
 * that, as below the large breakpoint; on a 390 px phone the ninth meets the strip's
 * edge, the tenth stands past it, and the strip's sideways scroll reaches them; the word
 * stays its name, so a face is still found by it, and its hover title says what it holds. The Fleet face counts the checks that need a person, in the warn tone, while
 * another face is shown. The docked instrument steps aside on a phone, where the Fleet face is the way back. Drawn by the panel
 * (`CerberusPanel`).
 */
export function CerberusFoot({ face, onFace, needs, onEnroll, docked }: CerberusFootProps) {
  const { t } = useTranslation();
  const enroll = t('cerberus.header.enroll');
  // The chosen face is brought whole into the strip once the commit that chose it has laid out. Under 440 px the last faces
  // stand past the strip's edge, and a face chosen from the fleet grows the Fleet face by its count, pushing them further
  // right. Scrolled here sideways only, so the page itself never moves.
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scroller = strip.current;
    const chosen = scroller?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!scroller || !chosen) return;
    const box = scroller.getBoundingClientRect();
    const tab = chosen.getBoundingClientRect();
    if (tab.right > box.right) scroller.scrollLeft += tab.right - box.right;
    else if (tab.left < box.left) scroller.scrollLeft -= box.left - tab.left;
  }, [face, needs]);

  return (
    // In the page's frame (`SCREEN_FRAME`), as the head over the screen is: at a wide desk the docked instrument stands under the
    // way back, not at the window's corner. From md both side columns keep the docked instrument's 84 px, so no face ever
    // passes under it and the strip stands in the middle whichever face is chosen.
    <footer
      data-cerberus-foot=""
      className={cn(
        SCREEN_FRAME,
        '@container grid h-[72px] flex-none grid-cols-[minmax(0,1fr)_minmax(0,auto)_minmax(0,1fr)] items-center gap-0 px-3 max-sm:px-1 md:h-[100px] md:grid-cols-[minmax(84px,1fr)_minmax(0,auto)_minmax(84px,1fr)] md:gap-3 md:px-7 lg:px-6',
      )}
    >
      <div className="flex min-w-0 items-center">
        {face !== 'fleet' && (
          <button
            type="button"
            data-cerberus-docked=""
            aria-label={t('cerberus.fleet.tabs.fleet')}
            title={t('cerberus.fleet.tabs.fleet')}
            onClick={() => onFace('fleet')}
            className="hidden size-[84px] flex-none rounded-full outline-hidden transition-transform duration-150 hover:scale-[1.04] focus-visible:ring-1 focus-visible:ring-ring md:block"
          >
            {/* The instrument takes no press of its own here: the button round it is the press. */}
            <span className="pointer-events-none block size-full">{docked}</span>
          </button>
        )}
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {/* Under a finger each face is a 44 px press, its mark alone, and the faces stand flush, so eight fit a 390 px phone: on
            the Fleet face with the plus stepped aside, on the others beside the Fleet face's count. The ninth and tenth, Proving and Gina, stand
            past the strip's edge there, and the strip scrolls sideways to them rather than run off the screen, the chosen face brought whole into view. That room clips what
            stands outside the strip, and under a finger the tray is 2 px, so there a face's focus ring is drawn inside the face. */}
        <div ref={strip} className="min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden finger:[&_[role=tab]]:px-1 max-lg:[&_[role=tab]]:px-3 @min-[1208px]:[&_[role=tab]]:px-2 @max-[1208px]:[&_[role=tab]]:px-3 @max-[1208px]:[&_[role=tab]>span:not(.vv-tabs__count)]:hidden finger:[&_[role=tablist]]:gap-0 finger:[&_[role=tablist]]:p-0.5 finger:[&_[role=tab]:focus-visible]:[outline-offset:-2px]">
          <Tabs
            variant="segmented"
            ariaLabel={t('tabs.cerberus')}
            active={face}
            onChange={(id) => {
              const next = FACES.find((entry) => entry.id === id);
              if (next) onFace(next.id);
            }}
            tabs={FACES.map((entry) => ({
              id: entry.id,
              label: t(entry.labelKey),
              hint: t(entry.hintKey),
              icon: entry.icon,
              ...(entry.id === 'fleet' && face !== 'fleet' && needs > 0
                ? { count: needs, attention: t('cerberus.fleet.bar.needs', { count: needs }) }
                : {}),
            }))}
          />
        </div>
        {face === 'fleet' && onEnroll && (
          <Button variant="outline" size="icon" data-cerberus-enroll-foot="" aria-label={enroll} title={enroll} onClick={onEnroll} className="size-9 shrink-0 max-[419px]:hidden finger:size-11">
            <Plus aria-hidden="true" />
          </Button>
        )}
      </div>
    </footer>
  );
}
