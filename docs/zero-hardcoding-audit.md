# Blich Studio zero-hardcoding audit

**Audit date** 30 November 2026, Europe/Prague
**Scope** Sections 23 and 24, public discovery and guest comments
**Checkout** API Gateway `558902d`, CMS `93a42a7`, public website `027b023`, plus the working-tree changes under review. Public website `origin/main` at `16e216c` supplied the games-first visual and approved editorial baseline.
**CMS** The existing Nuxt admin, NestJS API, PostgreSQL and GCS media model
**Environment** Local macOS, Node 24, Bun, production Nuxt and Nest builds, disposable PostgreSQL 17.5 via PGlite for the isolated integration exercise. The exercise used the real API controllers, validation, author-role checks and SQL. HTTP transport and external services were substituted in-process because the workspace sandbox rejects socket binding and Docker socket access.

## Pull request verification

The three review branches were prepared from their respective `origin/main` bases. The public website passed 14 tests, the CMS passed 40 and the API passed 339 with its socket-dependent cases excluded. All three passed type checking and production builds. The isolated CMS and SSR integration script passed again against the review branches. The browser, native PostgreSQL 16 and production checks below remain open.

## Audit disposition

The production rendering paths inspected derive editorial content from the CMS. The local integration exercise demonstrated arbitrary slugs, editorial mutations, unpublishing, failure handling and guest moderation against one built website. Production content migration, deployed URL compatibility and visual browser verification remain open. The release gate stays open until those checks can be completed in the intended environment.

## Initial findings and remediation

Paths below refer to the public website repository unless another service is named.

| Baseline location | Severity | Initial violation and ownership gap | Remediation, CMS owner and evidence | Status |
| --- | --- | --- | --- | --- |
| `app/pages/index.vue`, main baseline lines 23–121 | High | Home hero, supporting copy, CTAs, maker biography and an editorial error fallback were embedded in the template. | Page records supply the copy, actions and media. The empty and outage cases in F and G rendered without the former copy. | PASS |
| `app/pages/about.vue`, main baseline lines 2–64 | High | Studio biography, copy, SEO and a named challenge link lived in the component. | The import moves approved copy and links to the About page record. E verified live page mutation. | PASS |
| `app/pages/blog/index.vue`, main baseline lines 47–72 | High | Workshop introduction and meta description were embedded. Tags stood in for the primary classification. | The Workshop page and SEO are CMS-managed. A verified a category created after the build and its filter, route and count. | PASS |
| `app/pages/projects/index.vue`, main baseline lines 53–74 | High | Games copy and metadata lived in the listing template, with no first-class challenge presentation. | The Games CMS page supplies the introduction. B and C exercised project and challenge groups using arbitrary records. | PASS |
| `app/utils/editorial.ts`, main baseline lines 5 and 22 | High | The website knew the slug of the initial challenge and special-cased its label and selection. | Shared project namespace, reusable templates, publication flags and CMS challenge membership drive render and featured selection. C and E exercised replacement records. | PASS |
| `app/components/Navigation.vue`, main baseline lines 25–42 | High | The studio wordmark contained embedded branding copy. | The wordmark reads name and optional logo from settings. E verified changed branding across public rendering. | PASS |
| `app/components/Footer.vue`, main baseline lines 8–36 | High | Footer editorial copy, studio name and social destinations were literals. The local branch also contained social URLs. | Footer copy and links come from site settings. E verified changed settings and removal of the earlier link. | PASS |
| `app/pages/contact.vue` and `app/data/studio-contact.ts`, main baseline contact page and data module lines 8–18 | High | The studio's contact and social destinations were maintained independently of the CMS. | The contact page and settings provide content and destinations. E verified changed settings on the Contact page. | PASS |
| `app/composables/useEditorialSeo.ts`, lines 14–19, and `nuxt.config.ts`, main baseline lines 17–31 | Medium | Static studio site titles, page descriptions and social preview image were maintained by source code. | CMS entity fields and site settings supply titles, descriptions, images and overrides. E verified a CMS title mutation in the head. | PASS |
| `server/utils/discovery.ts`, main baseline lines 48–53 and 83–93 | High | RSS included an embedded studio title and description. Sitemap static pages did not check publishing. | The anonymous catalog drives RSS and eligible sitemap URLs. A, H and G verified inclusion, removal and the outage path. | PASS |
| `app/pages/{play,sound,motion,party}.vue` and `app/components/ChannelProjectList.vue`, checked-out branch | High | Channel pages embedded promotional copy and treated the public project hierarchy as frontend-owned. | Retired channel renderers were replaced by technical redirects into the CMS-backed Games and Contact routes. | PASS |
| API Gateway article and project DTOs, services, and migrations through 011 | High | An article could only link one project. Categories, series, challenge membership, separate lifecycle, builds and structured page content were missing. | Editorial schemas and references extend the existing database. A–E, H and I exercise the new data paths. Existing primary project references remain compatible. | PASS |
| API Gateway migration 002 likes triggers and follow-up migration 009 | High | A fresh PostgreSQL schema could not replay the checked-in trigger chain. | Corrected the event-specific triggers and made 009 replay safe. The isolated verification applied the complete chain through 013. | PASS |

## Content provenance

Published reads use `PublicContentController` and do not forward private credentials. Catalog records are projected from one database query. The server and website do not cache editorial HTTP responses. The next request or navigation loads new data. Missing optional fields omit their sections. CMS errors produce a technical response with no substitute editorial data.

| Surface | CMS record and fields | Retrieval, transform and rendering |
| --- | --- | --- |
| Home hero and About | Published page records, title, introduction, sections, media, actions and SEO | Catalog → `useEditorialPage` → `EditorialIntro` and `EditorialBody` |
| Home featured content | Published projects, challenges and articles with the featured flag | Catalog → generic publication-date ordering and featured selection → reusable cards |
| Workshop listing and filtering | Published articles, category references, tags, dates and featured flag | Catalog → URL parameters and CMS display order → cards and filter controls |
| Article detail | Published article fields, references, author display name and Markdown | Catalog plus anonymous article detail → sanitized rendering and related links |
| Related articles | Published article series, CMS relationship graph, tag references and primary category | Catalog → generic ranking → deduplicated cards |
| Series and categories | Published articles, category records, and published series with eligible articles | Catalog → membership, ordered article list and derived counts → taxonomy detail |
| Games listing and game details | Published projects, type, lifecycle, media, technologies, objectives, dates and release links | Catalog plus scoped anonymous project detail → generic type sections and permalink template |
| Challenge and progress | Published challenge target and ordered membership on published games | Catalog → count games with Released lifecycle → count and capped progress bar |
| Builds | Published builds on a published parent with version, platform, playable/download links and notes | Project detail projection → optional build section |
| Footer, contact and navigation branding | Site settings name, logo, tagline, email, links and footer copy | Catalog → branding, footer and Contact page |
| SEO | Per-record SEO, CMS default SEO and published title/excerpt/intro | Page records and settings → head metadata and sitemap eligibility |
| RSS | Published articles and Workshop or site SEO metadata | Catalog → XML serialization and stable article slug GUIDs |
| Sitemap | Eligible published pages, articles, projects, categories and series | Catalog → dynamic routes, canonical URL construction and no-index filtering |

## Analysis and commands

- Compared local histories, the games-first main baseline, route trees, API DTOs, migrations, auth, CMS forms, asset usage and runtime configuration.
- Ran `rg -n -i 'Pong|20 games challenge|20-games-challenge|engineering-craft|inside-games|modern-cpp|field-notes|studio-notes|game-design|art-and-sound|Small games|Blich Studio|@blichstudio|github.com/Blich' app server nuxt.config.ts` in the website. Reviewed route files, source imports, public asset references and the built route tree.
- Ran `git diff --check` in the API, CMS and public website repositories.
- Ran API lint, type checking, tests and a production build. Ran both Nuxt type checks, tests and production builds. Ran ESLint on the new CMS component and views. The public website has no standalone lint command, so the structural tests and Nuxt checks serve as its code gates.
- Ran the complete migration chain and separate content import rehearsal in isolated PostgreSQL. Ran tests with real CMS API writes and the same built Nuxt renderer through the repository's `scripts/verify-editorial-independence.cjs`.

## Permitted exceptions

- The project type, lifecycle values, build platforms, page slot identifiers, technical navigation labels and progress bar maximum are application rules. They describe rendering and validation.
- The preferred site origin, public filenames for generic interface icons, canonical path construction and RSS markup are technical configuration. Legacy channel and UUID redirects preserve URL compatibility.
- The separate data import contains the approved initial taxonomy and studio copy, plus optional factual project drafts. It is never imported by the public application. Test fixture titles and slugs are confined to tests and the independent verification script.
- Historical public image files remain available for any existing CMS content that references their URLs. Public templates contain no source-code association from a specific editorial entry to these files.

## Remaining implementation and verification work

| Location | Status | Impact and remediation |
| --- | --- | --- |
| Existing production article and project records | BLOCKED | No verified production content snapshot was accessible. Existing published articles remain visible during migration, including uncategorized legacy records. Review titles and bodies in the target CMS, assign one primary category, and verify dates, URLs, media and existing project relationships before release. |
| Initial content import and project URLs | BLOCKED | The import was rehearsed on disposable data. Verify the production challenge's current status and initial Pong entry, then run the reviewed import against the intended database with approval. Missing initial entries are drafts until editorial approval. |
| Native PostgreSQL 16, Docker and browser | BLOCKED | The sandbox rejected native shared memory startup, TCP/Unix listener binds and the Docker socket. Run the existing auth HTTP suite, target-schema migration verification, a full browser CMS authoring smoke test, and desktop/mobile visual and keyboard checks in an accessible environment. |
| Article rendering enhancements | NOT VERIFIED | Current sanitized Markdown covers headings, lists, tables, links, images and horizontally scrollable code blocks. Mermaid rendering and additional syntax highlighting have not been independently demonstrated. |
| Static analysis coverage | PASS | Source/import checks and arbitrary-content tests prevent common regressions. Independent source review remains necessary to detect every possible inline string or editorial assumption. |

No confirmed editorial hardcoding remains in the reviewed production rendering paths. The unresolved items above keep the release gate open.

## Section 24.4 final checklist

Findings apply to this working copy and isolated environment. The reason is stated where a check cannot be verified or does not apply.

### A. Editorial content

| Item | Status |
| --- | --- |
| No hardcoded article titles. | PASS |
| No hardcoded article descriptions. | PASS |
| No hardcoded article bodies. | PASS |
| No hardcoded article excerpts. | PASS |
| No hardcoded article publication dates. | PASS |
| No hardcoded article reading-time values. | PASS |
| No hardcoded article cover images. | PASS |
| No hardcoded article author information. | PASS |
| No hardcoded article SEO metadata. | PASS |
| No frontend-maintained article registry. | PASS |
| No local Markdown collection used as a production content source. | PASS |
| No static JSON or YAML files used as a production editorial content source. | PASS |
| No embedded editorial content inside reusable UI components. | PASS |

### B. Projects and games

| Item | Status |
| --- | --- |
| No hardcoded project names. | PASS |
| No hardcoded project descriptions. | PASS |
| No hardcoded project slugs. | PASS |
| No hardcoded project technology stacks. | PASS |
| No hardcoded project learning objectives. | PASS |
| No hardcoded project lifecycle information. | PASS |
| No hardcoded project release dates. | PASS |
| No hardcoded project repository URLs. | PASS |
| No hardcoded playable game URLs. | PASS |
| No hardcoded game download URLs. | PASS |
| No hardcoded project screenshot collections. | PASS |
| No frontend-maintained project registry. | PASS |
| No game-specific page components containing editorial content. | PASS |
| No game-specific route files. | PASS |
| No special-case logic for Pong. | PASS |
| All valid games render through reusable project templates. | PASS |

### C. Challenges

| Item | Status |
| --- | --- |
| No hardcoded challenge names. | PASS |
| No hardcoded challenge descriptions. | PASS |
| No hardcoded challenge slugs. | PASS |
| No hardcoded challenge objectives. | PASS |
| No hardcoded challenge targets. | PASS |
| No hardcoded challenge membership. | PASS |
| No hardcoded challenge game ordering. | PASS |
| No hardcoded challenge completion counts. | PASS |
| No hardcoded challenge progress percentages. | PASS |
| No special-case logic for the 20 Games Challenge. | PASS |
| No assumptions about the number of games in a challenge. | PASS |
| No assumptions about the number of challenges. | PASS |
| All valid challenges render through reusable challenge templates. | PASS |

### D. Taxonomy and editorial series

| Item | Status |
| --- | --- |
| No hardcoded category arrays. | PASS |
| No hardcoded category labels. | PASS |
| No hardcoded category descriptions. | PASS |
| No hardcoded category display ordering. | PASS |
| No closed TypeScript union representing editorial categories. | PASS |
| No category slug allowlists. | PASS |
| No category-specific rendering branches. | PASS |
| No hardcoded tags. | PASS |
| No frontend-maintained tag dictionary. | PASS |
| No hardcoded editorial series definitions. | PASS |
| No hardcoded editorial series descriptions. | PASS |
| No hardcoded editorial series ordering. | PASS |
| No assumptions about the number of categories. | PASS |
| No assumptions about the number of editorial series. | PASS |
| New CMS categories automatically become available to applicable filters. | PASS |
| New CMS series automatically become discoverable when eligible. | PASS |

### E. Relationships

| Item | Status |
| --- | --- |
| No hardcoded article-to-project relationships. | PASS |
| No hardcoded article-to-challenge relationships. | PASS |
| No hardcoded article-to-series relationships. | PASS |
| No hardcoded project-to-challenge relationships. | PASS |
| No hardcoded related article lists. | PASS |
| No hardcoded previous or next article links. | PASS |
| No hardcoded project development journals. | PASS |
| No duplicated relationship registries. | PASS |
| No frontend-maintained relationship mapping tables. | PASS |
| No production CMS record IDs embedded in components. | PASS |
| All editorial relationships originate from CMS references. | PASS |
| Inverse relationships are derived from canonical CMS relationships. | PASS |
| Relationship queries exclude unpublished content. | PASS |

### F. Homepage and studio pages

| Item | Status |
| --- | --- |
| Homepage hero editorial copy is CMS-managed. | PASS |
| Homepage supporting descriptions are CMS-managed. | PASS |
| Homepage editorial calls to action are CMS-managed. | PASS |
| Homepage editorial images are CMS-managed. | PASS |
| Homepage featured article selection is CMS-managed. | PASS |
| Homepage featured project selection is CMS-managed. | PASS |
| Homepage featured challenge selection is CMS-managed. | PASS |
| About page biography is CMS-managed. | PASS |
| About page studio description is CMS-managed. | PASS |
| Games page introduction is CMS-managed. | PASS |
| Workshop page introduction is CMS-managed. | PASS |
| Editorial section headings are CMS-managed. | PASS |
| Contact information is CMS-managed. | PASS |
| Social links are CMS-managed. | PASS |
| Studio tagline is CMS-managed. | PASS |
| Studio branding copy is CMS-managed. | PASS |
| Footer editorial content is CMS-managed. | PASS |
| No duplicate copy exists independently in the CMS and frontend. | PASS |

### G. Routing

| Item | Status |
| --- | --- |
| No content-specific article route files. | PASS |
| No content-specific project route files. | PASS |
| No content-specific challenge route files. | PASS |
| No content-specific category route files. | PASS |
| No content-specific series route files. | PASS |
| No static production slug registries. | PASS |
| No hardcoded lists of valid editorial URLs. | PASS |
| No content-specific route rendering conditions. | PASS |
| Dynamic route parameters resolve CMS entities. | PASS |
| Static route generation, where applicable, retrieves eligible entries from the CMS. | NOT APPLICABLE — the deployed target uses request-time Nuxt SSR. |
| Newly published content becomes accessible without source code changes. | PASS |
| Unknown slugs receive appropriate not-found behavior. | PASS |
| Unpublished entries do not resolve through public routes. | PASS |
| Removed entries receive appropriate not-found behavior. | PASS |
| Existing URL compatibility is preserved. | BLOCKED — retained route shapes and redirects were inspected. Deployed baseline comparison requires target CMS access. |

### H. SEO, RSS and sitemap

| Item | Status |
| --- | --- |
| No hardcoded article SEO titles. | PASS |
| No hardcoded project SEO titles. | PASS |
| No hardcoded challenge SEO descriptions. | PASS |
| No hardcoded taxonomy SEO metadata. | PASS |
| No hardcoded editorial Open Graph images. | PASS |
| No hardcoded editorial canonical URLs. | PASS |
| No hardcoded RSS article entries. | PASS |
| No hardcoded sitemap editorial entries. | PASS |
| Default editorial SEO metadata originates from CMS site settings. | PASS |
| Metadata generation uses the same CMS entities as page rendering. | PASS |
| RSS entries originate from published CMS articles. | PASS |
| Sitemap entries originate from eligible published CMS content. | PASS |
| Unpublished content is excluded from all public discovery surfaces. | PASS |

### I. Derived content and statistics

| Item | Status |
| --- | --- |
| No manually maintained completed-game counts. | PASS |
| No manually maintained challenge progress percentages. | PASS |
| No manually maintained article counts. | PASS |
| No manually maintained series article counts. | PASS |
| No manually maintained category article counts. | PASS |
| No manually maintained related project counts. | PASS |
| No manually maintained project release counts. | PASS |
| No duplicated aggregate values maintained as editorial truth. | PASS |
| Challenge targets originate from CMS records. | PASS |
| Completion statistics derive from associated project lifecycle data. | PASS |
| Public statistics exclude unpublished entities. | PASS |
| Derived values update when underlying CMS records change. | PASS |
| Missing values and empty collections are handled gracefully. | PASS |

### J. Media

| Item | Status |
| --- | --- |
| No editorial image mapping objects in frontend code. | PASS |
| No hardcoded project-to-image associations. | PASS |
| No hardcoded article-to-image associations. | PASS |
| No hardcoded challenge cover images. | PASS |
| No hardcoded editorial image captions. | PASS |
| No hardcoded editorial image alternative text. | PASS |
| No embedded game screenshot galleries. | PASS |
| Editorial media references originate from the CMS. | PASS |
| Media captions and alternative text are editable through the CMS. | PASS |
| Missing media does not trigger content-specific fallback assets. | PASS |

### K. Publication and caching

| Item | Status |
| --- | --- |
| No manually maintained list of published articles. | PASS |
| No manually maintained list of published games. | PASS |
| No hardcoded draft exclusions. | PASS |
| No hardcoded publication dates used to determine visibility. | PASS |
| No record-specific cache invalidation rules. | PASS |
| Public queries consistently enforce CMS publication state. | PASS |
| Preview queries are isolated from public queries. | PASS |
| CMS publication changes update affected content surfaces. | PASS |
| Unpublishing content removes it according to the documented caching strategy. | PASS |
| Cache invalidation supports arbitrary CMS entities. | PASS |
| Public cached content is derived from the CMS. | NOT APPLICABLE — application and HTTP editorial response caching are disabled. |
| Preview content cannot leak into public caches. | PASS |
| CMS failures do not activate embedded editorial content. | PASS |

### L. Data-access layer and configuration

| Item | Status |
| --- | --- |
| No production editorial data embedded in query helpers. | PASS |
| No production editorial data embedded in server-side services. | PASS |
| No production editorial data embedded in API handlers. | PASS |
| No hardcoded content identifiers used as query filters. | PASS |
| No editorial arrays disguised as technical configuration. | PASS |
| No editorial content embedded in environment variables. | PASS |
| No runtime imports from migration seed datasets. | PASS |
| No runtime imports from test fixtures. | PASS |
| No production mock content providers. | PASS |
| No content-specific adapter behavior. | PASS |
| All production editorial data-access paths originate from the CMS or its derived caches. | PASS |

## Section 24.9 dynamic verification

| Test | Status | Reproducible evidence |
| --- | --- | --- |
| A — Unknown category | PASS | Create a randomly suffixed category and a draft article through the authenticated API. Publish it. Verify the Workshop filter, category detail, counts, article detail, RSS and sitemap. |
| B — Arbitrary game | PASS | Create a game after building the site. Add Rust and Bevy, an objective and screenshots. Verify both public listing and detail. Inspect another game with no media. |
| C — Arbitrary challenge | PASS | Create new challenges with targets 7 and 3. Add ordered games, including a draft marked Released. Verify initial completion, ordering, uniqueness across the project/challenge slug namespace and updated counts when a published game is released. |
| D — Arbitrary series | PASS | Create a randomly suffixed series, attach two ordered drafts and publish them one at a time. Verify exclusion of the empty series and drafts, counts, ordering and previous/next navigation. |
| E — Editorial mutation | PASS | Change project and article titles, category label, series description, target, homepage and About copy, settings name, social URL, contact address, featured records and SEO. Re-fetch the same built website and verify the updated values. |
| F — Empty dataset | PASS | Start with migrated schema and no content. Verify technical empty states and empty-series not-found behavior. Check for absence of embedded promotional copy or featured records. |
| G — CMS failure | PASS | Force CMS transport failure. Verify technical 503 responses for the homepage and RSS, without previous content, embedded content or internal error details. |
| H — Content removal | PASS | Unpublish an article, game, challenge and series. Verify affected detail routes, public lists, challenge count, journals, RSS and sitemap update. |
| I — Content cardinality | NOT VERIFIED — browser layout | SSR assertions passed for no, one and several related articles, optional and multiple screenshots, optional and multiple builds, a draft build, no-game and over-target challenges, multiple challenges and multiple featured candidates. Desktop and mobile layout behavior needs a browser check. |
| Guest comment flow | PASS | Submit Name, Email and Comment without credentials. Verify pending queue, approval, validation of an invalid email, public output and absence of the guest's email in rendered output. |

### Reproduce the isolated API and SSR evidence

Build the sibling API and website repositories. Install `@electric-sql/pglite@0.4.3` in a temporary directory, separately from application dependencies. With the multi-repository checkout as your current directory, run the following, adjusting the temporary package path as needed. The HTTP injector defaults to the existing JWKS workspace's `light-my-request` dependency.

```sh
(cd api-gateway && bun run build)
(cd nuxt-website && bun run build)
EDITORIAL_AUDIT_PGLITE=/tmp/blich-audit/node_modules/@electric-sql/pglite/dist/index.js \
EDITORIAL_AUDIT_PGCRYPTO=/tmp/blich-audit/node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js \
node nuxt-website/scripts/verify-editorial-independence.cjs "$PWD"
```

The script uses a disposable, in-memory database, a locally generated test signing key and new slugs on each run. Its public requests reach the production Nitro renderer and actual API controllers. The script has no production connection. It verifies a synthetic preexisting publication’s slug, body, date and project relationship survive the schema upgrade. It also checks the import transaction's rollback, rerun safety and preservation of draft status. For target-environment verification, use the same operations through an isolated CMS and published SSR server. Check rendering at desktop and mobile widths, keyboard navigation, category filters and the three-field guest form.

## Engineering check results

| Check | Result |
| --- | --- |
| Public site type check, tests and production build | PASS — 14 tests |
| CMS type check, tests and production build | PASS — 29 tests |
| ESLint on new CMS views and component | PASS |
| API lint, type check, tests without socket-dependent suite, and production build | PASS — 295 tests |
| Existing API auth HTTP suite and native PostgreSQL visibility integration | BLOCKED — loopback and Unix listener operations denied. Nine auth HTTP cases and 21 native database cases could not run in this sandbox. The separate in-process integration exercised real signed JWT reads and writes. |
| Structural source and runtime import checks | PASS |
| Native PostgreSQL 16 target and production content migration | BLOCKED — Docker socket access denied. Production state was neither mutated nor deployed. |

## Section 24.15 final criteria

| Acceptance condition | Status |
| --- | --- |
| The initial repository audit has been completed. | PASS in the audited working copy |
| Existing hardcoded editorial content has been identified. | PASS in the audited working copy |
| Confirmed editorial hardcoding has been removed. | PASS in the audited working copy |
| The final repository audit has been completed. | PASS in the audited working copy |
| Production editorial data has traceable CMS provenance. | PASS in the audited working copy |
| Production rendering is independent of migration and fixture datasets. | PASS in the audited working copy |
| Arbitrary new categories render correctly. | PASS in the audited working copy |
| Arbitrary new articles render correctly. | PASS in the audited working copy |
| Arbitrary new games render correctly. | PASS in the audited working copy |
| Arbitrary new challenges render correctly. | PASS in the audited working copy |
| Arbitrary new editorial series render correctly. | PASS in the audited working copy |
| Editorial relationships are CMS-managed. | PASS in the audited working copy |
| Derived statistics are calculated from CMS data. | PASS in the audited working copy |
| CMS content mutations propagate correctly. | PASS in the audited working copy |
| Content removal propagates correctly. | PASS in the audited working copy |
| Empty content collections are handled gracefully. | PASS in the audited working copy |
| CMS failures do not activate embedded editorial datasets. | PASS in the audited working copy |
| Appropriate automated regression safeguards exist. | PASS in the audited working copy |
| Architectural documentation has been updated. | PASS in the audited working copy |
| Agent instructions include the CMS ownership constraint where applicable. | PASS in the audited working copy |
| The zero-hardcoding audit report is available. | PASS in the audited working copy |
| No confirmed editorial hardcoding defects remain. | PASS in the audited working copy |
