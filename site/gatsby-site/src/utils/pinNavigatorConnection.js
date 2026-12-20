// Gatsby's link prefetching (gatsby/cache-dir/loader.js, doesConnectionSupportPrefetch)
// reads `navigator.connection.effectiveType` and `.saveData` without a guard once
// `navigator.connection` is not undefined. Samsung Internet's privacy protection answers
// `navigator.connection` with null, or with a different value on each read, so those reads
// threw for each link that scrolled into view and the link was not prefetched
// (Sentry AIID-PB, AIID-PC). This pins the property to one value, read once: the browser's
// own NetworkInformation object where there is one, otherwise undefined, which Gatsby skips.
export default function pinNavigatorConnection(nav) {
  if (!nav || !('connection' in nav)) return;

  try {
    const connection = nav.connection;

    Object.defineProperty(nav, 'connection', {
      configurable: true,
      value: connection && typeof connection === 'object' ? connection : undefined,
    });
  } catch (e) {
    // Leave it as the browser has it.
  }
}
