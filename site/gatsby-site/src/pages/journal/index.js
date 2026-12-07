import React from 'react';
import { graphql } from 'gatsby';
import PostsListing from 'components/blog/PostsListing';
import HeadContent from 'components/HeadContent';
import { Trans, useTranslation } from 'react-i18next';
import config from '../../../config';

const JournalPage = (props) => {
  return (
    <>
      <div className={'titleWrapper'}>
        <h1>
          <Trans>AI Incident Review</Trans>
        </h1>
        <p className="text-muted-gray mt-1 mb-0" data-testid="journal-publisher">
          <Trans>Published by the Responsible AI Collaborative</Trans>
          {config.journal.issn && <> · ISSN {config.journal.issn}</>}
        </p>
      </div>
      <div className="page">
        <PostsListing posts={props.data.posts.edges} mdxBlogPosts={props.data.mdxBlogPosts.nodes} />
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
