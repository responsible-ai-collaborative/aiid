# AI Incident Review: ISSN and DOIs

This is how the AI Incident Review (`/journal/`) gets its ISSN, and how each article gets a DOI. The ISSN is kept in the site's configuration, and each DOI on its article. Each value appears across the site as soon as it is recorded; no other code changes are needed.

## Where they go

| | Set in | Then shown in |
|---|---|---|
| ISSN | `journal.issn` in `site/gatsby-site/config.js`, as a string such as `'1234-567X'` | the journal index, after the publisher line under its title, every article's BibTeX, and the Google Scholar and schema.org metadata |
| DOI | the article itself: the **DOI** field of its Prismic blog document, or `doi:` in the front matter of its `index.mdx` (the older articles, in `site/gatsby-site/blog/`). Give it on one language version; the others share it. Write it as `10.XXXXX/3f9a1c2e`; a `https://doi.org/` link works too | the article header as a `https://doi.org/` link, the recommended citation (in place of the page address), the BibTeX, and the Google Scholar and schema.org metadata |

## One-time setup

1. **The Prismic field.** In Prismic, open Custom Types, then Blog. Add a Key Text field to the Main tab with the API ID `doi` and the label `DOI`, and save. It matches `site/gatsby-site/custom_types/blog.json`. The site builds with or without the field, but Prismic articles can't take a DOI until it exists.
2. **The ISSN.** See [the next section](#the-issn-once).
3. **Crossref.** Apply for [membership](https://www.crossref.org/membership/) for the Responsible AI Collaborative. The fee tier depends on its publishing revenue or expenses. Once it is approved, Crossref sends the Collaborative's DOI prefix and the login for Metadata Manager; give these to the editors who register DOIs.
4. **An archive.** Crossref's terms ask members to arrange for a third-party archive to keep their articles, and the journal's about page promises it. CLOCKSS and Portico are examples.

## The ISSN (once)

The US ISSN Center at the Library of Congress assigns ISSNs to serials published in the US, free of charge.

1. Create an account on ISSN Uplink, linked from the [US ISSN Center](https://www.loc.gov/issn/), and apply there. Give the title, "AI Incident Review", and the address, `https://incidentdatabase.ai/journal/`. Apply only once that title is live on incidentdatabase.ai, for two reasons: an online journal can't get an ISSN before it is published, and the ISSN belongs to the title.
2. Once it is assigned, set `journal.issn` in `config.js` and open a pull request to `staging`. After the deploy, check that the journal index shows the ISSN.
3. The ISSN covers the online journal only. A print edition would need its own, and each would then be shown with its medium, such as "ISSN 1234-567X (Online)".
4. A new title needs a new ISSN. Apply at least a month before renaming the journal, and ask Crossref support to change the title and ISSN on its record.

## A DOI for each article

Crossref's Metadata Manager registers journal articles only for a journal with an ISSN, so get the ISSN first.

### 1. Record and publish the article

As for every article, add it to `data/journal-articles.json` with its number, path, type and title; the build warns about articles missing from the record. Then deploy it to incidentdatabase.ai. A DOI must lead to a working page, so register the DOI only once the article is live.

### 2. Make up the DOI

A DOI is the Collaborative's Crossref prefix, a slash, and a suffix. Crossref recommends a short, random suffix that says nothing about the article: no title, date or article number. To generate one:

```bash
node -e "console.log(require('crypto').randomBytes(4).toString('hex'))"
```

A registered DOI can never be changed or deleted. Two articles can't share one; the build warns if they do.

### 3. Register it with Crossref

In [Metadata Manager](https://manage.crossref.org/records), add a journal article to the AI Incident Review:

- **Title:** as on the article.
- **Contributors:** the authors, in the article's order, with ORCID iDs for those who have one.
- **Publication date:** the date the article shows as published.
- **DOI:** from step 2.
- **URL:** the article's page in its original language. That is `https://incidentdatabase.ai`, then its path in the record, then a trailing slash, such as `https://incidentdatabase.ai/journal/the-emergency-was-yesterday/`. Translations share the article's DOI and are not registered separately.
- **License:** `https://creativecommons.org/licenses/by-sa/4.0/`, unless the article says otherwise.
- **Abstract:** the article's summary (recommended).
- **References:** the works the article cites, with their DOIs where they have them. Linking references is a condition of membership.

Submit, and wait for the success message. A deposit usually takes a few minutes; then check that `https://doi.org/<DOI>` opens the article. The [web deposit form](https://apps.crossref.org/webDeposit/) also registers articles; it emails a submission log, which you should check for errors.

### 4. Put the DOI on the article

- **A Prismic article:** enter the DOI in the DOI field of the original-language document, and publish. Publishing starts a build, so no pull request is needed.
- **An MDX article:** add `doi: '10.XXXXX/3f9a1c2e'` to the front matter of its `index.mdx`, and open a pull request to `staging`.

After the build, check that the article header shows the DOI. The build leaves out any DOI that is malformed, that differs between an article's languages, or that two articles share, and its log says which. Because the DOI is registered first, the site never shows one that doesn't resolve yet.

### Later changes

- Updating a record is free. Use **Edit Record** in Metadata Manager, which resubmits the whole record.
- If an article's address changes, keep a redirect from the old address and update the URL at Crossref the same day. Every DOI must keep resolving.

## Articles published before the membership

Register these the same way. Articles 1–22 and 25, from July 2021 to January 2024, are MDX articles, so their DOIs can go in one pull request. From January 2027, Crossref charges nothing to register back-year records; in 2027 that means articles published in 2024 or earlier. Newer articles pay the current-year fee. (These are Crossref's fees as of December 2026.)

## What the membership requires

From Crossref's [membership terms](https://www.crossref.org/membership/terms/):

- Register each DOI before the article is published, or as soon as practicable after.
- Show each DOI as a full `https://doi.org/` link ([display guidelines](https://www.crossref.org/display-guidelines/)). The article header does this.
- Keep every DOI resolving, and correct metadata errors promptly.
- Link the references in each article by their DOIs.
- Make best efforts to have a third-party archive keep the articles (see [One-time setup](#one-time-setup)).
- Pay the annual fee each January, plus the registration fee for each new DOI, billed quarterly.
