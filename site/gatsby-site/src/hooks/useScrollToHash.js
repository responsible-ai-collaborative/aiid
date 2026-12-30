import { useEffect } from 'react';

/**
 * Scrolls to the element the address's hash names, such as a report (`/cite/421/#r2618`), once the
 * page has rendered. Gatsby scrolls to the hash only when the route changes, and in production
 * builds that can happen before the page's content is in the document, so following a link to a
 * report from another page stayed at the top (#1757). A full page load is left to the browser.
 */
export default function useScrollToHash(key) {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));

    if (!id) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const element = document.getElementById(id);

      if (element && Math.abs(element.getBoundingClientRect().top) > 1) {
        element.scrollIntoView();
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [key]);
}
