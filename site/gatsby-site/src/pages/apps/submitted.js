import React, { useState, useEffect } from 'react';
import filterLimit from 'async/filterLimit';
import HeadContent from '../../components/HeadContent';
import { ObjectId } from 'bson';
import { useMutation, useQuery } from '@apollo/client';
import { DELETE_QUICKADD, FIND_QUICKADD } from '../../graphql/quickadd.js';
import { useUserContext } from 'contexts/UserContext';
import SubmissionListWrapper from '../../components/submissions/SubmissionListWrapper';
import useToastContext, { SEVERITY } from '../../hooks/useToast';
import { Trans, useTranslation } from 'react-i18next';
import ListSkeleton from 'elements/Skeletons/List';
import { Badge, Button, ListGroup } from 'flowbite-react';
import { useQueryParam } from 'use-query-params';
import SubmissionEdit from 'components/submissions/SubmissionEdit';
import ApiLoginRequired from 'components/ui/ApiLoginRequired';
import useApiAccess from 'hooks/useApiAccess';

const SubmittedIncidentsPage = () => {
  const [id] = useQueryParam('editSubmission');

  const [pageLoading, setPageLoading] = useState(true);

  const { isRole } = useUserContext();

  const isAdmin = isRole('admin');

  const addToast = useToastContext();

  const [quickAdds, setQuickAdds] = useState([]);

  const [selectedIds, setSelectedIds] = useState(new Set());

  const [deleting, setDeleting] = useState(false);

  const [deleteQuickAdd] = useMutation(DELETE_QUICKADD);

  const { hasApiAccess, loading: apiAccessLoading } = useApiAccess();

  // SEE: server/apiAccess.ts. Skipped rather than left to fail so the error toast
  // in the effect below does not fire for the expected logged-out case.
  const { loading, error, data } = useQuery(FIND_QUICKADD, {
    variables: { filter: {} },
    skip: !hasApiAccess,
    fetchPolicy: 'network-only',
  });

  const { t, i18n } = useTranslation(['submitted']);

  // Respond to a successful fetch of the quickadd data
  useEffect(() => {
    if (id) {
      setPageLoading(false);
    }
    // The query is skipped until the session resolves (SEE: server/apiAccess.ts),
    // so the page stays in its loading state until then rather than flashing empty.
    if (apiAccessLoading) {
      return;
    }
    if (!loading && !error && data) {
      setQuickAdds(data['quickadds']);
      setPageLoading(false);
    } else if (!loading && error) {
      addToast({
        message: (
          <Trans i18n={i18n} ns="submitted">
            Error deleting quick added incident: {{ message: error.message }}
          </Trans>
        ),
        severity: SEVERITY.danger,
        error,
      });
      setPageLoading(false);
    }
  }, [id, loading, data, error, apiAccessLoading]);

  const deleteQuickAdds = async (ids) => {
    if (!isAdmin || deleting || !ids.length) {
      return;
    }

    setDeleting(true);
    try {
      // The API returns a count, so request each ID separately to track failures.
      const removed = new Set(
        await filterLimit(ids, 4, async (id) => {
          try {
            const { data } = await deleteQuickAdd({
              variables: { filter: { _id: { EQ: new ObjectId(id) } } },
            });

            const count = data?.deleteManyQuickadds?.deletedCount;

            // With an exact ID filter, zero means the URL was already gone.
            return count === 1 || count === 0;
          } catch {
            return false;
          }
        })
      );

      setQuickAdds((rows) => rows.filter(({ _id }) => !removed.has(_id)));
      setSelectedIds((current) => new Set([...current].filter((id) => !removed.has(id))));

      const failed = ids.length - removed.size;

      addToast({
        message: failed
          ? t('Could not remove all Quick Add URLs ({{count}} failed). Please try again.', {
              count: failed,
            })
          : t('Quick Add queue updated.'),
        severity: failed ? SEVERITY.danger : SEVERITY.info,
      });
    } finally {
      setDeleting(false);
    }
  };

  // sort by value
  const sortedQuickAdds = [...quickAdds].sort(function (a, b) {
    return a['date_submitted'] - b['date_submitted'];
  });

  const visibleIds = sortedQuickAdds.map(({ _id }) => _id);

  const selected = visibleIds.filter((id) => selectedIds.has(id));

  // The whole page is built from API reads, so there is nothing to show a
  // logged-out visitor but the reason. SEE: server/apiAccess.ts
  if (!apiAccessLoading && !hasApiAccess) {
    return <ApiLoginRequired />;
  }

  return (
    <>
      {pageLoading ? (
        <ListSkeleton />
      ) : (
        <>
          {id ? (
            <>
              <SubmissionEdit id={id} />
            </>
          ) : (
            <>
              <div className={'titleWrapper'}>
                <h1>
                  <Trans ns="submitted">Submitted Incident Report List</Trans>
                </h1>
              </div>
              <div>
                <SubmissionListWrapper />
                <div className="mt-5">
                  <h2>
                    <Trans ns="submitted">Quick Add URLs</Trans>
                  </h2>
                  <p>
                    <Trans ns="submitted" i18nKey="quickaddDescription">
                      These reports were added anonymously by users in the Quick Add form on the
                      landing page
                    </Trans>
                  </p>
                  {isAdmin && visibleIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-4 mb-3">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={deleting}
                          checked={selected.length === visibleIds.length}
                          ref={(input) => {
                            if (input) {
                              input.indeterminate =
                                selected.length > 0 && selected.length < visibleIds.length;
                            }
                          }}
                          onChange={(event) =>
                            setSelectedIds(new Set(event.target.checked ? visibleIds : []))
                          }
                        />
                        {t('Select all visible')}
                      </label>
                      <Button
                        color="failure"
                        disabled={deleting || !selected.length}
                        onClick={() => {
                          if (
                            window.confirm(
                              t('Permanently delete the selected Quick Add URLs ({{count}})?', {
                                count: selected.length,
                              })
                            )
                          ) {
                            deleteQuickAdds(selected);
                          }
                        }}
                      >
                        {t('Reject selected ({{count}})', { count: selected.length })}
                      </Button>
                    </div>
                  )}
                  {sortedQuickAdds.length < 1 ? (
                    <p data-cy="no-results">
                      <Trans>No reports found</Trans>
                    </p>
                  ) : (
                    <ListGroup className="mb-5">
                      {sortedQuickAdds.map(({ _id, url, date_submitted }) => (
                        <div
                          key={_id}
                          className="flex flex-row md:flex-wrap flex-nowrap border-b last:border-none m-0 p-2"
                        >
                          <div className="flex">
                            <div className="flex items-center gap-3 mr-4">
                              {isAdmin && (
                                <input
                                  type="checkbox"
                                  aria-label={t('Select {{url}}', { url })}
                                  checked={selectedIds.has(_id)}
                                  disabled={deleting}
                                  onChange={(event) => {
                                    const next = new Set(selectedIds);

                                    if (event.target.checked) {
                                      next.add(_id);
                                    } else {
                                      next.delete(_id);
                                    }
                                    setSelectedIds(next);
                                  }}
                                />
                              )}
                              <Button
                                variant="outline-secondary"
                                disabled={!isAdmin || deleting}
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      t('Are you sure you want to delete “{{url}}”?', { url })
                                    )
                                  ) {
                                    deleteQuickAdds([_id]);
                                  }
                                }}
                              >
                                <Trans>Delete</Trans>
                                <svg
                                  aria-hidden="true"
                                  className="ml-2 -mr-1 w-4 h-4"
                                  fill="currentColor"
                                  viewBox="0 0 20 20"
                                  xmlns="http://www.w3.org/2000/svg"
                                >
                                  <path
                                    fillRule="evenodd"
                                    d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z"
                                    clipRule="evenodd"
                                  ></path>
                                </svg>
                              </Button>
                            </div>
                            <div>
                              {' '}
                              <a
                                href={url}
                                className="break-all"
                                style={{ overflowWrap: 'break-word' }}
                              >
                                {url}
                              </a>
                              <br />
                              <div className="flex">
                                <Badge>Sub: {date_submitted}</Badge>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </ListGroup>
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
};

export const Head = (props) => {
  const {
    location: { pathname },
  } = props;

  const metaTitle = 'Submissions';

  const metaDescription = 'Submitted incidents and quick adds';

  return <HeadContent path={pathname} metaTitle={metaTitle} metaDescription={metaDescription} />;
};

export default SubmittedIncidentsPage;
