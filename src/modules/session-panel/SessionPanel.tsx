import { Minus, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSessionPanel } from '@/modules/session-panel/context/sessionPanelContext';
import { usePanelVersion } from '@/modules/session-panel/hooks/usePanelVersion';
import { PanelStage } from '@/modules/session-panel/PanelStage';
import { Button, SegmentedControl, Spinner } from '@/shared/ui';

/** How far the thing on the panel is drawn, in percent of its own size: the least, the most, and one press's step. */
const ZOOM_LEAST = 50;
const ZOOM_MOST = 300;
const ZOOM_STEP = 25;

/**
 * THE CHAT'S PANEL: the one place the chat has to itself, a pane beside the talk when opened (in the talk's place where there is no
 * room for both: `SessionPanelLayout`). It shows one thing at a time, which the chat put there with its `panel` command: a diagram,
 * a picture, a web page, or a page of its own. Over the thing is what it is called and which version is on show, and at the head's
 * end its presses: Latest (while walked back), the zoom (smaller, the percent, which pressed goes back to 100, larger), and the
 * cross that puts the panel away. Under the thing, once there is more than one, the line of its versions to walk back along. The
 * chat's follow-ups are not here: they have their own switch in the chat's head (`SessionFollowupsSwitch`).
 *
 * ZOOMED, the thing is drawn larger or smaller in place (50 to 300 percent) and the panel scrolls both ways over it. The zoom is
 * the panel's for this visit, whatever version is walked to.
 *
 * The panel scrolls as a whole: nothing in it is squeezed to make room.
 *
 * It draws only what the provider read (`SessionPanelProvider`), and nothing when there is no provider or nothing to show.
 *
 * Used by `SessionPanelLayout`, at the chat's end.
 */
export function SessionPanel() {
  const { t } = useTranslation();
  const panel = useSessionPanel();
  const viewing = panel?.viewing ?? null;
  const version = usePanelVersion(viewing?.id ?? null);
  // How far the thing is drawn, in percent.
  const [zoom, setZoom] = useState(100);

  if (panel === null || panel.form === 'none') return null;
  const { versions, onLatest, lookAt } = panel;
  const newest = versions.length === 0 ? null : versions[versions.length - 1];

  return (
    <section
      data-session-panel={panel.form}
      data-panel-version={viewing?.id}
      aria-label={viewing ? t('sessionPanel.named', { title: viewing.title }) : t('sessionPanel.name')}
      className="session-panel min-h-0 min-w-0 flex-col gap-3 overflow-auto px-4 pb-4 pt-1 [scrollbar-width:thin] [&>*]:flex-none"
    >
      {viewing !== null && newest !== null && (
        <>
          <header className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1">
            <p className="min-w-0 truncate font-mono text-[10px] font-medium uppercase leading-[14px] tracking-[0.18em] text-muted-foreground" title={viewing.title}>
              {t('sessionPanel.named', { title: viewing.title })}
            </p>
            <span data-panel-version-words className="mr-auto flex-none font-mono text-xs text-[var(--ink-faint)]">
              {t('sessionPanel.version', { kind: t(`sessionPanel.kind.${viewing.kind}`), n: viewing.version, of: newest.version })}
            </span>
            {!onLatest && <Button variant="outline" size="sm" className="h-8 finger:h-11" data-panel-latest onClick={() => lookAt(null)}>{t('sessionPanel.latest')}</Button>}
            <div data-panel-zoom={zoom} role="group" aria-label={t('sessionPanel.zoom.name', { defaultValue: 'Zoom' })} className="flex flex-none items-center gap-1">
              <Button
                data-panel-zoom-out=""
                variant="outline"
                size="icon"
                className="size-8 finger:size-11"
                disabled={zoom <= ZOOM_LEAST}
                aria-label={t('sessionPanel.zoom.out', { defaultValue: 'Zoom out' })}
                title={t('sessionPanel.zoom.out', { defaultValue: 'Zoom out' })}
                onClick={() => setZoom((now) => Math.max(ZOOM_LEAST, now - ZOOM_STEP))}
              >
                <Minus aria-hidden="true" />
              </Button>
              <Button
                data-panel-zoom-reset=""
                variant="ghost"
                size="sm"
                className="h-8 min-w-12 px-1 font-mono text-xs tabular-nums finger:h-11"
                aria-label={t('sessionPanel.zoom.reset', { defaultValue: 'Zoom {{percent}}%, back to 100%', percent: zoom })}
                title={t('sessionPanel.zoom.reset', { defaultValue: 'Zoom {{percent}}%, back to 100%', percent: zoom })}
                onClick={() => setZoom(100)}
              >
                {zoom}%
              </Button>
              <Button
                data-panel-zoom-in=""
                variant="outline"
                size="icon"
                className="size-8 finger:size-11"
                disabled={zoom >= ZOOM_MOST}
                aria-label={t('sessionPanel.zoom.in', { defaultValue: 'Zoom in' })}
                title={t('sessionPanel.zoom.in', { defaultValue: 'Zoom in' })}
                onClick={() => setZoom((now) => Math.min(ZOOM_MOST, now + ZOOM_STEP))}
              >
                <Plus aria-hidden="true" />
              </Button>
            </div>
            <Button
              data-panel-close=""
              variant="outline"
              size="icon"
              className="size-8 flex-none finger:size-11"
              aria-label={t('sessionPanel.close', { defaultValue: 'Close the panel' })}
              title={t('sessionPanel.close', { defaultValue: 'Close the panel' })}
              onClick={() => panel.setView('talk')}
            >
              <X aria-hidden="true" />
            </Button>
          </header>

          {/* A web page takes all the height the panel has left: it is a window onto a page, not a thing with a size of its own. */}
          <div data-panel-stage={viewing.kind} className="grid min-h-[240px] content-start justify-items-center py-2 data-[panel-stage=page]:min-h-[360px] data-[panel-stage=page]:flex-1 data-[panel-stage=page]:place-items-stretch max-[879.98px]:min-h-0 max-[879.98px]:data-[panel-stage=page]:min-h-[360px]">
            {version === null
              ? <Spinner label={t('sessionPanel.reading')} />
              : version === 'gone'
                ? <p data-panel-gone className="text-sm text-muted-foreground">{t('sessionPanel.versionGone')}</p>
                // Drawn `zoom` percent of its own size, in a box as many percent of the panel's width, so a thing fitted to the
                // panel grows past it (and the panel scrolls) rather than being fitted again.
                : (
                  <div data-panel-zoomed="" className="flex min-h-0 min-w-0 flex-col justify-self-start data-[kind=page]:h-full" data-kind={viewing.kind} style={{ zoom: zoom / 100, width: `${zoom}%` }}>
                    <PanelStage key={version.id} version={version} />
                  </div>
                )}
          </div>

          {versions.length > 1 && (
            <div data-panel-versions className="max-w-full overflow-x-auto [scrollbar-width:thin]">
              <SegmentedControl
                label={t('sessionPanel.versions', { title: viewing.title })}
                options={versions.map((item) => ({ value: String(item.id), label: t('sessionPanel.v', { n: item.version }) }))}
                value={String(viewing.id)}
                onChange={(id) => lookAt(Number(id) === newest.id ? null : Number(id))}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}
