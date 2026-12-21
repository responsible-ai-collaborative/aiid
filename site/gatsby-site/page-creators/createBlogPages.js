const path = require('path');

const { articleDois, articlePath, catalogArticles } = require('../src/utils/articles');

const createBlogPages = async (graphql, createPage, { languages, reporter }) => {
  const result = await graphql(
    `
      query BlogPosts {
        allPrismicBlog(sort: { data: { date: DESC } }) {
          nodes {
            uid
            first_publication_date
            data {
              aitranslated
              author
              content {
                text
                html
                richText
              }
              date
              doi
              image {
                url
                gatsbyImageData
              }
              language
              metadescription
              metatitle
              slug
              title {
                text
                html
                richText
              }
            }
          }
        }
        mdxBlogPosts: allFile(
          filter: { sourceInstanceName: { in: ["blog"] }, ext: { eq: ".mdx" } }
        ) {
          nodes {
            sourceInstanceName
            absolutePath
            childMdx {
              frontmatter {
                slug
                date
                doi
              }
              internal {
                contentFilePath
              }
            }
          }
        }
      }
    `
  );

  const {
    allPrismicBlog: { nodes: posts },
    mdxBlogPosts: { nodes: oldPosts },
  } = result.data;

  const articles = [
    ...posts.map((post) => ({
      path: articlePath(post.data.slug),
      date: post.data.date,
      firstPublished: post.first_publication_date,
      doi: post.data.doi,
    })),
    ...oldPosts
      .filter((node) => node.childMdx.frontmatter.slug)
      .map((node) => ({
        path: node.childMdx.frontmatter.slug,
        date: node.childMdx.frontmatter.date,
        doi: node.childMdx.frontmatter.doi,
      })),
  ];

  // Numbers of articles missing from the record still follow publication order, so they would
  // change if an earlier unrecorded article were removed or backdated. Recording them fixes them.
  const unrecorded = [...catalogArticles(articles)].filter(([, article]) => !article.recorded);

  if (unrecorded.length > 0) {
    reporter.warn(
      `AI Incident Review articles to add to data/journal-articles.json: ${unrecorded
        .map(([path, { number }]) => `${number} ${path}`)
        .join(', ')}`
    );
  }

  // A DOI with a problem is left off the article until it is fixed
  for (const problem of articleDois(articles).problems) {
    reporter.warn(`AI Incident Review DOI not shown: ${problem}`);
  }

  posts.forEach((post) => {
    let lang = languages[0];

    if (post.data.language) {
      lang = languages.find(
        (l) =>
          l.hrefLang.toLowerCase() === post.data.language.toLowerCase() ||
          l.hrefLang.toLowerCase() === post.data.language.toLowerCase().slice(0, 2)
      );
      if (!lang) {
        lang = languages[0];
      }
    }

    createPage({
      path: articlePath(post.data.slug),
      component: path.resolve('./src/templates/prismicBlogPost.js'),
      context: {
        slug: post.data.slug,
      },
    });
  });

  oldPosts.forEach((node) => {
    if (node.childMdx.frontmatter.slug) {
      createPage({
        path: node.childMdx.frontmatter.slug,
        component: `${path.resolve(`./src/templates/post.js`)}?__contentFilePath=${
          node.childMdx.internal.contentFilePath
        }`,
        context: {
          slug: node.childMdx.frontmatter.slug,
        },
      });
    } else {
      reporter.warn(`Missing slug for ${node.absolutePath}`);
    }
  });
};

module.exports = createBlogPages;
