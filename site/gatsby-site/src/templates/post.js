import React, { useEffect, useState } from 'react';
import { graphql, Link } from 'gatsby';
import { MDXProvider } from '@mdx-js/react';
import config from '../../config';
import SocialShareButtons from 'components/ui/SocialShareButtons';
import MdxComponents from 'components/ui/MdxComponents';
import TranslationBadge from 'components/i18n/TranslationBadge';
import { Trans } from 'react-i18next';
import Outline from 'components/Outline';
import ArticleHeader from 'components/blog/ArticleHeader';
import ArticleCitation from 'components/blog/ArticleCitation';
import ArticleScholarMeta from 'components/blog/ArticleScholarMeta';
import { useLayoutContext } from 'contexts/LayoutContext';
import HeadContent from 'components/HeadContent';
import NewsletterSignup from 'components/landing/NewsletterSignup';

export default function Post(props) {
  let {
    data: { mdx, enMdx }, // "mdx" is the translated version of the doc, "enMdx" is the English version
    children,
  } = props;

  // If the doc is not translated, use the English version
  if (!mdx) {
    mdx = enMdx;
  }

  // Citations name the article in its original language
  const original = enMdx || mdx;

  const metaTitle = mdx.frontmatter.metaTitle;

  const canonicalUrl = config.gatsby.siteUrl + props.location.pathname;

  const loc = new URL(canonicalUrl);

  const [imageLoaded, setImageLoaded] = useState(false);

  // Checks that the image is valid and loaded
  useEffect(() => {
    const image = new Image();

    image.src = mdx.frontmatter.image.childImageSharp.gatsbyImageData.images.fallback.src;
    image.onerror = () => setImageLoaded(false);
    image.onload = () => setImageLoaded(true);
  }, [mdx.frontmatter.image]);

  const rightSidebar = (
    <>
      <Outline location={loc} />
    </>
  );

  const { displayRightSidebar } = useLayoutContext();

  useEffect(() => {
    displayRightSidebar(rightSidebar);
  }, []);

  return (
    <>
      <ArticleHeader
        title={mdx.fields.title}
        authors={mdx.frontmatter.author}
        articleNumber={mdx.articleNumber}
        articleType={mdx.articleType}
        doi={mdx.articleDoi}
        date={mdx.frontmatter.date}
      >
        <SocialShareButtons
          metaTitle={metaTitle}
          path={props.location.pathname}
          page="post"
          className="inline-block"
        />
        {mdx.frontmatter.aiTranslated && (
          <>
            <TranslationBadge />
            <Link to={mdx.frontmatter.slug}>
              <Trans>View Original</Trans>
            </Link>
          </>
        )}
      </ArticleHeader>
      {imageLoaded && (
        <div className="flex flex-col md:flex-row mb-6 max-w-[750px]">
          <div className="w-full">
            <img
              src={mdx.frontmatter.image.childImageSharp.gatsbyImageData.images.fallback.src}
              alt={mdx.frontmatter.image.alt}
              data-testid="blog-image"
            />
          </div>
        </div>
      )}
      <div data-testid="blog-content" className={`prose post-styled-main-wrapper`}>
        <MDXProvider components={MdxComponents}>{children}</MDXProvider>
      </div>
      <ArticleCitation article={mdxArticle(original)} />
      <div className="mt-8 md:mt-10">
        <NewsletterSignup />
      </div>
    </>
  );
}

const mdxArticle = (mdx, path = mdx.frontmatter.slug) => ({
  title: mdx.fields.title,
  authors: mdx.frontmatter.author,
  date: mdx.frontmatter.date,
  number: mdx.articleNumber,
  doi: mdx.articleDoi,
  path,
});

export const Head = (props) => {
  let {
    data: { mdx, enMdx }, // "mdx" is the translated version of the doc, "enMdx" is the English version
  } = props;

  if (!mdx) {
    mdx = enMdx;
  }

  const metaTitle = mdx.frontmatter.metaTitle;

  const metaDescription = mdx.frontmatter.metaDescription;

  const postImage = mdx.frontmatter.image?.childImageSharp?.gatsbyImageData?.images?.fallback?.src;

  let metaImage = null;

  if (postImage) {
    metaImage = `${config.gatsby.siteUrl}${postImage}`;
  }

  return (
    <HeadContent
      metaTitle={metaTitle}
      metaDescription={metaDescription}
      path={props.location.pathname}
      metaImage={metaImage}
      metaType="article"
    >
      {/* MDX articles are written in English; other languages are translations */}
      {props.pageContext.locale === 'en' && (
        <ArticleScholarMeta
          article={mdxArticle(mdx, props.location.pathname.replace(/\/$/, ''))}
          language="en"
        />
      )}
    </HeadContent>
  );
};

export const pageQuery = graphql`
  query PostTemplateQuery($slug: String!, $locale: String!) {
    mdx(fields: { locale: { eq: $locale } }, frontmatter: { slug: { eq: $slug } }) {
      articleNumber
      articleType
      articleDoi
      fields {
        title
      }
      frontmatter {
        metaTitle
        metaDescription
        author
        date
        aiTranslated
        slug
        image {
          childImageSharp {
            gatsbyImageData(layout: FIXED)
          }
        }
      }
    }
    enMdx: mdx(fields: { locale: { eq: "en" } }, frontmatter: { slug: { eq: $slug } }) {
      articleNumber
      articleType
      articleDoi
      fields {
        title
      }
      frontmatter {
        metaTitle
        metaDescription
        author
        date
        aiTranslated
        slug
        image {
          childImageSharp {
            gatsbyImageData(layout: FIXED)
          }
        }
      }
    }
  }
`;
