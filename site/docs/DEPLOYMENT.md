# Deployment

This guide is intended to assist in setting up continuous integration using GitHub Actions, including building, testing, and deploying. If you require a different method, please [open an issue](https://github.com/responsible-ai-collaborative/aiid/issues/new).


## Fork the repository

To get started, fork the repository to your GitHub account.

## Netlify

### 1. Add a New Site

- Go to your Netlify dashboard.
- Click on **Add New Site**.

### 2. Import Existing Project

- Choose **Import Existing Project**.

### 3. Connect to GitHub

- Select **Deploy with GitHub** to connect your GitHub account.

### 4. Select Repository

- Choose the repository where your project is located.

### 5. Configure the Deployment

- Under **Branch to Deploy**, select `main`. This setting is not critical at this point.
- Leave all other settings as default.
- Click on **Deploy Site**.

### 6. Site Configuration

#### Build and Deploy

- Navigate to **Site Configuration** > **Build & Deploy**.
- Under **Build Settings** > **Build Status**, locate **Stopped Builds**.
- Click **Save**.

#### Site Details

- Go to **Site Configuration** > **Site Details**.
- Copy the Netlify site ID. This should be added to the GitHub environment variables as `NETLIFY_SITE_ID`.

#### Personal token

- Go to **User Settings** > **Applications**.
- Click on **New access token**.
- Name it, then click **Generate token**.
- Copy the generated token. This should be added to the GitHub environment secrets as `NETLIFY_AUTH_TOKEN`.

### 7. Environment variables for the API functions

The site's API (`/api/graphql`, `/api/auth` and the other functions in `netlify/functions`) reads its settings from the site's environment variables in Netlify (**Site configuration** > **Environment variables**, scope Functions), not from GitHub. The deploy workflow builds the functions and uploads them with `netlify deploy --no-build`, so the secrets in the GitHub environment are only used for the build. The workflow sets three non-secret values in Netlify itself, and only for staging and preview deploys: `NEXTAUTH_URL`, `SITE_URL` and `GATSBY_AVAILABLE_LANGUAGES`. Set everything else by hand, for each deploy context (production and the `staging` branch).

Required. The functions fail to start without these (they are checked in `server/config.ts`):

```
API_MONGODB_CONNECTION_STRING
MONGODB_TRANSLATIONS_CONNECTION_STRING
NEXTAUTH_SECRET
NEXTAUTH_URL
SITE_URL
MAILERSEND_API_KEY
NOTIFICATIONS_SENDER
NOTIFICATIONS_SENDER_NAME
GATSBY_PRISMIC_REPO_NAME
PRISMIC_ACCESS_TOKEN
GOOGLE_TRANSLATE_API_KEY
```

Optional:

| Variable | Read by | Effect |
| --- | --- | --- |
| `API_REQUIRE_LOGIN` | `graphql` | `false` turns off the API's login requirement. See [API_ACCESS.md](API_ACCESS.md). |
| `API_VALIDATE_ORIGIN`, `API_VALIDATE_USER_AGENT` | `graphql` | `true` turns on the older origin and user-agent checks. |
| `PRISMIC_SECRET`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_TOKEN` | `prismicWebhook` | Rebuilds the site when Prismic content is published. See [PRISMIC.md](PRISMIC.md#prismic-github-action-webhook). |
| `EMBEDDING_API_KEY`, `EMBEDDING_API_BASE_URL`, `EMBEDDING_MODEL`, `EMBEDDING_DOCUMENT_INPUT_TYPE`, `EMBEDDING_QUERY_INPUT_TYPE`, `EMBEDDING_MIN_SCORE` | `graphql` | Semantic search. Without `EMBEDDING_API_KEY`, every search returns `UNAVAILABLE`. The model and input types must match the ones the Embed Incidents workflow used. See [Incident Embeddings](../gatsby-site/src/utils/embeddings/README.md#semantic-search-on-the-site). |

Some values are needed in both Netlify and the GitHub environment, and must be kept the same in both: the MongoDB connection strings, `MAILERSEND_API_KEY` and `GOOGLE_TRANSLATE_API_KEY` (used by the notification and translation workflows), `GATSBY_PRISMIC_REPO_NAME` and `PRISMIC_ACCESS_TOKEN` (used by the build), and the `EMBEDDING_*` values (used by the Embed Incidents workflow).

Netlify gives changed values to the functions at the next deploy.

## Prismic

This project uses Prismic to dynamically fetch page content.

1. Sign up for a new [Prismic](https://prismic.io/) account or log in if you already have one.
2. In the `Create a new repository` section, choose `Something else`.
3. Name your repository and select `gatsby` from the technology dropdown.
4. Choose your plan (the free plan is sufficient for a single user).
5. Click `Create Repository`.
6. Create a new token in Settings > API & Security > Content API tab. Change Repository security to `Private API – Require an access token for any request`, create a new app, and save the permanent access token for future use.

### Adding the Prismic content types

#### Prismic Custom Types

You can find a list of all custom types in the `custom_types` folder.

#### How to create a new Custom Type

1. From the Prismic left menu, click on `Custom Types`.
2. Click `Create new custom type`.
3. Name it using the name of the corresponding JSON file in the `custom_types` folder.
4. Click `JSON editor`.
5. Paste the JSON content from the predefined custom type into the editor.
6. Click `Save`.

#### Adding Prismic documents

1. On the Prismic dashboard left menu, click on `Documents`.
2. Click `Create new`.
3. Fill in all the mandatory fields.
4. Click `Save`.
5. Remember, the new content won't be available on your page until it is published.
6. To publish, click `Publish`.

#### Rebuilding when Prismic content is published

Publishing or unpublishing a document in Prismic calls the `prismicWebhook` Netlify function, which starts the `staging.yml` or `production.yml` workflow on GitHub. [PRISMIC.md](PRISMIC.md#prismic-github-action-webhook) explains how to set it up.

#### Prismic environment variables

Add the following environment variables to Netlify:
- `GATSBY_PRISMIC_REPO_NAME=[name_of_your_repository]` (from step 3 in the Prismic Setup section)
- `PRISMIC_ACCESS_TOKEN=[your_prismic_access_token]` (from step 6 in the Prismic Setup section)


## Algolia

- Create a new App. To handle a site with a similar number of records as our current production site, you'll need to enable the "Pay as you Go" plan.
- Create a new index called `instant_search`.
- Now go to your Algolia App settings, click on API Keys, and extract the following variables:

```
GATSBY_ALGOLIA_APP_ID
GATSBY_ALGOLIA_SEARCH_KEY
ALGOLIA_ADMIN_KEY
```

Algolia index settings are uploaded at build time as part of the GitHub Actions workflow.

The CI pipeline will automatically update the Algolia indexes during deployment using:
```bash
npm run algolia-update:ci
```

## MongoDB

Any MongoDB database provider will work. Below are the instructions for setting up MongoDB Atlas:

- Create a new MongoDB project.
- Create a new Atlas cluster.
- Create a new database user and set the password.
- Whitelist the `0.0.0.0` IP address.

You can choose to have one user access the entire database or have multiple users with stricter permissions for different databases. The environment variables for each of these databases are straightforward.

```
MONGODB_CONNECTION_STRING
MONGODB_EMBEDDINGS_CONNECTION_STRING
MONGODB_MIGRATIONS_CONNECTION_STRING
MONGODB_REPLICA_SET
MONGODB_TRANSLATIONS_CONNECTION_STRING
API_MONGODB_CONNECTION_STRING
```

`MONGODB_EMBEDDINGS_CONNECTION_STRING` needs `read` on `aiidprod.incidents` and `aiidprod.reports`, and `readWrite` on `aiidprod.incident_embeddings`. See [Incident Embeddings](../gatsby-site/src/utils/embeddings/README.md#database-access).


>You need to add the `0.0.0.0` IP to the MongoDB whitelist because it is currently not possible to obtain the IP of the Netlify server hosting the API functions. Ensure you whitelist the IP of your Netlify server or any other necessary IP addresses.

## Cloudinary

[Cloudinary](https://www.cloudinary.com) is used to host and manage report images.

> [!WARNING]
> Not supported: https://github.com/responsible-ai-collaborative/aiid/issues/3305


## Mailersend

[Mailersend](https://www.mailersend.com) is used to send emails.

Create a new account to obtain the API key. Add it as `MAILERSEND_API_KEY` to Netlify's environment variables (for the API functions) and to the GitHub secrets (for the notification workflows).

Additionally, set the following environment variables in both places:

```
NOTIFICATIONS_SENDER= # The email address from which the emails will be sent
NOTIFICATIONS_SENDER_NAME= # The name of the sender
```

## Google Translate

The system uses Google Translate to translate the content of the site. To enable this feature, you need to create a Google Translate API key. Add it to Netlify's environment variables (for the API functions) and to the GitHub secrets (for the translation workflow).

```
GOOGLE_TRANSLATE_API_KEY=XXXXXXXXXXXX
```

Read more about the translation process in the [Internationalization Guide](i18N.md).

## GitHub

### Deployment Workflows on GitHub Actions

There are three primary workflows for deployment: Deploy Previews, Staging, and Production. These workflows aim to continuously test and integrate changes in pull requests across various environments.

#### 1) Deploy Previews Workflow

- **File:** [/.github/workflows/preview.yml](/.github/workflows/preview.yml)
- **Trigger:** This workflow is activated for pushes to pull requests targeting the `staging` branch.
- **Process:** Executes integration tests and deploys the application to Netlify.
- **Post-Deployment:** Upon successful deployment, the workflow automatically posts a comment on the pull request. This comment includes a link to the Netlify preview of the changes and a link to the deployment logs.
- **Environment:** This workflow utilizes the `staging` GitHub environment.

#### 2) Staging Workflow

- **File:** [/.github/workflows/preview.yml](/.github/workflows/staging.yml)
- **Trigger:** This workflow runs only on pushes to the `staging` branch.
- **Process:** Executes integration tests and deploys to Netlify.
- **Deployment Criteria:** If the tests fail, deployment will not occur.
- **Environment:** This workflow utilizes the `staging` GitHub environment.

#### 3) Production Workflow

- **File:** [/.github/workflows/preview.yml](/.github/workflows/production.yml)
- **Trigger:** This workflow runs only on pushes to the `main` branch.
- **Process:** Executes integration tests and deploys to Netlify.
- **Deployment Criteria:** If the tests fail, deployment will not occur.
- **Environment:** This workflow utilizes the `production` GitHub environment.


All three workflows share a common set of environment variables, which need to be defined for each environment. (Currently, we have only two environments: `staging` and `production`.) These variables are categorized into secrets and standard variables and are accessed via GitHub Actions as needed.

Variables

```
CLOUDFLARE_R2_ACCOUNT_ID
CLOUDFLARE_R2_BUCKET_NAME
EMBEDDING_API_BASE_URL
EMBEDDING_DOCUMENT_INPUT_TYPE
EMBEDDING_MODEL
EMBEDDING_QUERY_INPUT_TYPE
GATSBY_ALGOLIA_APP_ID
GATSBY_ALGOLIA_SEARCH_KEY
GATSBY_AVAILABLE_LANGUAGES
GATSBY_CLOUDFLARE_R2_PUBLIC_BUCKET_URL
GATSBY_PRISMIC_REPO_NAME
MIT_SYNC_DRY_RUN
MIT_SYNC_MAX_FIELD_UPDATES
NETLIFY_SITE_ID
NOTIFICATIONS_SENDER
NOTIFICATIONS_SENDER_NAME
SITE_URL
TRANSLATE_DRY_RUN
TRANSLATE_SUBMISSION_DATE_START
TRANSLATE_INCIDENT_CREATION_DATE_START
TRANSLATE_MAX_CHARS_PER_RUN
```

Secrets:

```
AIID_API_TOKEN
ALGOLIA_ADMIN_KEY
API_MONGODB_CONNECTION_STRING
ARCOLA_API_KEY
CLOUDFLARE_R2_ACCESS_KEY_ID
CLOUDFLARE_R2_ACCOUNT_ID
CLOUDFLARE_R2_BUCKET_NAME
CLOUDFLARE_R2_SECRET_ACCESS_KEY
CLOUDFLARE_R2_WRITE_ACCESS_KEY_ID
CLOUDFLARE_R2_WRITE_SECRET_ACCESS_KEY
CYPRESS_RECORD_KEY
EMBEDDING_API_KEY
GOOGLE_TRANSLATE_API_KEY
MAILERSEND_API_KEY
MONGODB_CONNECTION_STRING
MONGODB_EMBEDDINGS_CONNECTION_STRING
MONGODB_MIGRATIONS_CONNECTION_STRING
MONGODB_REPLICA_SET
MONGODB_TRANSLATIONS_CONNECTION_STRING
NETLIFY_AUTH_TOKEN
PRISMIC_ACCESS_TOKEN
```

`AIID_API_TOKEN` is only read by the scheduled Database Integrity Tests workflow
(`test-playwright-integrity.yml`), which queries the deployed site's GraphQL API. The API refuses
anonymous requests, so the workflow authenticates with the API token of an account on that site:
create an account for the tests (no role is needed for reads), copy the token shown on its
account page, and store it as this secret in the matching environment. See
[API_ACCESS.md](API_ACCESS.md#api-tokens-4070).

The `EMBEDDING_*` values are read by the Embed Incidents workflow (`embed-incidents.yml`). Apart from `EMBEDDING_API_KEY`, which must be a secret, each can be a variable or a secret. Semantic search on the site needs the same values in Netlify. See [Environment variables for the API functions](#7-environment-variables-for-the-api-functions).

GitHub should detect the workflows in the `.github/workflows` directory. Once you have set up the environment variables and secrets, you can push your changes to the repository. The workflows should then be triggered, and the site will be deployed to Netlify.
