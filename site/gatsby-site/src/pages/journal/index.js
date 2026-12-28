import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faRssSquare } from '@fortawesome/free-solid-svg-icons';
import { graphql } from 'gatsby';
import PostsListing from 'components/blog/PostsListing';
import { LocalizedLink } from 'plugins/gatsby-theme-i18n';
import HeadContent from 'components/HeadContent';
import { Trans, useTranslation } from 'react-i18next';

const JournalPage = (props) => {
  return (
    <>
      <div className={'titleWrapper'}>
        <h1>
          <Trans>AI Incident Review</Trans>
        </h1>
        <p className="text-muted-gray mt-1 mb-0" data-testid="journal-publisher">
          <Trans>Published by the Responsible AI Collaborative</Trans>
        </p>
      </div>
      <div className="page">
        <p className="mb-6">
          <LocalizedLink to="/journal/about" data-testid="journal-about-link">
            <Trans>About the journal: scope, editors, review, and license</Trans>
          </LocalizedLink>
        </p>
        <PostsListing posts={props.data.posts.edges} mdxBlogPosts={props.data.mdxBlogPosts.nodes} />
        <p className="mt-8">
          <a href="/journal/rss.xml" data-testid="journal-feed-link">
            <FontAwesomeIcon icon={faRssSquare} className="mr-2" />
            <Trans>Follow the AI Incident Review by RSS</Trans>
          </a>
        </p>
      </div>
    </>
  );
};

export default JournalPage;

export const Head = (props) => {
  const { t } = useTranslation();

  return (
    <HeadContent
      metaTitle={t('AI Incident Review')}
      path={props.location.pathname}
      metaDescription={t(
        'Articles of the AI Incident Review, published by the AI Incident Database'
      )}
    />
  );
};

export const IndexQuery = graphql`
  query BlogPosts($locale: String!) {
    posts: allPrismicBlog(
      filter: { data: { language: { eq: $locale } } }
      sort: { data: { date: DESC } }
    ) {
      edges {
        node {
          articleNumber
          articleType
          data {
            slug
            title {
              text
            }
            content {
              text
            }
            image {
              gatsbyImageData
            }
            date
            author
          }
        }
      }
    }
    mdxBlogPosts: allMdx(
      filter: { fields: { slug: { glob: "/journal/**" }, locale: { eq: $locale } } }
      sort: { frontmatter: { date: DESC } }
    ) {
      nodes {
        articleNumber
        articleType
        fields {
          slug
          title
          previewText
        }
        body
        excerpt
        frontmatter {
          date
          author
          slug
          image {
            childImageSharp {
              gatsbyImageData(layout: FIXED)
            }
          }
        }
      }
    }
  }
`;
