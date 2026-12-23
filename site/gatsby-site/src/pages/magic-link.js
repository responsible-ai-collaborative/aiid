import React, { useEffect, useState } from 'react';
import { Button } from 'flowbite-react';
import { Trans } from 'react-i18next';
import HeadContent from 'components/HeadContent';

// Sign-in emails link here rather than to the one-time sign-in link itself.
// Email security scanners, Microsoft's among them, open every link in a message
// in a real browser that runs scripts, so forwarding automatically let a scanner
// use up the token before the reader clicked, and the reader then found the link
// expired. Scanners do not click buttons, so the token is only spent when a
// person presses Continue. Do not add an automatic redirect here.
const MagicLink = ({ location }) => {
  // `undefined` until the page has hydrated, so the button only appears once
  // clicking it works.
  const [link, setLink] = useState(undefined);

  useEffect(() => {
    setLink(new URLSearchParams(location.search).get('link'));
  }, [location.search]);

  if (link === undefined) {
    return (
      <div className="flex flex-col gap-4 items-center">
        <p>
          <Trans ns="login">Loading...</Trans>
        </p>
      </div>
    );
  }

  if (!link) {
    return (
      <div className="flex flex-col gap-4 items-center">
        <p>
          <Trans ns="login">Invalid link</Trans>
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 items-center">
      <p>
        <Trans ns="login">Click Continue to finish signing in.</Trans>
      </p>
      <Button
        data-cy="magic-link-btn"
        onClick={() => {
          window.location.href = link;
        }}
      >
        <Trans ns="login">Continue</Trans>
      </Button>
    </div>
  );
};

export const Head = (props) => {
  return <HeadContent path={props.location.pathname} />;
};

export default MagicLink;
