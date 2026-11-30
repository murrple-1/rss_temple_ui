# Feed list filter — design

Date: 2026-11-30. Size: small change. App: `rss-temple-web-app`.

## Intent

The feed list in the left sidebar (`VerticalNavComponent`) can get very long. A text box at the top of the
list filters the subscribed feeds by name as the user types, so they can find a feed fast.

## Goals

- A search box under the "All" link. It filters on each keystroke, with no submit and no delay.
- Match: case-insensitive substring of the feed title as shown (`calculatedTitle`). Leading and trailing
  spaces in the search text are ignored.
- A clear (×) button empties the box.
- Works for both the flat list (no categories in use) and the category folders.

## Behaviour

- **Empty box:** the list is the same as today.
- **Flat list:** show only the matching feeds.
- **Folders:** in each folder ("No Category" included), show only matching feeds. Hide a folder that has no
  matching feeds. While the box has text, open every folder that is shown.
- **Clearing the box:** put each folder's open/closed state back to what it was before filtering started.
  Navigating to a feed while filtering still marks that feed's folder as open (current behaviour), and that
  survives the clear.
- **No matches:** show "No matching feeds" where the list would be.
- **Always shown:** "All", "Favorite Entries", "Add Feed…", "Upload OPML…". Unread counts do not change.
- **Collapsed sidebar** (icon-only mode): hide the search box.
- **Lifetime:** the text stays while the user moves between pages inside `/main`. It resets on a full page
  reload. No local storage.

## Non-goals

- Matching category names (see Later).
- Fuzzy matching, highlighting the matched text, keyboard shortcuts to focus the box.
- Any backend or `config.json` change. All subscribed feeds are already in the browser.

## Anti-goals

- Filtering must not change which feed is active, the unread counts, or the saved category state.
- The box must not push the sidebar wider or break the phone layout.

## Approaches

1. **One pure filter function (chosen).** A function takes the categorized feeds and the search text and
   returns what to show. The template renders its result. Easy to unit test, and category matching later is
   one extra rule in the same function.
2. **Filter in the template** with `@if` per feed. Least code, but the logic is spread across three `@for`
   blocks, hard to test, and the folder open/restore state still needs component code.
3. **Server-side search** via the feed query API. Not needed: the data is already loaded, and it would add
   latency to every keystroke.

## Later: category matching

If users ask for it: a folder whose name matches keeps all of its feeds, and that folder opens (decided
2026-11-30). This is an extra rule in the filter function. The UI does not change.

## Left to the builder

- Exact Clarity markup and styling for the box and clear button, within the sidebar width.
- Where the filter function lives (component static method or a small lib file), and how the saved
  open/closed state is stored.
- Tests: the filter function (flat, folders, no match, whitespace, case), and the component's folder
  open/restore behaviour.
