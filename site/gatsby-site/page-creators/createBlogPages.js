const path = require('path');

const { articlePath, articleProblems, catalogArticles } = require('../src/utils/articles');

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
              article_number
              article_type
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
                articleNumber
                articleType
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
      number: post.data.article_number,
      type: post.data.article_type,
    })),
    ...oldPosts
      .filter((node) => node.childMdx.frontmatter.slug)
      .map((node) => ({
        path: node.childMdx.frontmatter.slug,
        date: node.childMdx.frontmatter.date,
        number: node.childMdx.frontmatter.articleNumber,
        type: node.childMdx.frontmatter.articleType,
      })),
  ];

  // An article without a number follows publication order, so its number would change if an
  // earlier one were removed or backdated. Giving it the number it shows fixes it.
  const unnumbered = [...catalogArticles(articles)].filter(([, article]) => !article.numbered);

  if (unnumbered.length > 0) {
    reporter.warn(
      `AI Incident Review articles to give the number they show: ${unnumbered
        .map(([path, { number }]) => `${number} ${path}`)
        .join(', ')}`
    );
  }

  for (const problem of articleProblems(articles)) {
    reporter.warn(`AI Incident Review article number or type not used: ${problem}`);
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
