import React, { useEffect, useRef, useState } from 'react';
import isEqual from 'lodash/isEqual';
import { Trans, useTranslation } from 'react-i18next';
import { Badge, Button, Checkbox, Label, Select, Spinner } from 'flowbite-react';
import { useUserContext } from 'contexts/UserContext';
import {
  useBlockLayout,
  useFilters,
  usePagination,
  useResizeColumns,
  useSortBy,
  useTable,
} from 'react-table';
import Table, {
  DefaultColumnFilter,
  DefaultColumnHeader,
  SelectColumnFilter,
  SelectDatePickerFilter,
} from 'components/ui/Table';
import { STATUS } from 'utils/submissions';
import { readStoredJSON, writeStoredJSON } from 'utils/storage';
import { hasQueueFilters, parseQueueQuery, queueQueryString } from 'utils/submissionQueueQuery';
import { useMutation } from '@apollo/client';
import {
  REJECT_SUBMISSION,
  RESTORE_SUBMISSION,
  UPDATE_SUBMISSION,
} from '../../graphql/submissions';
import useToastContext, { SEVERITY } from 'hooks/useToast';

/**
 * Editors work through the queue over many visits, and the sort direction they
 * chose (typically newest incident first) resets on every return. The Dates
 * column's sort and the date field it sorts by are therefore remembered in the
 * browser. Storage is per browser and may be unavailable (private windows,
 * cleared site data, build-time rendering), so every access is guarded and falls
 * back to the default. SEE: #4035
 */
const STORAGE_KEYS = {
  sortBy: 'submissionsTable.sortBy',
  dateFilter: 'submissionsTable.dateFilter',
  showRejected: 'submissionsTable.showRejected',
  pageSize: 'submissionsTable.pageSize',
};

// Must match the options offered by the page-size menu in components/ui/Table.js.
const PAGE_SIZES = [10, 50, 100, 9999];

const DEFAULT_PAGE_SIZE = 10;

// Sorting by status puts submissions waiting for an editor first. Unset means pending review.
const STATUS_ORDER = [STATUS.pendingReview.name, STATUS.inReview.name, STATUS.rejected.name];

const statusRank = (status) => {
  const rank = STATUS_ORDER.indexOf(status || STATUS.pendingReview.name);

  return rank === -1 ? STATUS_ORDER.length : rank;
};

/**
 * The filters and sort in the address when the page opened (SEE: utils/submissionQueueQuery.js).
 * A parameter that is present wins over what the browser remembers; filters are never remembered.
 */
const queryAtLoad = () =>
  parseQueueQuery(typeof window === 'undefined' ? '' : window.location.search);

const SubmissionList = ({ data }) => {
  const { t } = useTranslation('submitted');

  const { loading, isRole, user } = useUserContext();

  const [tableData, setTableData] = useState([]);

  const [claiming, setClaiming] = useState({ submissionId: null, value: false });

  const [reviewing, setReviewing] = useState({ submissionId: null, value: false });

  const [updateSubmission] = useMutation(UPDATE_SUBMISSION);

  // Rejecting marks the submission instead of deleting it; the returned row
  // updates the cached list, and the queue hides rejected rows unless asked
  // to show them. SEE: #4085
  const [rejectSubmission] = useMutation(REJECT_SUBMISSION);

  const [restoreSubmission] = useMutation(RESTORE_SUBMISSION);

  const [initialQuery] = useState(queryAtLoad);

  // Filtering by the rejected status needs rejected submissions shown.
  const rejectedFromQuery =
    initialQuery.showRejected ??
    (initialQuery.filters.some(
      (filter) => filter.id === 'status' && filter.value === STATUS.rejected.name
    )
      ? true
      : null);

  /**
   * A value the page opened with from a link is not remembered as the editor's own choice until
   * they change it, so following a link doesn't change how their queue opens next time.
   */
  const linked = useRef({
    showRejected: rejectedFromQuery,
    dateFilter: initialQuery.dateField,
    sortBy: initialQuery.sortBy,
  });

  const remember = (name, key, value) => {
    if (linked.current[name] !== null && isEqual(linked.current[name], value)) return;

    linked.current[name] = null;
    writeStoredJSON(key, value);
  };

  const [showRejected, setShowRejected] = useState(
    () => rejectedFromQuery ?? readStoredJSON(STORAGE_KEYS.showRejected, false)
  );

  // Only from the address: the editor console links to one submitter account's submissions.
  const [account, setAccount] = useState(initialQuery.account);

  useEffect(() => {
    remember('showRejected', STORAGE_KEYS.showRejected, showRejected);
  }, [showRejected]);

  const addToast = useToastContext();

  const [selectedRows, setSelectedRows] = useState([]);

  // Function to toggle individual row selection
  const toggleRowSelection = (id) => {
    setSelectedRows((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
  };

  // Function to toggle "Select All"
  const toggleSelectAll = (isChecked) => {
    const newSelection = [];

    if (isChecked) {
      tableData.forEach((item) => {
        newSelection.push(item._id);
      });
    }
    setSelectedRows(newSelection);
  };

  // Function to check if all rows are selected
  const allSelected = selectedRows.length === tableData.length && tableData.length > 0;

  useEffect(() => {
    if (data) {
      setTableData(
        data.submissions.filter(
          (submission) =>
            (showRejected || submission.status !== STATUS.rejected.name) &&
            (!account || submission.user?.userId === account)
        )
      );
    }
  }, [data, showRejected, account]);

  const defaultColumn = React.useMemo(
    () => ({
      Filter: DefaultColumnFilter,
      Header: DefaultColumnHeader,
    }),
    []
  );

  function SelectEditorsColumnFilter({
    column: { filterValue = [], setFilter, preFilteredRows, id },
  }) {
    let options;

    options = React.useMemo(() => {
      let options = [];

      preFilteredRows.forEach((row) => {
        if (row.values[id]) {
          let editors = row.values[id]
            .filter((editor) => {
              return editor.first_name && editor.last_name;
            })
            .reduce((acc, editor) => {
              const name = `${editor.first_name} ${editor.last_name}`;

              if (!options.find((e) => e === name)) {
                acc.push(name);
              }
              return acc;
            }, []);

          options = options.concat(editors);
        }
      });
      return options;
    }, [id, preFilteredRows]);

    return (
      <Select
        style={{ width: '100%' }}
        className="mt-2"
        value={filterValue || 'All'}
        onChange={(e) => {
          setFilter(e.target.value || undefined);
        }}
      >
        <option value="">All</option>
        <option value="unassigned">Unassigned</option>
        {options.map((option, i) => (
          <option key={i} value={option}>
            {option}
          </option>
        ))}
      </Select>
    );
  }

  function SelectStatusFilter({ column: { filterValue = [], setFilter, preFilteredRows, id } }) {
    let options;

    options = React.useMemo(() => {
      const options = [];

      Object.values(STATUS).forEach((status) => {
        options.push(status);
      });
      return options;
    }, [id, preFilteredRows]);

    return (
      <>
        <Select
          style={{ width: '100%' }}
          className="mt-2"
          value={filterValue || 'All'}
          onChange={(e) => {
            if (e.target.value === STATUS.rejected.name) {
              setShowRejected(true);
            }
            setFilter(e.target.value || undefined);
          }}
        >
          <option value="">All</option>
          {options.map((option, i) => (
            <option key={i} value={option.name}>
              {option.text}
            </option>
          ))}
        </Select>
        {/* The rejected toggle lives with the status filter it qualifies. SEE: #4180 */}
        <div className="flex items-center gap-2 mt-2">
          <Checkbox
            id="show-rejected-submissions"
            data-testid="show-rejected-submissions"
            checked={showRejected}
            onChange={(e) => setShowRejected(e.target.checked)}
          />
          <Label htmlFor="show-rejected-submissions" className="normal-case font-normal">
            <Trans ns="submitted">Show rejected submissions</Trans>
          </Label>
        </div>
      </>
    );
  }

  const [dateFilter, setDateFilter] = useState(
    () => initialQuery.dateField ?? readStoredJSON(STORAGE_KEYS.dateFilter, 'incident_date')
  );

  useEffect(() => {
    remember('dateFilter', STORAGE_KEYS.dateFilter, dateFilter);
  }, [dateFilter]);

  const [dateValues, setDateValues] = useState(() => initialQuery.dateRange || []);

  function SelectDatesColumnFilter({ column }) {
    return (
      <div className="flex flex-col">
        <Select
          className="mt-2 max-w-[190px]"
          value={dateFilter}
          onChange={(e) => {
            setDateFilter(e.target.value || undefined);
            setTableState({
              pageIndex: 0,
              filters: table.state.filters,
              sortBy: table.state.sortBy,
            });
          }}
        >
          <option value="incident_date">Incident date</option>
          <option value="date_published">Date published</option>
          <option value="date_submitted">Date submitted</option>
        </Select>
        <div className="w-1/2 max-w-[190px]">
          {
            <SelectDatePickerFilter
              column={column}
              startDate={dateValues.length > 0 ? dateValues[0] : null}
              endDate={dateValues.length > 1 ? dateValues[1] : null}
              setDates={(vals) => {
                setDateValues(vals);
                setTableState({
                  pageIndex: 0,
                  filters: table.state.filters,
                  sortBy: table.state.sortBy,
                });
              }}
              data-cy="date-picker-filter"
            />
          }
        </div>
      </div>
    );
  }

  const [selectedAction, setSelectedAction] = useState('claim');

  const [performingAction, setPerformingAction] = useState(false);

  const bulkActions = async () => {
    try {
      if (selectedRows.length > 0) {
        await bulkAction(selectedAction);
      }
    } catch (error) {
      addToast({
        message: t(`There was an error performing this action. Please try again.`),
        severity: SEVERITY.danger,
      });
    } finally {
      setPerformingAction(false);
      setSelectedRows([]);
    }
  };

  const bulkAction = async (selectedAction) => {
    const actions = {
      claim: {
        confirmMessage: t(
          'Are you sure you want to claim these submissions? This will assign you as the editor on all the selected submissions.'
        ),
        execute: (submissionId) => claimSubmission(submissionId),
        successMessage: t(
          `Successfully claimed {{count}} submission${selectedRows.length === 1 ? '' : 's'}`,
          { count: selectedRows.length }
        ),
      },
      unclaim: {
        confirmMessage: t(
          'Are you sure you want to unclaim these submissions? This will unassign you as the editor on all the selected submissions.'
        ),
        execute: (submissionId) => unclaimSubmission(submissionId),
        successMessage: t(
          `Successfully unclaimed {{count}} submission${selectedRows.length === 1 ? '' : 's'}`,
          { count: selectedRows.length }
        ),
      },
      reject: {
        confirmMessage: t(
          'Are you sure you want to reject these submissions? They will be hidden from the review queue and can be restored later.'
        ),
        // One rationale for the batch; cancelling the prompt aborts.
        collectInput: () => prompt(t('Reason for rejecting (optional)'), ''),
        execute: (submissionId, reason) =>
          rejectSubmission({ variables: { input: { submission_id: submissionId, reason } } }),
        successMessage: t(
          `Successfully rejected {{count}} submission${selectedRows.length === 1 ? '' : 's'}`,
          { count: selectedRows.length }
        ),
      },
      restore: {
        confirmMessage: t(
          'Are you sure you want to restore these submissions to the review queue?'
        ),
        execute: (submissionId) =>
          restoreSubmission({ variables: { input: { submission_id: submissionId } } }),
        successMessage: t(
          `Successfully restored {{count}} submission${selectedRows.length === 1 ? '' : 's'}`,
          { count: selectedRows.length }
        ),
      },
    };

    const actionConfig = actions[selectedAction];

    if (actionConfig) {
      await executeBulkAction(actionConfig);
    }
  };

  const executeBulkAction = async ({ confirmMessage, collectInput, execute, successMessage }) => {
    if (!confirm(confirmMessage)) {
      return;
    }

    let input;

    if (collectInput) {
      input = collectInput();

      if (input === null) {
        return;
      }
    }

    setPerformingAction(true);
    try {
      const promises = selectedRows.map((submissionId) => execute(submissionId, input));

      await Promise.all(promises);

      addToast({
        message: successMessage,
        severity: SEVERITY.success,
      });
    } catch (error) {
      addToast({
        message: t(`There was an error performing this action. Please try again.`),
        severity: SEVERITY.danger,
      });
    }
  };

  const columns = React.useMemo(() => {
    let columns = [];

    if (isRole('incident_editor')) {
      columns.push({
        title: (
          <Checkbox
            data-testid="select-all-submissions"
            checked={allSelected}
            onChange={(e) => {
              return toggleSelectAll(e.target.checked);
            }}
          />
        ),
        accessor: 'select',
        className: 'min-w-[50px]',
        width: 50,
        disableFilters: true,
        disableSortBy: true,
        disableResizing: true,
        Cell: ({ row }) => {
          return (
            <Checkbox
              checked={selectedRows.includes(row.original._id)}
              onChange={() => toggleRowSelection(row.original._id)}
              data-testid={`select-submission-${row.original._id}`}
            />
          );
        },
      });
    }
    columns.push(
      {
        className: 'min-w-[300px]',
        title: t('Title'),
        accessor: 'title',
        width: 300,
      },
      {
        className: 'min-w-[150px]',
        title: t('Submitters'),
        accessor: 'submitters',
        disableSortBy: true,
        width: 150,
        Filter: SelectColumnFilter,
        Cell: ({ row: { values, original } }) => {
          return (
            <div className="flex justify-center flex-wrap gap-1">
              {values.submitters.map((submitter, index) => {
                return (
                  <Badge key={`submitter-${index}`} className="w-fit">
                    {submitter}
                  </Badge>
                );
              })}
              {/* Set in the editor console's submitter panel; only editors receive it. */}
              {original.submitter_mark === 'trusted' && (
                <Badge color="success" className="w-fit" data-cy="submitter-mark-trusted">
                  {t('Trusted submitter')}
                </Badge>
              )}
              {original.submitter_mark === 'spam' && (
                <Badge color="failure" className="w-fit" data-cy="submitter-mark-spam">
                  {t('Marked as spam')}
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        className: 'min-w-[220px]',
        width: 220,
        title: t('Dates'),
        accessor: 'incident_date',
        Filter: SelectDatesColumnFilter,
        sortType: (rowA, rowB) => {
          if (
            rowA.original[dateFilter] &&
            rowA.original[dateFilter] !== '' &&
            rowB.original[dateFilter] &&
            rowB.original[dateFilter] !== ''
          ) {
            const dateRowA = new Date(rowA.original[dateFilter]);

            const dateRowB = new Date(rowB.original[dateFilter]);

            if (dateRowA > dateRowB) {
              return 1;
            }

            if (dateRowA < dateRowB) {
              return -1;
            }

            return 0;
          }
        },
        filter: (rows, _field, value) =>
          rows.filter((row) => {
            let fields = [dateFilter];

            const matchingFields = fields.filter((field) => {
              const rowDate = Date.parse(row.original[field]);

              return value[0] <= rowDate && rowDate <= value[1];
            });

            return matchingFields.length > 0;
          }),
        Cell: ({ row }) => {
          const values = row.values;

          const dateSubmitted = row.original.date_submitted;

          const datePublished = row.original.date_published;

          return (
            <div className="flex justify-center flex-wrap gap-1">
              {values.incident_date && (
                <Badge key={`incident_date`} className="mr-2 w-fit">
                  {`Inc: ${values.incident_date}`}
                </Badge>
              )}
              {dateSubmitted && (
                <Badge key={`dateSubmitted`} className="mr-2 w-fit">
                  {`Sub: ${dateSubmitted}`}
                </Badge>
              )}
              {datePublished && (
                <Badge key={`datePublished`} className="mr-2 w-fit">
                  {`Pub: ${datePublished}`}
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        title: t('Editors'),
        accessor: 'incident_editors',
        className: 'min-w-[150px]',
        disableSortBy: true,
        width: 150,
        Filter: SelectEditorsColumnFilter,
        filter: (rows, [field], value) =>
          rows.filter((row) => {
            let rowValue = row.values[field];

            if (value === 'unassigned') return rowValue.length === 0;

            const results = rowValue.filter((editor) => {
              const fullName = `${editor.first_name} ${editor.last_name}`;

              return fullName.toLowerCase().includes(value.toLowerCase());
            });

            return results.length > 0;
          }),
        Cell: ({ row: { values } }) => {
          const editors = values.incident_editors;

          if (!editors || editors.length <= 0) return <></>;

          return (
            <div className="flex justify-center gap-1 flex-wrap">
              {editors.map((editor) => {
                const firstName = editor.first_name || '';

                const lastName = editor.last_name || '';

                const fullName = `${firstName} ${lastName}`;

                return (
                  <div className="flex justify-center" key={`editor-${firstName}-${lastName}`}>
                    <Badge className="mr-2 w-fit">{fullName}</Badge>
                  </div>
                );
              })}
            </div>
          );
        },
      },
      {
        title: t('Status'),
        className: 'min-w-[200px]',
        accessor: 'status',
        width: 200,
        Filter: SelectStatusFilter,
        sortType: (rowA, rowB) => statusRank(rowA.values.status) - statusRank(rowB.values.status),
        filter: (rows, [field], value) =>
          rows.filter((row) => {
            let rowValue = row.values[field];

            if (!rowValue) {
              rowValue = STATUS.pendingReview.name;
            }
            return rowValue === value;
          }),
        Cell: ({ row }) => {
          const { values, original } = row;

          let color =
            STATUS[values.status]?.color ||
            'bg-orange-100 text-orange-800 dark:bg-orange-200 dark:text-orange-900';

          return (
            <div className="flex justify-center">
              <Badge
                className={`mr-2 ${color}`}
                title={
                  values.status === STATUS.rejected.name
                    ? original.rejection_reason || ''
                    : undefined
                }
              >
                <Trans ns="submitted">
                  {STATUS[values.status]?.text || STATUS.pendingReview.text}
                </Trans>
              </Badge>
            </div>
          );
        },
      }
    );

    if (isRole('incident_editor')) {
      columns.push({
        title: t('Actions'),
        accessor: '_id',
        className: 'min-w-[200px]',
        width: 'auto',
        disableFilters: true,
        disableSortBy: true,
        disableResizing: true,
        Cell: ({ row: { values } }) => {
          const isAlreadyEditor = values?.incident_editors?.find(
            (editor) => editor.userId === user.id
          );

          const isRejected = values.status === STATUS.rejected.name;

          return (
            <div className="flex gap-2">
              <Button
                color={'gray'}
                data-cy="review-submission"
                onClick={async (event) => {
                  event.preventDefault();
                  await setSubmissionStatus(values);
                  window.location.href = `?editSubmission=${values._id}`;
                }}
                disabled={reviewing.value}
              >
                {reviewing.value && values._id === reviewing.submissionId ? (
                  <Trans ns="submitted">Reviewing...</Trans>
                ) : (
                  <Trans ns="submitted">Review</Trans>
                )}
              </Button>
              {isRejected && (
                <Button
                  color={'gray'}
                  data-cy="restore-submission"
                  onClick={() => restoreOne(values._id)}
                  disabled={performingAction}
                >
                  <Trans ns="submitted">Restore</Trans>
                </Button>
              )}
              {!values.editor && !isRejected && (
                <Button
                  color={'gray'}
                  data-cy="claim-submission"
                  onClick={() =>
                    isAlreadyEditor ? unclaimSubmission(values._id) : claimSubmission(values._id)
                  }
                  disabled={claiming.value}
                >
                  {isAlreadyEditor ? (
                    <>
                      {claiming.value && values._id === claiming.submissionId ? (
                        <Trans ns="submitted">Unclaiming...</Trans>
                      ) : (
                        <Trans ns="submitted">Unclaim</Trans>
                      )}
                    </>
                  ) : (
                    <>
                      {claiming.value && values._id === claiming.submissionId ? (
                        <Trans ns="submitted">Claiming...</Trans>
                      ) : (
                        <Trans ns="submitted">Claim</Trans>
                      )}
                    </>
                  )}
                </Button>
              )}
            </div>
          );
        },
      });
    }

    return columns;
  }, [
    loading,
    user,
    claiming,
    reviewing,
    dateFilter,
    showRejected,
    selectedRows,
    allSelected,
    performingAction,
  ]);

  const restoreOne = async (submissionId) => {
    if (!confirm(t('Are you sure you want to restore this submission to the review queue?'))) {
      return;
    }
    setPerformingAction(true);
    try {
      await restoreSubmission({ variables: { input: { submission_id: submissionId } } });
      addToast({
        message: t('Submission restored to the review queue'),
        severity: SEVERITY.success,
      });
    } catch (error) {
      addToast({
        message: t(`There was an error performing this action. Please try again.`),
        severity: SEVERITY.danger,
      });
    } finally {
      setPerformingAction(false);
    }
  };

  const [tableState, setTableState] = useState(() => ({
    pageIndex: 0,
    filters: [
      ...initialQuery.filters,
      ...(initialQuery.dateRange ? [{ id: 'incident_date', value: initialQuery.dateRange }] : []),
    ],
    sortBy: initialQuery.sortBy ?? readStoredJSON(STORAGE_KEYS.sortBy, []),
  }));

  const [initialPageSize] = useState(() => {
    const stored = Number(readStoredJSON(STORAGE_KEYS.pageSize, DEFAULT_PAGE_SIZE));

    return PAGE_SIZES.includes(stored) ? stored : DEFAULT_PAGE_SIZE;
  });

  const table = useTable(
    {
      columns,
      data: tableData,
      defaultColumn,
      initialState: {
        pageIndex: tableState.pageIndex,
        filters: tableState.filters,
        sortBy: tableState.sortBy,
        pageSize: initialPageSize,
      },
    },
    useFilters,
    useSortBy,
    usePagination,
    useBlockLayout,
    useResizeColumns
  );

  useEffect(() => {
    setTableState({ pageIndex: 0, filters: table.state.filters, sortBy: table.state.sortBy });
    remember('sortBy', STORAGE_KEYS.sortBy, table.state.sortBy);
  }, [table.state.filters, table.state.sortBy]);

  useEffect(() => {
    writeStoredJSON(STORAGE_KEYS.pageSize, table.state.pageSize);
  }, [table.state.pageSize]);

  // The address follows the filters and sort, so the queue as shown can be linked to.
  const queueState = {
    filters: table.state.filters,
    sortBy: table.state.sortBy,
    showRejected,
    account,
    dateField: dateFilter,
    dateRange: dateValues.length === 2 ? dateValues : null,
  };

  const query = queueQueryString(
    queueState,
    typeof window === 'undefined' ? '' : window.location.search
  );

  useEffect(() => {
    if (query !== window.location.search) {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${query}${window.location.hash}`
      );
    }
  }, [query]);

  const clearFilters = () => {
    table.setAllFilters([]);
    setShowRejected(false);
    setAccount(null);
    setDateValues([]);
  };

  useEffect(() => {
    table.gotoPage(tableState.pageIndex);
  }, [claiming, reviewing, tableState.pageIndex]);

  const claimSubmission = async (submissionId) => {
    setClaiming({ submissionId, value: true });
    try {
      const submission = data.submissions.find((submission) => submission._id === submissionId);

      const incidentEditors = [...submission.incident_editors];

      const isAlreadyEditor = submission.incident_editors.find(
        (editor) => editor.userId === user.id
      );

      if (!isAlreadyEditor) {
        incidentEditors.push(user.id);

        await updateSubmission({
          variables: {
            filter: {
              _id: { EQ: submissionId },
            },
            update: { set: { incident_editors: { link: incidentEditors } } },
          },
        });
      }

      setClaiming({ submissionId: null, value: false });
    } catch (error) {
      addToast({
        message: t(`There was an error claiming this submission. Please try again.`),
        severity: SEVERITY.danger,
      });

      setClaiming({ submissionId: null, value: false });
    }
  };

  const unclaimSubmission = async (submissionId) => {
    setClaiming({ submissionId, value: true });
    const submission = data.submissions.find((submission) => submission._id === submissionId);

    const incidentEditors = [...submission.incident_editors];

    const isAlreadyEditor = submission.incident_editors.find((editor) => editor.userId === user.id);

    if (isAlreadyEditor) {
      const index = incidentEditors.findIndex((editor) => editor.userId === user.id);

      incidentEditors.splice(index, 1);

      await updateSubmission({
        variables: {
          filter: {
            _id: { EQ: submissionId },
          },
          update: { set: { incident_editors: { link: incidentEditors } } },
        },
      });

      setClaiming({ submissionId: null, value: false });
    }
  };

  useEffect(() => {
    setTableState({ ...table.state });
  }, [table.state.pageIndex]);

  const setSubmissionStatus = async (submission) => {
    // Opening a rejected submission for review leaves it rejected; restoring is explicit.
    if (submission.status !== STATUS.inReview.name && submission.status !== STATUS.rejected.name) {
      setReviewing({ submissionId: submission._id, value: true });
      try {
        await updateSubmission({
          variables: {
            filter: {
              _id: { EQ: submission._id },
            },
            update: { set: { status: STATUS.inReview.name } },
          },
        });
        setReviewing({ submissionId: submission._id, value: false });
      } catch (error) {
        addToast({
          message: t(`There was an error updating this submission. Please try again.`),
          severity: SEVERITY.danger,
        });
        setReviewing({ submissionId: submission._id, value: false });
      }
    }
  };

  return (
    <div className="relative">
      {performingAction && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-400 opacity-20">
          <Spinner size="xl" />
        </div>
      )}
      {(hasQueueFilters(query) || account) && (
        <div className="flex flex-wrap items-center gap-3 mb-4" data-cy="queue-filters">
          {account && (
            <span className="text-sm" data-cy="account-filter">
              {t('Showing the submissions of one submitter account, submitted as: {{names}}', {
                names:
                  [
                    ...new Set(
                      data.submissions
                        .filter((submission) => submission.user?.userId === account)
                        .flatMap((submission) => submission.submitters || [])
                    ),
                  ].join(', ') || '–',
              })}
            </span>
          )}
          <Button color="gray" size="sm" onClick={clearFilters} data-cy="clear-filters">
            {t('Clear filters')}
          </Button>
        </div>
      )}
      {/* Actions */}
      {selectedRows && selectedRows.length > 0 && (
        <div className="flex justify-between items-center mb-5">
          <div className="flex gap-2">
            <Select
              className="w-40"
              placeholder={t('Bulk Actions')}
              onChange={(e) => setSelectedAction(e.target.value)}
              data-testid="bulk-action-select"
            >
              <option value="claim">{t('Claim')}</option>
              <option value="unclaim">{t('Unclaim')}</option>
              <option value="reject">{t('Reject')}</option>
              <option value="restore">{t('Restore')}</option>
            </Select>
            <Button
              color="gray"
              onClick={() => {
                bulkActions();
              }}
              data-testid="bulk-action-button"
            >
              {t('Apply')}
            </Button>
          </div>
        </div>
      )}
      <Table
        table={table}
        data-cy="submissions"
        className="mb-5 w-fit"
        tableClassName="rounded-lg border"
      />
    </div>
  );
};

export default SubmissionList;
