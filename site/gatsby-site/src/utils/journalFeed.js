// RSS items for the AI Incident Review (/journal/rss.xml): every article in its original language,
// newest first. Prismic articles and MDX articles come from separate queries.

const journalFeedItems = ({ site, allPrismicBlog, allMdx }) => {
  const siteUrl = site.siteMetadata.siteUrl;

  const articles = [
    ...allPrismicBlog.nodes.map((post) => ({
      number: post.articleNumber,
      path: `/journal/${post.data.slug}`,
      title: post.data.title.text,
      author: post.data.author,
      date: post.data.date,
      description: post.data.metadescription,
    })),
    ...allMdx.nodes.map((mdx) => ({
      number: mdx.articleNumber,
      path: mdx.frontmatter.slug,
      title: mdx.fields.title,
      author: mdx.frontmatter.author,
      date: mdx.frontmatter.date,
      description: mdx.frontmatter.metaDescription || mdx.fields.previewText,
    })),
  ];

  return articles
    .sort((a, b) => new Date(b.date) - new Date(a.date) || (b.number ?? 0) - (a.number ?? 0))
    .map((article) => {
      const url = `${siteUrl}${article.path}/`;

      return {
        title: article.title,
        description: [
          article.number && `AI Incident Review, Article ${article.number}.`,
          article.description,
        ]
          .filter(Boolean)
          .join(' '),
        url,
        guid: url,
        author: article.author,
        date: new Date(article.date).toUTCString(),
      };
    });
};

const journalFeedQuery = `{
  allPrismicBlog(filter: { data: { language: { eq: "en" } } }) {
    nodes {
      articleNumber
      data {
        slug
        date
        author
        metadescription
        title {
          text
        }
      }
    }
  }
  allMdx(filter: { fields: { slug: { glob: "/journal/**" }, locale: { eq: "en" } } }) {
    nodes {
      articleNumber
      fields {
        title
        previewText
      }
      frontmatter {
        slug
        date
        author
        metaDescription
      }
    }
  }
}`;

module.exports = { journalFeedItems, journalFeedQuery };
