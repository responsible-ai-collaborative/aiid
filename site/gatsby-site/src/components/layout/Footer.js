import {
  faFacebookSquare,
  faGithubSquare,
  faLinkedin,
  faSquareXTwitter,
} from '@fortawesome/free-brands-svg-icons';
import { faExternalLinkAlt, faRssSquare } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { graphql, useStaticQuery } from 'gatsby';
import React, { useEffect, useState } from 'react';
import config from '../../../config';
import { LocalizedLink } from 'plugins/gatsby-theme-i18n';
import { useTranslation } from 'react-i18next';
import { getBuildVersion } from 'utils/buildVersion';

// The commit is read in the browser from /version.js (see plugins/build-version)
// rather than baked into the markup, so every page's HTML stays identical
// between builds of the same code and a deploy only uploads changed pages.
function CommitSHA() {
  const [commit, setCommit] = useState(null);

  useEffect(() => {
    setCommit(getBuildVersion().commit || null);
  }, []);

  if (!commit) {
    return null;
  }

  return (
    <li>
      <div className="text-muted-gray text-xs" data-cy="commit-sha">
        {commit.substring(0, 7)}
      </div>
    </li>
  );
}

// Social profiles shown under the last group of links.
const socialLinks = (siteMetadata) => [
  {
    id: 'twitter',
    title: 'Open Twitter',
    url: 'https://twitter.com/IncidentsDB',
    icon: faSquareXTwitter,
  },
  { id: 'github', title: 'Open github', url: siteMetadata.githubUrl, icon: faGithubSquare },
  { id: 'rss', title: 'Open RSS Feed', url: '/rss.xml', icon: faRssSquare },
  { id: 'facebook', title: 'Open Facebook', url: siteMetadata.facebookUrl, icon: faFacebookSquare },
  { id: 'linkedin', title: 'Open Linked In', url: siteMetadata.linkedInUrl, icon: faLinkedin },
];

// The links are set in config.js and shared with docs.incidentdatabase.ai and
// bib.incidentdatabase.ai, so the three sites have the same footer.
export default function Footer() {
  const {
    site: { siteMetadata },
  } = useStaticQuery(graphql`
    query FooterQuery {
      site {
        siteMetadata {
          githubUrl
          facebookUrl
          linkedInUrl
        }
      }
    }
  `);

  const { t } = useTranslation(['footer']);

  const groups = config.footer.navConfig;

  return (
    <footer
      id="main-footer"
      className="bg-text-light-gray relative sm:grid sm:grid-cols-2 md:grid-cols-4 gap-5 p-5 z-50"
    >
      {groups.map((group, i) => (
        <div key={group.title}>
          <h3 className="text-base mt-4">{t(group.title)}</h3>
          <ul className="p-0 mb-2">
            {group.items.map((item) => (
              <li key={item.title}>
                {item.url.startsWith('http') ? (
                  <a href={item.url} className="tw-footer-link">
                    <FontAwesomeIcon
                      icon={faExternalLinkAlt}
                      color={'gray'}
                      className="pointer fa fa-sm mr-1 hover:text-primary-blue"
                      title="External Link"
                    />
                    {t(item.title)}
                  </a>
                ) : (
                  <LocalizedLink to={item.url} className="tw-footer-link">
                    {t(item.title)}
                  </LocalizedLink>
                )}
              </li>
            ))}

            {i === groups.length - 1 && (
              <>
                <li className="pt-3 mb-2">
                  {socialLinks(siteMetadata).map(({ id, title, url, icon }) => (
                    <a
                      key={id}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pr-2 tw-footer-link"
                    >
                      <FontAwesomeIcon
                        titleId={id}
                        icon={icon}
                        color={'gray'}
                        className="pointer fa fa-lg hover:text-primary-blue"
                        title={title}
                      />
                    </a>
                  ))}
                </li>
                <CommitSHA />
              </>
            )}
          </ul>
        </div>
      ))}
    </footer>
  );
}
