import React, { useMemo, useRef, useEffect, useState } from 'react';
import { useHits, useInstantSearch, useRefinementList } from 'react-instantsearch';
import * as Sentry from '@sentry/react';
import { Button } from 'flowbite-react';
import { Trans } from 'react-i18next';
import Hit from './Hit';
import { DisplayModeEnumParam } from './queryParams';
import { useQueryParam } from 'use-query-params';
import CardSkeleton from 'elements/Skeletons/Card';
import ListSkeleton from 'elements/Skeletons/List';
import { VIEW_TYPES } from 'utils/discover';

export default function Hits({ ...props }) {
  // `catchError` gives a failed search (Algolia unreachable, often the visitor's own
  // network) an error listener, so it is shown below rather than thrown as an unhandled
  // error with nothing on screen. It is still reported. SEE: Sentry AIID-3Q, AIID-25
  const { status, results, indexUiState, error, refresh } = useInstantSearch({ catchError: true });

  useEffect(() => {
    if (error) Sentry.captureException(error);
  }, [error]);

  const { hits } = useHits(props);

  const [display] = useQueryParam('display', DisplayModeEnumParam);

  const { refine } = useRefinementList({ attribute: 'incident_id' });

  const isLoading = status === 'loading' || status === 'stalled';

  const [debouncedLoading, setDebouncedLoading] = useState(false);

  useEffect(() => {
    let timeout;

    if (isLoading) {
      timeout = setTimeout(() => setDebouncedLoading(true), 200);
    } else {
      setDebouncedLoading(false);
    }
    return () => clearTimeout(timeout);
  }, [isLoading]);

  const viewType = useMemo(() => {
    // The UI state can be empty for a moment while InstantSearch (re)starts.
    return indexUiState.configure?.distinct === true &&
      indexUiState.refinementList?.is_incident_report?.[0] === 'true'
      ? VIEW_TYPES.INCIDENTS
      : VIEW_TYPES.REPORTS;
  }, [indexUiState]);

  const hasLoadedOnce = useRef(false);

  useEffect(() => {
    if (status === 'idle' && hits.length > 0) {
      hasLoadedOnce.current = true;
    }
  }, [status, hits.length]);

  if (status === 'error') {
    return (
      <div className="tw-no-results" data-cy="search-error">
        <p>
          <Trans>Search is unavailable right now. Check your connection and try again.</Trans>
        </p>
        <Button color="gray" className="mx-auto mt-2" onClick={refresh}>
          <Trans>Try again</Trans>
        </Button>
      </div>
    );
  }

  if (!results.__isArtificial && results.nbHits === 0) {
    return (
      <div className="tw-no-results">
        <p>Your search returned no results.</p>
        <p>Please clear your search in the search box above or the filters.</p>
      </div>
    );
  }

  return (
    <div
      data-cy="hits-container"
      style={{
        gridTemplateColumns: {
          compact: 'repeat( auto-fit, minmax(18rem, 1fr) )',
          details: 'repeat( auto-fit, minmax(18rem, 1fr) )',
          list: '1fr',
        }[display],
      }}
      className={`grid gap-2 mt-4 mx-auto px-3 w-full lg:max-w-6xl xl:max-w-7xl`}
    >
      {debouncedLoading && hits.length === 0 ? (
        display === 'list' ? (
          <ListSkeleton />
        ) : (
          Array(24)
            .fill()
            .map((_skeleton, i) => (
              <CardSkeleton key={i} className="m:inline-block ml-3" text={display == 'details'} />
            ))
        )
      ) : (
        hits.map((hit) => (
          <Hit
            key={hit.objectID}
            item={hit}
            {...{
              viewType,
              toggleFilterByIncidentId: () => {
                refine(hit.incident_id);
              },
            }}
          />
        ))
      )}
    </div>
  );
}
