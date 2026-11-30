# Feed List Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for
> tracking.

**Goal:** A text box at the top of the sidebar feed list that filters feeds by title as the user types.

**Architecture:** A pure function turns the sidebar's `CategorizedFeeds` plus the filter text into a separate
"visible" `CategorizedFeeds`. The template renders the visible copy. Because folder open/closed state while
filtering lives on the copy, clearing the filter shows the originals again with their state unchanged. The
filter text lives in a service provided by `MainModule`, because `<app-vertical-nav>` is re-created when the
user moves between `/main/feeds` and `/main/feed/:url`.

**Tech Stack:** Angular 21, Clarity 17 (`@clr/angular`), vitest via `@angular/build:unit-test`, yarn.

**Spec:** `docs/superpowers/specs/2026-11-30-feed-list-filter-design.md`

All paths below are relative to `rss-temple-web-app/`. Run all commands in that directory. Setup, once, if not
done: `yarn install`, `cp src/environments/environment.dev.ts src/environments/environment.ts`,
`yarn generate-licenses-file`.

## Global Constraints

- Match: case-insensitive substring of `calculatedTitle`; search text trimmed. Plain substring, never a regex.
- Empty (or whitespace-only) text: the sidebar is exactly as today.
- No backend change, no `config.json` key, no `localStorage`/`sessionStorage`.
- Filter text survives navigation inside `/main`; it resets on a full page reload.
- Always shown regardless of filter: "All", "Favorite Entries", "Add Feed…", "Upload OPML…". Unread counts and
  the "All" total do not change.
- UI copy: input placeholder and `aria-label` `Filter feeds`; clear button `aria-label` `Clear feed filter`;
  empty-result label `No matching feeds`.
- Filtering must not change the saved category state (the original `CategorizedFeeds` objects).
- Done means: `yarn test --no-watch`, `yarn lint`, `yarn lint:templates`, `npx prettier --check .` all pass
  (CI runs all four).
- Commit subjects: short imperative with scope, e.g. `VerticalNav: …`. End each message with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Commit on `feature/feed-list-filter`, never on
  `master`.

## Review Focus

1. A feed added with "Add Feed…" while a filter is active appears only if it matches, and appears once the
   filter is cleared. (Test in Task 2.)
2. User collapses an open folder while filtering, then clears: the folder goes back to its pre-filter state.
   (Test in Task 2.)
3. User opens a feed while filtering, then clears: that feed's folder is open. (Test in Task 2.)
4. Whitespace-only text behaves as no filter (no "No matching feeds", folders not forced open). (Test in
   Task 1.)
5. Titles with regex characters (`C++ Weekly`, `a.b`) match literally. (Test in Task 1.)

---

### Task 1: Filter function

**Files:**

- Create: `src/app/routes/main/libs/feed-filter.lib.ts`
- Create: `src/app/routes/main/libs/feed-filter.lib.spec.ts`
- Modify: `src/app/routes/main/components/shared/vertical-nav/vertical-nav.component.ts` (move the
  `FeedDescriptor` and `CategorizedFeeds` interfaces out, import them from the lib)

**Interfaces:**

- Produces (all exported from `@app/routes/main/libs/feed-filter.lib`):
  - `interface FeedDescriptor { uuid: string; calculatedTitle: string; feedUrl: string; homeUrl: string | null; }`
    (moved unchanged)
  - `interface CategorizedFeeds` (moved unchanged: `noCategory: { isExpanded; feeds }`,
    `category: { name; isExpanded; feeds }[]`)
  - `normalizeFilterText(text: string): string` — trim, then `toLocaleLowerCase()`.
  - `filterCategorizedFeeds(categorizedFeeds: CategorizedFeeds, filterText: string): CategorizedFeeds`
  - `hasAnyFeeds(categorizedFeeds: CategorizedFeeds): boolean` — true if any group (no-category or category)
    has at least one feed.

`filterCategorizedFeeds` contract:

- If `normalizeFilterText(filterText) === ''`, return the **same object** that was passed in.
- Otherwise return a new object. It does not mutate the input. Every group, `noCategory` included, has
  `isExpanded: true`. `category` has the same length and order as the input. Each group's `feeds` keeps only
  feeds whose lower-cased `calculatedTitle` `includes` the normalized text, in input order. A group can end
  with `feeds: []`; the template already hides empty folders.

- [ ] **Step 1: Write the failing tests** in `feed-filter.lib.spec.ts` (style: `src/app/libs/password.lib.spec.ts`).

Fixture helper `makeCategorized()` returns a fresh object each call: category `Tech` (`isExpanded: false`)
with `Alpha News` (uuid `a`) and `Beta Blog` (`b`); category `Lang` (`isExpanded: false`) with `C++ Weekly`
(`cpp`) and `a.b` (`dot`); `noCategory` (`isExpanded: false`) with `Gamma Alpha` (`c`).

```ts
describe("feed-filter.lib", () => {
  it("should normalize filter text", () => {
    expect(normalizeFilterText("  AlPha ")).toBe("alpha");
    expect(normalizeFilterText("   ")).toBe("");
  });

  it("should return the input unchanged for empty or whitespace text", () => {
    const cf = makeCategorized();
    expect(filterCategorizedFeeds(cf, "")).toBe(cf);
    expect(filterCategorizedFeeds(cf, "   ")).toBe(cf);
  });

  it("should match titles case-insensitively by substring", () => {
    const result = filterCategorizedFeeds(makeCategorized(), "ALPHA");
    expect(result.category[0].feeds.map((f) => f.uuid)).toEqual(["a"]);
    expect(result.category[1].feeds).toEqual([]);
    expect(result.noCategory.feeds.map((f) => f.uuid)).toEqual(["c"]);
    expect(
      filterCategorizedFeeds(makeCategorized(), "ta b").category[0].feeds.map(
        (f) => f.uuid,
      ),
    ).toEqual(["b"]);
  });

  it("should match regex characters literally", () => {
    expect(
      filterCategorizedFeeds(makeCategorized(), "c++").category[1].feeds.map(
        (f) => f.uuid,
      ),
    ).toEqual(["cpp"]);
    expect(
      filterCategorizedFeeds(makeCategorized(), "a.b").category[1].feeds.map(
        (f) => f.uuid,
      ),
    ).toEqual(["dot"]);
    expect(hasAnyFeeds(filterCategorizedFeeds(makeCategorized(), "a.c"))).toBe(
      false,
    );
  });

  it("should open every group while filtering", () => {
    const result = filterCategorizedFeeds(makeCategorized(), "alpha");
    expect(result.noCategory.isExpanded).toBe(true);
    expect(result.category.map((c) => c.isExpanded)).toEqual([true, true]);
    expect(result.category.map((c) => c.name)).toEqual(["Tech", "Lang"]);
  });

  it("should not mutate the input", () => {
    const cf = makeCategorized();
    filterCategorizedFeeds(cf, "alpha");
    expect(cf).toEqual(makeCategorized());
  });

  it("should report whether any group has feeds", () => {
    expect(hasAnyFeeds(makeCategorized())).toBe(true);
    expect(hasAnyFeeds(filterCategorizedFeeds(makeCategorized(), "zzz"))).toBe(
      false,
    );
  });
});
```

- [ ] **Step 2: Run, expect FAIL** (module not found)

Run: `yarn test --no-watch --include src/app/routes/main/libs/feed-filter.lib.spec.ts`

- [ ] **Step 3: Implement the lib** per the contract above, and move the two interfaces out of
      `vertical-nav.component.ts` into it (component imports them from `@app/routes/main/libs/feed-filter.lib`).

- [ ] **Step 4: Run, expect PASS**

Run: `yarn test --no-watch --include src/app/routes/main/libs/feed-filter.lib.spec.ts`, then
`yarn test --no-watch` (the existing component spec must still pass).

- [ ] **Step 5: Commit** — `VerticalNav: add feed list filter function`

---

### Task 2: Filter state in the component and service

**Files:**

- Create: `src/app/routes/main/services/feed-list-filter.service.ts`
- Modify: `src/app/routes/main/services/index.ts` (export it)
- Modify: `src/app/routes/main/main.module.ts` (add to `providers`)
- Modify: `src/app/routes/main/components/shared/vertical-nav/vertical-nav.component.ts`
- Modify: `src/app/routes/main/components/shared/vertical-nav/vertical-nav.component.spec.ts`

**Interfaces:**

- Consumes: `CategorizedFeeds`, `filterCategorizedFeeds`, `normalizeFilterText`, `hasAnyFeeds` from Task 1.
- Produces:
  - `@Injectable() class FeedListFilterService { text = ''; }` (no `providedIn`, same pattern as
    `FeedObservableService`).
  - On `VerticalNavComponent`:
    - `visibleFeeds: CategorizedFeeds` — what the template renders.
    - `get filterText(): string` / `set filterText(value: string)` — read/write the service's `text`; the
      setter calls `updateVisibleFeeds()`.
    - `get isFiltering(): boolean` — `normalizeFilterText(this.filterText) !== ''`.
    - `clearFilter(): void` — sets `filterText` to `''`.
    - `isNavCollapsed = false` — bound in Task 3.
    - `hasAnyFeeds = hasAnyFeeds` — exposes the lib function to the template.
    - `private updateVisibleFeeds(): void` — `this.visibleFeeds = filterCategorizedFeeds(this.categorizedFeeds, this.filterText)`.

Call `updateVisibleFeeds()` wherever `categorizedFeeds` is replaced or changed: the `zone.run` blocks in
`refresh()`, in `uploadOPML()`, and in `doFeedAdd()` (after the sort). Initialize `visibleFeeds` to the
initial `categorizedFeeds`. `areCategoriesInUse` keeps reading `categorizedFeeds` (the originals), so the
layout does not switch from folders to a flat list while filtering. Leave the `NavigationEnd` handler as is:
it updates the originals, which is what Review Focus item 3 needs.

- [ ] **Step 1: Update the spec setup and write the failing tests**

Setup changes in `vertical-nav.component.spec.ts`:

- Add `FeedListFilterService` to `providers`.
- Replace `RouterModule.forRoot([])` with `RouterModule.forRoot([{ path: '**', component: StubComponent }])`,
  where `StubComponent` is a standalone `@Component({ template: '' })` declared in the spec.
- Add `feedCounts$: of({})` to the `ReadCounterService` mock (Task 3 needs the list rendered).
- Helper `createWithData()`: mock `UserCategoryService.queryAll` →
  `of({ objects: [{ text: 'Tech', feedUuids: ['a', 'b'] }] })`; override the `SubscribedFeedsFacadeService`
  provider (`TestBed.overrideProvider`) with `feeds$: of([...])` of `Alpha News` (uuid `a`, feedUrl
  `feed-a`), `Beta Blog` (`b`, `feed-b`), `Gamma Alpha` (`c`, `feed-c`), each `homeUrl: null`; create the
  fixture, `detectChanges()`, `await whenStable()`, return the fixture.

Tests (names and assertions):

- `should filter visible feeds by title` — `filterText = 'alpha'` → `visibleFeeds.category[0].feeds` uuids
  `['a']`, `visibleFeeds.noCategory.feeds` uuids `['c']`; `isFiltering` true.
- `should restore folder state when the filter is cleared` — originals' `Tech` `isExpanded` is `false`; set
  `filterText = 'alpha'`; `visibleFeeds.category[0].isExpanded` is `true`; set it to `false` (user collapses
  while filtering); `clearFilter()` → `visibleFeeds` `toBe(categorizedFeeds)`, `Tech` `isExpanded` `false`.
- `should keep a navigated feed's folder open after clearing` — `filterText = 'alpha'`;
  `await router.navigateByUrl('/main/feed/feed-a')`; `clearFilter()` → `categorizedFeeds.category[0].isExpanded`
  is `true`.
- `should apply the filter to a feed added while filtering` — mock `FeedService.get` →
  `of({ uuid: 'd', title: 'Delta', isSubscribed: true, homeUrl: null, isDead: false })`; `filterText = 'alpha'`;
  call `component['doFeedAdd']('feed-d', undefined)` → `'d'` not in `visibleFeeds.noCategory.feeds`;
  `clearFilter()` → `'d'` is in it.
- `should keep the filter text when the sidebar is re-created` — fixture 1 sets `filterText = 'beta'`, then
  `destroy()`; fixture 2 from `createWithData()` → `filterText` is `'beta'` and
  `visibleFeeds.category[0].feeds` uuids `['b']`.

- [ ] **Step 2: Run, expect FAIL**

Run: `yarn test --no-watch --include src/app/routes/main/components/shared/vertical-nav/vertical-nav.component.spec.ts`

- [ ] **Step 3: Implement** the service, provider, export and component members listed in Interfaces.

- [ ] **Step 4: Run, expect PASS** — same command, then `yarn test --no-watch`.

- [ ] **Step 5: Commit** — `VerticalNav: keep feed filter state and visible feeds`

---

### Task 3: Filter box in the sidebar

**Files:**

- Modify: `src/app/routes/main/components/shared/vertical-nav/vertical-nav.component.html`
- Modify: `src/app/routes/main/components/shared/vertical-nav/vertical-nav.component.scss`
- Modify: `src/app/routes/main/components/shared/vertical-nav/vertical-nav.component.ts` (add `FormsModule`
  to `imports`)
- Modify: `src/app/routes/main/components/shared/vertical-nav/vertical-nav.component.spec.ts`

**Interfaces:**

- Consumes from Task 2: `visibleFeeds`, `filterText`, `isFiltering`, `clearFilter()`, `isNavCollapsed`,
  `hasAnyFeeds`.

Template changes:

- `<clr-vertical-nav … [(clrVerticalNavCollapsed)]="isNavCollapsed">`.
- Directly after the "All" link, inside the `@if (feedCounts)` block: `@if (!isNavCollapsed)`, a wrapper
  containing a text input (`type="text"`, `class="clr-input"`, `[(ngModel)]="filterText"`,
  `placeholder="Filter feeds"`, `aria-label="Filter feeds"`, `autocomplete="off"`) and, only when
  `filterText !== ''`, a `button type="button"` with `aria-label="Clear feed filter"`, `(click)="clearFilter()"`
  and a `cds-icon shape="times"`. Do not use `type="search"` (browsers add their own clear button).
- In the three feed loops and the folder loop, read from `visibleFeeds` instead of `categorizedFeeds`
  (`visibleFeeds.category`, `visibleFeeds.noCategory`). Keep `areCategoriesInUse` and the existing "No Feeds"
  condition on `categorizedFeeds`.
- After the lists: `@if (isFiltering && !hasAnyFeeds(visibleFeeds) && hasAnyFeeds(categorizedFeeds))`
  → `<label class="nav-header">No matching feeds</label>`.

Styling: the wrapper fits the sidebar width with the clear button inside it, no horizontal overflow, and
works at phone width. The exact Clarity classes are the builder's call.

- [ ] **Step 1: Write the failing DOM tests** (use `createWithData()` from Task 2):

- `should show the filter box` — `input[aria-label="Filter feeds"]` exists;
  `button[aria-label="Clear feed filter"]` does not.
- `should filter the rendered list as the user types` — set the input's `value` to `'beta'`, dispatch
  `input`, `detectChanges()` → the rendered `.app--feed-title` texts include `Beta Blog` and not
  `Alpha News` or `Gamma Alpha`.
- `should clear the filter with the clear button` — `filterText = 'alpha'`, `detectChanges()`, click
  `button[aria-label="Clear feed filter"]` → `filterText` is `''`.
- `should show "No matching feeds" when nothing matches` — `filterText = 'zzz'`, `detectChanges()` → host
  `textContent` contains `No matching feeds`; with `filterText = '   '` it does not.
- `should hide the filter box when the sidebar is collapsed` — `isNavCollapsed = true`, `detectChanges()` →
  `input[aria-label="Filter feeds"]` is `null`.

- [ ] **Step 2: Run, expect FAIL**

Run: `yarn test --no-watch --include src/app/routes/main/components/shared/vertical-nav/vertical-nav.component.spec.ts`

- [ ] **Step 3: Implement** the template, styles and `FormsModule` import.

- [ ] **Step 4: Run, expect PASS** — same command.

- [ ] **Step 5: Full verification** — all must pass:

```sh
yarn test --no-watch
yarn lint
yarn lint:templates
npx prettier --check .
```

- [ ] **Step 6: Manual check** — `yarn start` against a local backend (see `../AGENTS.md`). Check with and
      without categories, collapse/expand the sidebar, open a feed while filtering then clear, and a phone-width
      window.

- [ ] **Step 7: Commit** — `VerticalNav: add filter box to the feed list`
