import { useEffect, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { hearVoice } from '@/modules/companion/utils/astrolabeEar';
import { createAstrolabeInstrument } from '@/modules/companion/utils/astrolabeInstrument';
import { listeningTap } from '@/modules/companion/utils/listeningTap';
import { presenceWords } from '@/modules/companion/utils/presenceWords';
import { CANVAS_REST_FRAME_MS } from '@/shared/constants';
import type {
  AstrolabeFrameInput,
  AstrolabeTier,
  AstrolabeVoiceFrame,
  CompanionFaceLook,
  CompanionFaceSentences,
  CompanionFaceVoice,
  CompanionMaterial,
  CompanionPresence,
} from '@/shared/types';

type CompanionAvatarProps = {
  /** What she is doing: the instrument takes its state from `state`, the reticle its words and target from what she reads, and the walk arc from `walk`. */
  presence: CompanionPresence;
  /**
   * The page's voice, read by the instrument's loop each frame: `analyser()` for what her voice is doing (loudness, bands, pitch, onsets)
   * and `progress()` for the word she is on. Functions, never props that change, so a frame sixty times a second redraws nothing in React.
   * Null where no voice sounds (Settings' preview, an idle fixture).
   */
  voice: CompanionFaceVoice | null;
  /** The sentences she says, for the word plated on the dial's middle ring; null where there are none. */
  sentences: CompanionFaceSentences | null;
  /** Where the anchor she looks at lies from her; null when no look holds. The pointer slews toward it and locks. */
  look: CompanionFaceLook | null;
  /** The material the core is drawn in (the core of its model, `useCoreMaterials`, or the Cores card's preview); Mercury where none is given. */
  material?: CompanionMaterial;
  /** How hard the core is driven, 0 to 1: a chat's own core gives its effort, and its surface stirs with it. Kaylee's gives none. */
  drive?: number;
  /** Her name as he set it; the default stands in while a page has not read it. */
  name?: string;
  /** The square she fills, in CSS pixels: it picks the tier (disc under 120 px, core under 260 px, the whole dial above). The canvases follow the square's own box frame by frame. */
  size: number;
  /**
   * The body alone, filling its square, at any size: no loop, pointer or dial of its own. For a core that wears its own rings (a chat's):
   * the tier is `body` whatever `size` is.
   */
  bare?: boolean;
  /** What the body is doing, said outright, in place of what `presence` folds to: a chat's core says it, Kaylee's never does. */
  form?: AstrolabeFrameInput['state'];
  /** Where what it reads or writes to lies from it, in degrees counter-clockwise from three o'clock, when no look or subject says: a chat's core gives its talk's side. */
  bearing?: number;
  /** With `bare`: the measures it wears as rings in orbit round it, the inner first (a chat's context, then its account's week). */
  gauges?: AstrolabeFrameInput['gauges'];
};

/**
 * Her fourteen presence words, as the six states the instrument knows: the body has a form for each. Reading a chat or code opens the
 * mouth toward it; drafting sends the tendril out to what the draft is for; a walkthrough, a wake and a transcription are thought.
 */
const INSTRUMENT_STATE: Record<CompanionPresence['state'], AstrolabeFrameInput['state']> = {
  idle: 'idle',
  cut: 'idle',
  loading: 'idle',
  asleep: 'idle',
  failed: 'idle',
  listening: 'listening',
  speaking: 'speaking',
  transcribing: 'thinking',
  thinking: 'thinking',
  waking: 'thinking',
  reading_session: 'reading',
  reading_code: 'reading',
  drafting: 'writing',
  walking: 'thinking',
};

/** The longest step a frame's motion takes, in s: a tab come back after a while moves on from where it was instead of leaping. */
const MOST_STEP_S = 0.05;

/** Where a subject (a chat, a file) sits on the dial: a stable bearing hashed from its name, so the pointer returns to the same place for the same thing. */
function bearingOf(subject: string): number {
  let hash = 2166136261;
  for (let i = 0; i < subject.length; i++) {
    hash ^= subject.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 3600) / 10;
}

/**
 * A voice for a body that speaks with none to hear: a reply arriving as text. Syllables at about five a second inside slower phrases,
 * with a hard onset now and then, so the lobes swell and the spikes stand in a cadence and never on a loop that reads as a metronome.
 * `at` is seconds; `previous` carries the count of onsets from frame to frame.
 */
function frameFromCadence(at: number, previous: AstrolabeVoiceFrame | null): AstrolabeVoiceFrame {
  const syllable = 0.5 + 0.5 * Math.sin(at * Math.PI * 2 * 4.7 + 1.3 * Math.sin(at * 1.9));
  const phrase = 0.55 + 0.45 * Math.sin(at * Math.PI * 2 * 0.31 + 0.8 * Math.sin(at * 0.47));
  const rms = 0.1 + 0.34 * syllable * phrase;
  // An onset as a syllable rises through its middle, on the louder half of a phrase.
  const rising = previous !== null && previous.rms < 0.27 && rms >= 0.27;
  return { rms, low: 0.18 + 0.5 * phrase * (0.4 + 0.6 * syllable), mid: 0.12 + 0.42 * syllable * phrase, high: 0.2 * syllable, f0: 0, voicing: 0, onsets: (previous?.onsets ?? 0) + (rising ? 1 : 0), onsetAmp: rising ? 0.45 + 0.3 * phrase : previous?.onsetAmp ?? 0 };
}

/** What her voice is doing when the page's analyser is not there yet: the player's level alone, shaped into bands. */
function frameFromLevel(level: number, previous: AstrolabeVoiceFrame | null): AstrolabeVoiceFrame {
  const rms = Math.min(1, level * 3);
  const rising = previous !== null && rms - previous.rms > 0.25;
  return { rms, low: rms * 0.9, mid: rms * 0.7, high: rms * 0.4, f0: 0, voicing: 0, onsets: (previous?.onsets ?? 0) + (rising ? 1 : 0), onsetAmp: rising ? 0.7 : previous?.onsetAmp ?? 0 };
}

/**
 * Kaylee's face: the Astrolabe instrument — a chrome ferrofluid core, the breathing loop and, on the station, the armillary dial whose
 * pointer slews to what she is reading and locks. It replaces her photographed portrait. Used by this module's CompanionFace (the
 * provider-bound face that her button's disc and the station's head and portrait draw), by Settings' material card, and by the station
 * module's fixtures, which draw her on fixture presences; the face fills the square it is given and owns no chrome.
 *
 * TIERS by the square, and the raymarched WebGL core is in all of them: under 120 px (the button, the home, the station's halo) the
 * core inside its loop; under 260 px the same with more room; above, the whole dial. `bare` is the core alone at any size, for a core
 * that wears rings of its own (a chat's).
 *
 * THE BODY HAS A FORM FOR EACH STATE (`astrolabeInstrument.ts` says each): a tide at rest, a dish while listening, lobes and spikes
 * while speaking, a polyhedron while thinking, a mouth turned to what is read, a tendril out to what is written. The instrument owns
 * its canvases; this component feeds it once per animation frame
 * from refs, so her voice redraws nothing in React. A face off screen or in a hidden tab draws nothing.
 *
 * WHAT DRAWS WHAT. Speaking: her player's analyser drives the lobes, the spikes where the core extrudes, the shocks on hard consonants
 * and the loop's ripple. Listening: the ears' microphone tap draws the loop in. Thinking, reading, drafting and walking: the loop breaks
 * into turning dashes and the pointer sweeps, then locks on what she is looking at (the anchor his button points to, else a bearing
 * hashed from the chat or file she reads), with its words on the reticle's plate. A walk fills an accent arc round the loop. Failed draws
 * the loop in the warn colour; asleep dims and slows her.
 *
 * Her accessible name is her name and the state in words ("Kaylee, reading Bugfixes"), which a button around her may replace with a label
 * of its own; the canvases are for the eye alone.
 */
export function CompanionAvatar({ presence, voice, sentences, look, material = 'mercury', drive = 0, name, size, bare = false, form, bearing, gauges }: CompanionAvatarProps) {
  const { t } = useTranslation();
  const her = name ?? t('companion.defaultName', { defaultValue: 'Kaylee' });
  const tier: AstrolabeTier = bare ? 'body' : size < 120 ? 'disc' : size < 260 ? 'core' : 'dial';
  const frameRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);

  // What the reticle's plate says while she works: short words, the chat or file it concerns.
  const label = (() => {
    const chat = presence.session?.name;
    const file = presence.files?.[0]?.split('/').pop();
    switch (presence.state) {
      case 'reading_code': return file ? t('companion.face.readingFile', { defaultValue: 'Reading {{file}}', file }) : t('companion.face.readingCode', { defaultValue: 'Reading code' });
      case 'reading_session': return chat ? t('companion.face.readingChat', { defaultValue: 'Reading {{chat}}', chat }) : t('companion.face.reading', { defaultValue: 'Reading' });
      case 'drafting': return t('companion.face.drafting', { defaultValue: 'Drafting' });
      case 'walking': return presence.walk ? t('companion.face.walk', { defaultValue: 'Item {{at}} of {{total}}', at: presence.walk.at, total: presence.walk.total }) : t('companion.face.walking', { defaultValue: 'Walkthrough' });
      default: return null;
    }
  })();

  // The latest of what the loop reads, kept off React's render path: a frame reads these, and each commit replaces them.
  const latest = useRef({ presence, voice, sentences, look, material, drive, label, form, bearing, gauges });
  useLayoutEffect(() => {
    latest.current = { presence, voice, sentences, look, material, drive, label, form, bearing, gauges };
  });

  useEffect(() => {
    const host = hostRef.current;
    const frameBox = frameRef.current;
    if (!host || !frameBox) return undefined;
    const instrument = createAstrolabeInstrument(host, tier, latest.current.material);
    let side = 0;
    const fitSquare = () => {
      // The frame's layout size, never its on-screen box: an ancestor's transform is not the
      // body's size (the chat core opens under a grow that starts at 0.64), and the resize
      // observer does not fire again when that transform ends. The frame's zero minimums keep
      // the body from holding its own frame open when the frame shrinks.
      const next = Math.max(16, Math.min(frameBox.clientWidth, frameBox.clientHeight));
      if (next === side) return;
      side = next;
      host.style.width = `${side}px`;
      host.style.height = `${side}px`;
      instrument.resize(side);
    };
    fitSquare();
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fitSquare);
    resizeObserver?.observe(frameBox);
    let visible = true;
    const intersectionObserver = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
    });
    intersectionObserver?.observe(frameBox);

    let raf = 0;
    // At rest or unseen, the next frame is asked of a timer `CANVAS_REST_FRAME_MS` on, so a resting face asks the browser for no frame between.
    let restTimer: number | null = null;
    const schedule = (awake: boolean) => {
      if (awake) {
        raf = requestAnimationFrame(loop);
        return;
      }
      restTimer = window.setTimeout(() => {
        restTimer = null;
        raf = requestAnimationFrame(loop);
      }, CANVAS_REST_FRAME_MS);
    };
    let last = performance.now();
    let levelFrame: AstrolabeVoiceFrame | null = null;
    let reported = false;
    const loop = () => {
      const now = performance.now();
      if (!visible || document.hidden) {
        last = now;
        schedule(false);
        return;
      }
      const current = latest.current;
      const state = current.form ?? INSTRUMENT_STATE[current.presence.state];
      // A body at rest draws on the clock (`CANVAS_REST_FRAME_MS`): two resting cores drawing every other frame held a phone-profile home 98% busy.
      const resting = state === 'idle';
      schedule(!resting);
      const dt = Math.min(resting ? (CANVAS_REST_FRAME_MS / 1000) * 1.5 : MOST_STEP_S, Math.max(0.001, (now - last) / 1000));
      last = now;
      try {
        // Her voice: the player's tap while she speaks, the ears' microphone while she listens.
        let heard: AstrolabeVoiceFrame | null = null;
        if (state === 'speaking' && current.voice) {
          const analyser = current.voice.analyser();
          if (analyser) heard = hearVoice(analyser);
          else {
            levelFrame = frameFromLevel(current.voice.level(), levelFrame);
            heard = levelFrame;
          }
        } else if (state === 'speaking') {
          // No voice on this page to hear (a chat's core, whose reply arrives as text): it speaks on a cadence of its own.
          levelFrame = frameFromCadence(now / 1000, levelFrame);
          heard = levelFrame;
        } else if (state === 'listening') {
          const tap = listeningTap();
          if (tap) heard = hearVoice(tap);
        }
        // The word she is on: the sounding sentence's words at the place its audio has reached.
        let word: string | null = null;
        const playing = current.sentences?.playing;
        const progress = state === 'speaking' ? current.voice?.progress() : null;
        if (tier === 'dial' && playing && progress && progress.turnId === playing.turnId) {
          const words = playing.text.split(/\s+/).filter(Boolean);
          const at = progress.duration ? progress.elapsed / progress.duration : progress.elapsed / Math.max(1, words.length / 2.6);
          const index = Math.min(words.length - 1, Math.max(0, Math.floor(at * words.length)));
          word = words[index]?.toLowerCase().replace(/[^\p{L}\p{N}'’-]/gu, '') || null;
        }
        const { look: anchor, presence: p } = current;
        const subject = p.session?.sessionId ?? p.files?.[0] ?? null;
        const working = p.state === 'reading_code' || p.state === 'reading_session' || p.state === 'drafting' || p.state === 'walking';
        const azimuth = anchor && (anchor.dx !== 0 || anchor.dy !== 0)
          ? (Math.atan2(-anchor.dy, anchor.dx) * 180) / Math.PI
          : current.bearing !== undefined ? current.bearing
          : working ? bearingOf(subject ?? p.state) : null;
        instrument.frame(dt, {
          state,
          voice: heard,
          azimuth,
          label: current.label,
          walk: p.walk,
          failed: p.state === 'failed',
          asleep: p.state === 'asleep',
          word,
          material: current.material,
          drive: current.drive,
          gauges: current.gauges,
        });
      } catch (error) {
        // One bad frame must not take the page down: report it once and keep drawing.
        if (!reported) {
          reported = true;
          console.error('[astrolabe] her face could not draw a frame', error);
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      if (restTimer !== null) window.clearTimeout(restTimer);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      instrument.destroy();
    };
  }, [tier]);

  return (
    <div
      ref={frameRef}
      className="relative grid size-full min-h-0 min-w-0 place-items-center"
      data-state={presence.state}
      data-tier={tier}
      data-material={material}
      role="img"
      aria-label={presenceWords(t, her, presence)}
    >
      {/* The instrument's canvases go in here; React gives it no children. */}
      <div ref={hostRef} aria-hidden="true" className="relative" />
    </div>
  );
}
