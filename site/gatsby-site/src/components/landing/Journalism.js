import { Card } from 'flowbite-react';
import React from 'react';
import { Trans } from 'react-i18next';
import coverage from './journalismCoverage';

// Logos of the outlets that have written about the AIID or cited it, each linked to its piece.
export default function Journalism() {
  return (
    <Card data-testid="journalism">
      <h5 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white w-full text-center">
        <Trans ns="landing">The AI Incident Database in Media</Trans>
      </h5>

      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8 gap-x-4 gap-y-3 items-center justify-items-center">
        {coverage.map(({ outlet, title, href, logo }) => (
          <a
            key={logo}
            href={href}
            target="_blank"
            rel="noreferrer"
            title={`${outlet}: ${title}`}
            className="flex justify-center items-center w-full min-w-0 h-12 px-2 overflow-hidden"
          >
            <img
              src={`/images/news/${logo}`}
              alt={`${outlet} logo`}
              loading="lazy"
              className="w-full h-full object-contain"
            />
          </a>
        ))}
      </div>

      <p className="text-center mb-0">
        <a href="https://bib.incidentdatabase.ai/#journalism" data-testid="journalism-read-more">
          <Trans ns="landing">Read more about AIID journalism</Trans>
        </a>
      </p>
    </Card>
  );
}
