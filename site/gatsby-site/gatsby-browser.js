import './src/tailwind.css';
import './src/global.css';
import 'bootstrap-daterangepicker/daterangepicker.css';
import '@fortawesome/fontawesome-svg-core/styles.css';
import './src/custom.css';
import './src/utils/sentry';
import pinNavigatorConnection from './src/utils/pinNavigatorConnection';

export const onClientEntry = () => {
  // Before any link prefetches. SEE: src/utils/pinNavigatorConnection.js
  pinNavigatorConnection(window.navigator);
};

export const shouldUpdateScroll = ({ routerProps: { location } }) => {
  const { pathname } = location;

  if (pathname.includes('/apps/discover')) {
    return false;
  }
};

// Gatsby downloads the data and code of every page whose link scrolls into view. The sidebar
// links to the largest pages (the incident table, entities, taxonomies, spatial and list views,
// 0.5 to 1 MB each), so every visit downloaded megabytes of pages that were never opened, and
// that was most of the site's Netlify bandwidth. A page still loads when its link is hovered,
// just before the click.
export const disableCorePrefetching = () => true;

import { wrapRootElement, wrapPageElement } from './gatsby-shared';

export { wrapPageElement, wrapRootElement };
