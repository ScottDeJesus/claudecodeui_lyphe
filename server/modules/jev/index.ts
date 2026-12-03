// createJevModule: used by the server entrypoint to mount the authenticated Jev lane at
// `/api/jev` — one reader's own summary (spend, consumers, the fourteen-day series, the live feed)
// and the door to its cache-clear verb. Every number is `hooks/jev_stats`'s, carried whole.
export { createJevModule } from './jev.module.js';
