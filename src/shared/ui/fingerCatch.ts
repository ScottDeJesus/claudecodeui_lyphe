/**
 * The touch law for a press drawn at mouse size (`finger:`, src/tailwind/names.css): under a finger it takes a catch of at
 * least 44 by 44 px, centred on it, while what is drawn keeps its size. The catch is the press's own `::before`, laid out by
 * its insets alone (no transform), so its box is the one a hit test and the house's tap check both read. It needs 44 px of
 * room that no other press stands in: the row that holds the press gives it (`finger:min-h-11`, and its presses a catch apart).
 */
export const FINGER_CATCH =
  "finger:relative finger:before:absolute finger:before:inset-[min(0px,calc((100%_-_2.75rem)_/_2))] finger:before:content-['']";
