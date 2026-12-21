# AIID Documentation Index

1. [Application Development Guide](../gatsby-site/README.md)

Local development setup, testing procedures, etc.

3. [Database Architecture](DATABASE.md)

MongoDB collections structure, schema details, and data relationships

4. [Database Migration Guide](MIGRATIONS.md)

Database migration procedures and configuration

5. [Deployment Guide](DEPLOYMENT.md)

Deployment procedures and configuration for Netlify, Prismic, and other services

6. [Internationalization Guide](i18N.md)

Internationalization system documentation and translation process

7. [Taxonomy Guide](TAXA.md)

Guide for implementing and managing taxonomies in the system

8. [Frontend Documentation](FRONTEND.md)

Details about the frontend development process, including the use of Tailwind CSS and Flowbite.

9. [API Documentation](API.md)

Details about the AIID API, including how to access and interact with it, and information on email notifications.

10. [Authentication System](AUTH.md)

Complete guide to the authentication system including NextAuth.js configuration, user roles, permissions, and security features.

10a. [API Access, Usage Accounting, and Blocking](API_ACCESS.md)

Why the GraphQL API requires a logged-in account, how components explain that requirement to
visitors, how per-account request usage is recorded, and how an account is blocked.

11. [Prismic setup](PRISMIC.md)

Guide to connect a Prismic account to this project, to create Documents, Blog posts and much more.

12. [Sentry Integration](SENTRY.md)

Technical configuration guide for Sentry error tracking and performance monitoring integration.

13. [Cloudinary Integration](CLOUDINARY.md)

Guide for Cloudinary image hosting, optimization, and integration with the AIID project.

14. [Adding a New Database Field](NEW_FIELD.md)

Instruction on how to add a new field to an existing collection in the database

15. [OECD Import Guide](OECD-IMPORT.md)

Guide for importing OECD incident relationships into the database

16. [Incident Embeddings](../gatsby-site/src/utils/embeddings/README.md)

Batch pipeline that embeds each incident overview and its report passages, run on demand via GitHub Actions

17. [AI Incident Review: ISSN and DOIs](JOURNAL.md)

How the journal gets its ISSN, and how to register a DOI for each article with Crossref

## Getting Help

1. Open issues on [GitHub](https://github.com/responsible-ai-collaborative/aiid/issues)
2. Visit the [contact page](https://incidentdatabase.ai/contact)
3. Join the project's [Slack](https://join.slack.com/t/raicollab/shared_invite/zt-2ztu81jvq-kZLH0KCF8ilpF~iqp33G3A)
4. Subscribe to the [announcements mailing list](https://groups.google.com/g/incidentsdb)
