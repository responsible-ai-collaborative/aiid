const validateEnv = require('./src/utils/validateEnv');

const config = {
  gatsby: {
    pathPrefix: '/',
    siteUrl: process.env.GATSBY_SITE_URL,
    gaTrackingId: 'UA-23867277-2',
  },
  realm: {
    review_db: {
      db_name: 'aiidprod',
      db_collection: 'submissions',
    },
    production_db: {
      db_name: 'aiidprod',
      db_history_name: 'history',
      db_custom_data: 'customData',
      db_collection: 'incidents',
      db_auth: 'auth',
    },
  },
  header: {
    logo: '/logos/White_Transparent_AIID_short.png',
    logoMobile: '/White_Transparent_AIID.png',
    logoLink: '/',
    title: ' AI Incident Database',
    githubUrl: 'https://github.com/responsible-ai-collaborative/aiid',
    facebookUrl: 'https://www.facebook.com/IncidentsDB',
    linkedInUrl: 'https://www.linkedin.com/company/responsible-ai-collaborative',
    helpUrl: '',
    tweetText: '',
    social: `<li>
		    <a href="https://twitter.com/IncidentsDB" target="_blank" rel="noopener">
		      <div class="twitterBtn">
		        <img src='/twitter-brands-block.svg' alt={'Twitter'}/>
		      </div>
		    </a>
		  </li>`,
    search: {
      enabled: false,
      indexName: '',
      algoliaAppId: process.env.GATSBY_ALGOLIA_APP_ID || 'JD5JCVZEVS',
      algoliaSearchKey: process.env.GATSBY_ALGOLIA_SEARCH_KEY || 'c5e99d93261645721a1765fe4414389c',
      algoliaAdminKey: process.env.ALGOLIA_ADMIN_KEY,
      featured: [
        /* { <report_number>: <priority> }
         *
         * (The higher the priority, the earlier an item will appear in the initial results)
         */
        { 23: 2 }, // Is Starbucks shortchanging its baristas?
        { 1967: 1 }, // Tweet: @MarietjeSchaake
        { 1551: 1 }, // Hundreds of AI tools have been built to catch covid. None of them helped.
        { 835: 1 }, // LinkedIn’s search algorithm apparently favored men until this week
        { 1470: 1 }, // The Death and Life of an Admissions Algorithm
        { 1118: 1 }, // That Viral 'FaceApp' Is Making Everyone Look Whiter
        { 1773: 1 }, // Chess robot goes rogue, breaks seven-year-old player's finger
        { 1509: 1 }, // Humanoid Robot Keeps Getting Fired From His Jobs
        { 1245: 1 }, // Robot Stabs A Man To Death At A Factory In Haryana's Manesar!
        { 679: 1 }, // A.I. Video Depicting Barack Obama Shows Dangers of Fake News
        { 1606: 1 }, // Driverless car starts to pull away after being stopped by police
        { 1374: 1 }, // Tay (bot)
        { 1065: 1 }, // Centrelink robo-debt 'abject failure' and arguably unlawful, Victoria Legal Aid says
        { 1543: 1 }, // How Wrongful Arrests Based on AI Derailed 3 Men's Lives
        { 1505: 1 }, // Students of color are getting flagged to their teachers because testing software can’t see them
        { 1468: 1 }, // TikTok Deleted My Account Because I’m a Latina Trans Woman
        { 1539: 1 }, // Why Stanford Researchers Tried to Create a ‘Gaydar’ Machine
        { 1420: 1 }, // South Korean AI chatbot pulled from Facebook after hate speech towards minorities
        { 101: 1 }, // Google Photo App Labels Black Couple 'Gorillas'
        { 12: 1 }, // YouTube says it will crack down on bizarre videos targeting children
        { 368: 1 }, // Because Stanislav Petrov reported a computer malfunction in 1983, we know him today as "The man who saved the world"
        { 1427: 1 }, // Fired by Bot at Amazon: ‘It’s You Against the Machine’
        { 392: 1 }, // 'Flash Crash' arrest shakes investors' confidence
        { 595: 1 }, // Chinese AI traffic cam mistook a bus ad for a human and publicly shamed the CEO it depicted for jaywalking
        { 1235: 1 }, // Security robot 'drowns itself' in office fountain
        { 45: 1 }, // Google's Anti-Bullying AI Mistakes Civility for Decency
        { 620: 1 }, // Is AI Sexist?
        { 519: 1 }, // TV news report prompts viewers' Amazon Echo devices to order unwanted dollhouses
      ],
    },
  },
  sidebar: {
    navConfig: [
      { title: 'Welcome to the AIID', label: 'welcome', url: '/', items: [] },
      { title: 'Spatial View', label: 'spatial', url: '/summaries/spatial/', items: [] },
      { title: 'Table View', label: 'incidents', url: '/apps/incidents/', items: [] },
      { title: 'List View', label: 'list', url: '/summaries/incidents/', items: [] },
      { title: 'Entities', label: 'entities', url: '/entities/', items: [] },
      { title: 'Taxonomies', label: 'taxonomies', url: '/taxonomies/', items: [] },
      { title: 'Random Incident', label: 'random', url: '/random/', items: [] },
      { title: 'Blog', label: 'blog', url: '/blog/', items: [] },
      { title: 'AI News Digest', label: 'newsdigest', url: '/apps/newsdigest/', items: [] },
    ],
    frontline: true,
    ignoreIndex: false,
  },
  // The footer shared with docs.incidentdatabase.ai and bib.incidentdatabase.ai, so readers can move
  // between the three sites. When changing a link here, change it in the other two as well:
  // src/footer.js in responsible-ai-collaborative/docs and the footer in
  // responsible-ai-collaborative/bibliography's index.html.
  footer: {
    navConfig: [
      {
        title: 'Research and Definitions',
        items: [
          { title: 'Editor’s Guide', url: 'https://docs.incidentdatabase.ai/editors-guide/' },
          { title: 'Database Roadmap', url: 'https://docs.incidentdatabase.ai/roadmap/' },
          { title: 'Related Work', url: 'https://bib.incidentdatabase.ai/' },
          { title: 'Download Complete Database', url: '/research/snapshots' },
        ],
      },
      {
        title: 'Responsible AI Collaborative',
        items: [
          { title: 'About', url: '/about' },
          { title: 'Related Databases', url: 'https://bib.incidentdatabase.ai/#tracker-directory' },
          { title: 'Leaderboard', url: '/summaries/leaderboard' },
          { title: 'Contact and Follow', url: '/contact' },
        ],
      },
      {
        title: 'Data Tools',
        items: [
          { title: 'Apps and Summaries', url: '/about_apps' },
          { title: 'All Incidents in List Form', url: '/summaries/incidents' },
          { title: 'Classifications View', url: '/apps/classifications' },
          { title: 'Taxonomies', url: '/taxonomies' },
        ],
      },
      {
        title: 'AI Incident Database',
        items: [
          { title: 'Submission Queue', url: '/apps/submitted' },
          { title: 'Flagged Incidents', url: '/summaries/flagged' },
          { title: 'Terms of use', url: '/terms-of-use' },
          { title: 'Privacy Policy', url: '/privacy-policy' },
        ],
      },
    ],
  },
  // Pages that moved to docs.incidentdatabase.ai and bib.incidentdatabase.ai. gatsby-node.js
  // redirects each old path, in every language, and createDocPages skips any Prismic doc
  // still published there.
  movedPages: [
    ['/editors-guide', 'https://docs.incidentdatabase.ai/editors-guide/'],
    ['/research/1-criteria', 'https://docs.incidentdatabase.ai/faq/#defininganaiincident'],
    ['/research/2-roadmap', 'https://docs.incidentdatabase.ai/roadmap/'],
    ['/research/3-history', 'https://docs.incidentdatabase.ai/faq/#initialcollectionmethodology'],
    ['/research/4-related-work', 'https://bib.incidentdatabase.ai/'],
    ['/research/5-response', 'https://docs.incidentdatabase.ai/incident-response/'],
  ],
  // Pages of no use to crawlers: tools that need a login (anonymous visitors see only a login
  // prompt), account pages, and pages that only redirect. robots.txt disallows them and the
  // sitemap leaves them out, in every language. SEE: gatsby-node.js onPostBuild, gatsby-config.js
  crawlerExcludedPaths: [
    '/account',
    '/admin',
    '/api/',
    '/apps/checklists',
    '/apps/classifications',
    '/apps/csettool',
    '/apps/submitted',
    '/apps/variants',
    '/auth-error',
    '/cite/edit',
    '/cite/history',
    '/entities/edit',
    '/entities/merge',
    '/incidents/edit',
    '/incidents/history',
    '/incidents/new',
    '/login',
    '/logout',
    '/magic-link',
    '/random',
    '/signup',
    '/unsubscribe',
    '/verify-request',
  ],
  // robots.txt lets crawlers in only on this address; staging and previews are full copies.
  productionSiteUrl: 'https://incidentdatabase.ai',
  siteMetadata: {
    title: 'Artificial Intelligence Incident Database',
    description: 'a collection of intelligent system harms in the real world ',
    ogImage: 'https://incidentdatabase.ai/logos/AIID_1000x1000px.png',
    docsLocation: '/',
    favicon: '/favicon.png',
    twitterAccount: '@IncidentsDB',
  },
  pwa: {
    enabled: false, // disabling this will also remove the existing service worker.
    manifest: {
      name: 'The Artificial Intelligence Incident Database',
      short_name: 'AIID',
      start_url: '/',
      background_color: '#6b37bf',
      theme_color: '#6b37bf',
      display: 'standalone',
      crossOrigin: 'use-credentials',
      icons: [
        {
          src: 'src/pwa-512.png',
          sizes: `512x512`,
          type: `image/png`,
        },
      ],
    },
  },
  cloudinary: {
    cloudName: 'pai',
  },
  mongodb: {
    connectionString: process.env.MONGODB_CONNECTION_STRING,
    replicaSet: process.env.MONGODB_REPLICA_SET,
    translationsConnectionString: process.env.MONGODB_TRANSLATIONS_CONNECTION_STRING,
  },
  google: {
    mapsApiKey: process.env.GOOGLE_MAPS_API_KEY,
  },
  i18n: {
    availableLanguages: String(process.env.GATSBY_AVAILABLE_LANGUAGES).split(',') || ['en'],
    translateApikey: process.env.GOOGLE_TRANSLATE_API_KEY,
    defaultLanguage: 'en',
  },
  discover: {
    taxa: ['CSETv0', 'CSETv1', 'GMF', 'MIT'],
  },
  cloudflareR2: {
    accountId: process.env.CLOUDFLARE_R2_ACCOUNT_ID,
    accessKeyId: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY,
    bucketName: process.env.CLOUDFLARE_R2_BUCKET_NAME,
    publicBucketUrl: process.env.GATSBY_CLOUDFLARE_R2_PUBLIC_BUCKET_URL,
  },
  snippetMaxCharactersDefaultByDomain: {
    // When reports are viewed in the UI,
    // only a certain number of characters should be shown.
    // Beyond that, we direct users to the original source.
    // This maximum number of characters to show
    // is stored for each a submission or report document
    // in the `snippet_max_characters` field.
    // This is set upon submission of a report,
    // and the default value is based on the source domain.
    // The mapping of domains to default character limits is specified here.
    // For example:
    //
    // "example.org": 10000,
    // "example.com": 500,
    //
    // If no value is specified for the domain,
    // then `snippet_max_characters` is set to 1 million.
    // Changing the values here _does not_ affect existing reports,
    // only new submissions.
  },
};

const requiredEnvs = {
  GATSBY_SITE_URL: process.env.GATSBY_SITE_URL,
  GATSBY_AVAILABLE_LANGUAGES: process.env.GATSBY_AVAILABLE_LANGUAGES,
  // TODO: These are also required and should be validated.
  // GATSBY_ALGOLIA_SEARCH_KEY: process.env.GATSBY_ALGOLIA_SEARCH_KEY,
  // GATSBY_ALGOLIA_APP_ID: process.env.GATSBY_ALGOLIA_APP_ID,
  // ALGOLIA_ADMIN_KEY: process.env.ALGOLIA_ADMIN_KEY,
  // GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY,
  // GOOGLE_TRANSLATE_API_KEY: process.env.GOOGLE_TRANSLATE_API_KEY,
  // CLOUDFLARE_R2_ACCOUNT_ID: process.env.CLOUDFLARE_R2_ACCOUNT_ID,
  // CLOUDFLARE_R2_ACCESS_KEY_ID: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID,
  // CLOUDFLARE_R2_SECRET_ACCESS_KEY: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY,
  // CLOUDFLARE_R2_BUCKET_NAME: process.env.CLOUDFLARE_R2_BUCKET_NAME,
  // GATSBY_CLOUDFLARE_R2_PUBLIC_BUCKET_URL: process.env.GATSBY_CLOUDFLARE_R2_PUBLIC_BUCKET_URL,
};

validateEnv(requiredEnvs);

module.exports = config;
