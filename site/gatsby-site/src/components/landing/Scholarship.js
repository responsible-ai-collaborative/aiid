import { Card } from 'flowbite-react';
import React from 'react';
import { Trans } from 'react-i18next';
import institutions from './scholarshipInstitutions';

// The universities whose research cites AIID data most, as a table split in two columns on wide screens.
const columns = [
  institutions.slice(0, Math.ceil(institutions.length / 2)),
  institutions.slice(Math.ceil(institutions.length / 2)),
];

export default function Scholarship() {
  return (
    <Card data-testid="scholarship">
      <h5 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white w-full text-center">
        <Trans ns="landing">AI Incident Scholarship</Trans>
      </h5>
      <p className="text-center text-gray-700 dark:text-gray-400 mb-0">
        <Trans i18nKey="scholarshipDescription" ns="landing">
          The following institutions have published research citing AIID data. More works and
          institutions are available on the{' '}
          <a href="https://bib.incidentdatabase.ai/" data-testid="scholarship-bibliography">
            bibliography
          </a>
          .
        </Trans>
      </p>
      <div className="grid lg:grid-cols-2 gap-x-10">
        {columns.map((rows, column) => (
          <table key={column} className="w-full text-left text-gray-900 dark:text-white">
            <thead className={column > 0 ? 'hidden lg:table-header-group' : ''}>
              <tr className="text-sm text-gray-500 dark:text-gray-400">
                <th scope="col" className="py-2 font-medium">
                  <Trans ns="landing">Institution</Trans>
                </th>
                <th scope="col" className="py-2 pl-2 font-medium text-right">
                  <Trans ns="landing">Works</Trans>
                </th>
                <th scope="col" className="py-2 pl-2 font-medium text-right">
                  <Trans ns="landing">Authors</Trans>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ name, works, authors, logo }) => (
                <tr key={name} className="border-t border-gray-200 dark:border-gray-700">
                  <th scope="row" className="py-2 font-normal">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                      <div className="flex items-center w-32 sm:w-40 h-10 shrink-0">
                        <img
                          src={`/images/universities/${logo}`}
                          alt={`${name} logo`}
                          loading="lazy"
                          className="w-full h-full object-contain object-left"
                        />
                      </div>
                      <span className="text-sm sm:text-base">{name}</span>
                    </div>
                  </th>
                  <td className="py-2 pl-2 text-right tabular-nums">{works}</td>
                  <td className="py-2 pl-2 text-right tabular-nums">{authors}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </Card>
  );
}
