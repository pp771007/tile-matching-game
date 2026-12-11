// Offline cache: once opened, the game starts without a network, always as one complete version.
// At build time vite-plugin-pwa fills self.__WB_MANIFEST with every file and its content hash. When a new
// version is deployed the browser installs a new worker that downloads only the files whose hash changed;
// it takes over only when the player taps the update button (src/pwa.ts), so old and new files never mix.
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import type { PrecacheEntry } from 'workbox-precaching';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | PrecacheEntry)[] };

/** What updateSW() from virtual:pwa-register sends when the player taps the update button (src/pwa.ts). */
const SKIP_WAITING = 'SKIP_WAITING';

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

self.addEventListener('message', (e) => {
    if (e.data?.type === SKIP_WAITING) void self.skipWaiting();
});
