import { PrismicRichText } from '@prismicio/react';
import TranslationBadge from 'components/i18n/TranslationBadge';
import { Link } from 'gatsby';
import SocialShareButtons from 'components/ui/SocialShareButtons';
import ArticleHeader from 'components/blog/ArticleHeader';
import ArticleCitation from 'components/blog/ArticleCitation';
import React, { useEffect, useState } from 'react';
import { Trans } from 'react-i18next';
import config from '../../../config';
import { useLayoutContext } from 'contexts/LayoutContext';
import PrismicOutline from 'components/PrismicOutline';
import { extractHeaders } from 'utils/extractHeaders';
import { Heading1, Heading2 } from 'components/CustomHeaders';
import NewsletterSignup from 'components/landing/NewsletterSignup';

export const prismicArticle = (post, path = `/journal/${post.data.slug}`) => ({
  title: post.data.title.text,
  authors: post.data.author,
  date: post.data.date,
  number: post.articleNumber,
  doi: post.articleDoi,
  path,
});

// originalPost is the article in its original language, which citations name.
const PrismicBlogPost = ({ post, originalPost = post, location }) => {
  let headers = [];

  const extractedHeaders = extractHeaders(post.data.content);

  headers = extractedHeaders;

  // Define custom components for Prismic Rich Text
  const components = {
    heading1: ({ children }) => <Heading1>{children}</Heading1>,
    heading2: ({ children }) => <Heading2>{children}</Heading2>,
  };

  const metaTitle = post.data.metatitle;

  const canonicalUrl = config.gatsby.siteUrl + location.pathname;

  const loc = new URL(canonicalUrl);

  const rightSidebar = (
    <>
      <PrismicOutline location={loc} tableOfContents={headers} />
    </>
  );

  const { displayRightSidebar } = useLayoutContext();

  const [imageLoaded, setImageLoaded] = useState(false);

  // Checks that the image is valid and loaded
  useEffect(() => {
    const image = new Image();

    image.src = post.data.image.url;
    image.onerror = () => setImageLoaded(false);
    image.onload = () => setImageLoaded(true);
  }, [post.data.image]);

  useEffect(() => {
    displayRightSidebar(rightSidebar);
  }, []);

  return (
    <>
      <ArticleHeader
        title={post.data.title.text}
        authors={post.data.author}
        articleNumber={post.articleNumber}
        articleType={post.articleType}
        doi={post.articleDoi}
        date={post.data.date}
      >
        <SocialShareButtons
          metaTitle={metaTitle}
          path={location.pathname}
          page="post"
          className="inline-block"
        />
        {post.data.aitranslated && (
          <>
            <TranslationBadge />
            <Link to={`/journal/${post.data.slug}`}>
              <Trans>View Original</Trans>
            </Link>
          </>
        )}
      </ArticleHeader>
      {imageLoaded && (
        <div className="flex flex-col md:flex-row mb-6 max-w-[750px]">
          <div className="w-full">
            <img src={post.data.image.url} alt={post.data.image.alt} data-testid="blog-image" />
          </div>
        </div>
      )}
      <div className="prose post-styled-main-wrapper" data-testid="blog-content">
        <PrismicRichText field={post.data.content.richText} components={components} />
      </div>
      <ArticleCitation article={prismicArticle(originalPost)} />
      <div className="mt-8 md:mt-10">
        <NewsletterSignup />
      </div>
    </>
  );
};

export default PrismicBlogPost;
