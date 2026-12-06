import React from 'react';
import { Trans, useTranslation } from 'react-i18next';
import HeadContent from 'components/HeadContent';
import { StringParam, useQueryParam } from 'use-query-params';
import Link from 'components/ui/Link';

const AuthError = () => {
  const [errorCode] = useQueryParam('error', StringParam);

  if (!errorCode) {
    return null;
  }

  return (
    <>
      <h1>
        <Trans ns="auth">There was an error with your request</Trans>
      </h1>
      <p>
        <Trans ns="auth" i18nKey={errorCode} />
      </p>
      {errorCode === 'Verification' && (
        <p>
          <Link to="/login" data-cy="request-new-link">
            <Trans ns="auth">Request a new sign-in link</Trans>
          </Link>
        </p>
      )}
    </>
  );
};

export const Head = (props) => {
  const { t } = useTranslation();

  return (
    <HeadContent
      metaTitle={t('AIID - Auth Error')}
      path={props.location.pathname}
      metaDescription={t('Authentication error')}
    />
  );
};

export default AuthError;
