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

import { wrapRootElement, wrapPageElement } from './gatsby-shared';

export { wrapPageElement, wrapRootElement };
