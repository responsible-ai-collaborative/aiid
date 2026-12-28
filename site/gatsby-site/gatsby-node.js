const path = require('path');

const fs = require('fs');

const { startCase } = require('lodash');

const { sentryWebpackPlugin } = require('@sentry/webpack-plugin');

const config = require('./config');

const createCitationPages = require('./page-creators/createCitationPages');

const createWordCountsPages = require('./page-creators/createWordCountsPage');

const createLandingPage = require('./page-creators/createLandingPage');

const createBackupsPage = require('./page-creators/createBackupsPage');

const createTaxonomyPages = require('./page-creators/createTaxonomyPages');

const createDuplicatePages = require('./page-creators/createDuplicatePages');

const createTsneVisualizationPage = require('./page-creators/createTsneVisualizationPage');

const createEntitiesPages = require('./page-creators/createEntitiesPages');

const createReportPages = require('./page-creators/createReportPages');

const createBlogPages = require('./page-creators/createBlogPages');

const createDocPages = require('./page-creators/createDocPages');

const createMissingTranslationsPage = require('./page-creators/createMissingTranslationsPage');

const createIncidentsTableData = require('./page-creators/createIncidentsTableData');

const { MongoClient } = require('mongodb');

const { taxonomyChartCounts } = require('./src/utils/taxonomyCharts');

const { getLanguages } = require('./i18n');

const typeDefs = require('./typeDefs');

const { robotsTxt } = require('./src/utils/crawlers');

const LookupIndex = require('./src/utils/LookupIndex');

const { articlePath, numberArticles } = require('./src/utils/articles');

exports.createPages = async ({ actions, graphql, reporter }) => {
  const { createRedirect, createPage } = actions;

  const redirects = [
    ['/about_apps/1-discover', '/about_apps'],
    ['/about_apps/2-submit', '/about_apps'],
    ['/about_apps/3-your_app_here', '/about_apps'],
    ['/apps/quickadd', '/apps/submit'],
    ['/discover', '/apps/discover'],
    ['/summaries', '/about_apps'],
    ['/about/1-governance', '/about'],
    ['/about/blog', '/journal'],
    ['/research/4-taxonomies', '/taxonomies'],
    ['/research', '/research/snapshots'],
    ['/apps/newsSearch', '/apps/newsdigest'],
    ['/research/related-work', 'https://bib.incidentdatabase.ai/'],
    ['/blog/incident-report-2022-january', '/journal/incident-report-2023-january'],
    ['/taxonomy/*', '/taxonomies/*'],
  ];

  redirects.forEach((pair) => {
    createRedirect({ fromPath: pair[0], toPath: pair[1], isPermanent: true });
  });

  // Pages that moved to docs.incidentdatabase.ai and bib.incidentdatabase.ai redirect in every
  // language. Browser redirects cover in-site links, which would otherwise show the 404 page, and
  // they match paths exactly, so both slash forms are listed.
  const localePrefixes = require('./i18n/config.json').map(({ code }) =>
    code === config.i18n.defaultLanguage ? '' : `/${code}`
  );

  // The risk checklists app was removed. Its address leads to the GMF taxonomy, whose goals,
  // methods and failures the checklists were built from.
  for (const prefix of localePrefixes) {
    for (const fromPath of [`${prefix}/apps/checklists`, `${prefix}/apps/checklists/`]) {
      createRedirect({ fromPath, toPath: `${prefix}/taxonomies/gmf/`, isPermanent: true });
    }
  }

  for (const [movedPath, toPath] of config.movedPages) {
    for (const prefix of localePrefixes) {
      for (const fromPath of [`${prefix}${movedPath}`, `${prefix}${movedPath}/`]) {
        createRedirect({
          fromPath,
          toPath,
          isPermanent: true,
          redirectInBrowser: true,
          force: true,
        });
      }
    }
  }

  // The blog became the AI Incident Review at /journal. Exact paths also redirect in the browser
  // for links followed inside the site; the wildcard keeps every article's old address working.
  for (const prefix of localePrefixes) {
    for (const fromPath of [`${prefix}/blog`, `${prefix}/blog/`]) {
      createRedirect({
        fromPath,
        toPath: `${prefix}/journal/`,
        isPermanent: true,
        redirectInBrowser: true,
      });
    }

    createRedirect({
      fromPath: `${prefix}/blog/*`,
      toPath: `${prefix}/journal/*`,
      isPermanent: true,
    });
  }

  // Client-only routes are kept off paths that have static pages: Gatsby lists every static page a
  // matchPath covers in the route list it ships in app.js, and /cite/:id and /es/* made that list
  // 58,000 entries (4 MB). Netlify applies these rules only where no file matches, so built pages
  // are served as before.
  for (const prefix of localePrefixes) {
    // An incident created since the last build has no page yet; its page reads it from the API.
    createRedirect({
      fromPath: `${prefix}/cite/:id`,
      toPath: `${prefix}/cite/new/:id/`,
      statusCode: 302,
    });

    // A missing localized path gets that language's 404 page, with a 404 status.
    if (prefix) {
      createRedirect({
        fromPath: `${prefix}/*`,
        toPath: `${prefix}/404/index.html`,
        statusCode: 404,
      });
    }
  }

  for (const pageCreator of [
    createMissingTranslationsPage,
    createBlogPages,
    createCitationPages,
    createWordCountsPages,
    createLandingPage,
    createBackupsPage,
    createTaxonomyPages,
    createDuplicatePages,
    createTsneVisualizationPage,
    createEntitiesPages,
    createReportPages,
    createDocPages,
    createIncidentsTableData,
  ]) {
    if (!(process.env.SKIP_PAGE_CREATOR || '').split(',').includes(pageCreator.name)) {
      reporter.info(`Page creation: ${pageCreator.name}`);
      await pageCreator(graphql, createPage, { reporter, languages: getLanguages() });
    }
  }
};

exports.onCreateWebpackConfig = ({ actions, stage }) => {
  const config = {
    resolve: {
      modules: [path.resolve(__dirname, 'src'), 'node_modules'],
      alias: {
        components: path.resolve(__dirname, 'src/components'),
        hooks: path.resolve(__dirname, 'src/hooks'),
        contexts: path.resolve(__dirname, 'src/contexts'),
        pages: path.resolve(__dirname, 'src/pages'),
        templates: path.resolve(__dirname, 'src/templates'),
        utils: path.resolve(__dirname, 'src/utils'),
        plugins: path.resolve(__dirname, 'plugins'),
      },
      fallback: { crypto: false },
    },
  };

  // Only add Sentry plugin for production builds
  if (stage === 'build-javascript' && process.env.SENTRY_DSN && process.env.SENTRY_AUTH_TOKEN) {
    config.devtool = 'source-map';
    config.plugins = [
      sentryWebpackPlugin({
        org: process.env.SENTRY_ORG || 'aiid',
        project: process.env.SENTRY_PROJECT || 'aiid',
        authToken: process.env.SENTRY_AUTH_TOKEN,
        telemetry: false,
        sourcemaps: {
          assets: './public/**',
          deleteAfterUpload: true,
        },
        release: {
          name: process.env.SENTRY_RELEASE || process.env.GATSBY_COMMIT_SHA,
          // The SDK reads the release from /version.js at runtime (see
          // plugins/build-version); injecting it here would put the commit into
          // every bundle and change their hashes on each build.
          inject: false,
        },
      }),
    ];
  }

  actions.setWebpackConfig(config);
};

exports.onCreateBabelConfig = ({ actions }) => {
  actions.setBabelPlugin({
    name: '@babel/plugin-proposal-export-default-from',
  });

  actions.setBabelPlugin({
    name: 'graphql-codegen-babel',
    options: {
      artifactDirectory: './server/generated/',
      gqlTagName: 'gql',
    },
  });

  if (process.env.INSTRUMENT) {
    actions.setBabelPlugin({
      name: 'babel-plugin-istanbul',
      options: {
        include: ['src/**/*.js'],
      },
    });
  }
};

exports.onCreateNode = async ({ node, getNode, actions }) => {
  const { createNodeField } = actions;

  if (node.internal.type === `Mdx`) {
    const parent = getNode(node.parent);

    let value = parent.relativePath.replace(parent.ext, '');

    if (value === 'index') {
      value = '';
    }

    if (parent.sourceInstanceName === 'blog') {
      value = `journal/${value}`;
    }

    createNodeField({
      name: `slug`,
      node,
      value: `/${value}`,
    });

    createNodeField({
      name: 'id',
      node,
      value: node.id,
    });

    createNodeField({
      name: 'title',
      node,
      value: node.frontmatter.title || startCase(parent.name),
    });

    createNodeField({
      name: 'previewText',
      node,
      value: node.frontmatter.previewText || startCase(parent.name),
    });
  }
};

exports.createSchemaCustomization = ({ actions }) => {
  const { createTypes } = actions;

  createTypes(typeDefs);
};

// Article numbers of the AI Incident Review, computed once per query from every published article.
const articleNumbersByQuery = new WeakMap();

const findArticleNumbers = async (nodeModel) => {
  const { entries: prismicPosts } = await nodeModel.findAll({ type: 'PrismicBlog' });

  const { entries: mdxNodes } = await nodeModel.findAll({ type: 'Mdx' });

  return numberArticles([
    ...Array.from(prismicPosts, (post) => ({
      path: articlePath(post.data.slug),
      date: post.data.date,
      firstPublished: post.first_publication_date,
    })),
    // MDX articles come from the blog folder, which gives them fields.slug /journal/...; MDX pages
    // from the content folder may also live under /journal/ without being articles.
    ...Array.from(mdxNodes)
      .filter((node) => node.fields?.slug?.startsWith(articlePath('')))
      .map((node) => ({ path: node.frontmatter.slug, date: node.frontmatter.date })),
  ]);
};

const articleNumber = async (context, path) => {
  if (!articleNumbersByQuery.has(context)) {
    articleNumbersByQuery.set(context, findArticleNumbers(context.nodeModel));
  }

  const numbers = await articleNumbersByQuery.get(context);

  return numbers.get(path) ?? null;
};

exports.createResolvers = ({ createResolvers }) => {
  const resolvers = {
    Query: {
      // Counts for the charts on /taxonomies, so the page gets these instead of every
      // classification (SEE: src/utils/taxonomyCharts.js)
      taxonomyChartCounts: {
        type: 'JSON',
        args: { namespace: 'String!', axes: '[String!]!' },
        async resolve(source, { namespace, axes }, context) {
          const { entries } = await context.nodeModel.findAll({
            type: 'mongodbAiidprodClassifications',
          });

          return taxonomyChartCounts({ classifications: Array.from(entries), namespace, axes });
        },
      },
    },
    mongodbAiidprodIncidents: {
      Alleged_deployer_of_AI_system: {
        type: '[String]',
        resolve(source) {
          return source['Alleged deployer of AI system'];
        },
      },
      Alleged_developer_of_AI_system: {
        type: '[String]',
        resolve(source) {
          return source['Alleged developer of AI system'];
        },
      },
      Alleged_harmed_or_nearly_harmed_parties: {
        type: '[String]',
        resolve(source) {
          return source['Alleged harmed or nearly harmed parties'];
        },
      },
    },
    PrismicBlog: {
      articleNumber: {
        type: 'Int',
        resolve: (source, args, context) => articleNumber(context, articlePath(source.data.slug)),
      },
    },
    Mdx: {
      articleNumber: {
        type: 'Int',
        resolve: (source, args, context) => articleNumber(context, source.frontmatter?.slug),
      },
    },
  };

  createResolvers(resolvers);
};

exports.onPreInit = async ({ reporter }) => {
  reporter.log('Creating lookup index...');

  const mongoClient = new MongoClient(config.mongodb.translationsConnectionString);

  const lookupIndex = new LookupIndex({
    client: mongoClient,
    filePath: path.join(__dirname, 'netlify', 'functions', 'lookupIndex.json'),
  });

  await lookupIndex.run();

  const staticIndex = new LookupIndex({
    client: mongoClient,
    filePath: path.join(__dirname, 'static', 'lookupIndex.json'),
    optimized: true,
  });

  await staticIndex.run();

  reporter.log('Lookup index created.');
};

exports.onPostBuild = async ({ reporter }) => {
  const robots = robotsTxt({
    siteUrl: config.gatsby.siteUrl,
    productionSiteUrl: config.productionSiteUrl,
    paths: config.crawlerExcludedPaths,
    languages: config.i18n.availableLanguages,
    defaultLanguage: config.i18n.defaultLanguage,
  });

  await fs.promises.writeFile(path.join(__dirname, 'public', 'robots.txt'), robots);

  reporter.info(`robots.txt written for ${config.gatsby.siteUrl}`);
};
