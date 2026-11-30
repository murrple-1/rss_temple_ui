export interface FeedDescriptor {
  uuid: string;
  calculatedTitle: string;
  feedUrl: string;
  homeUrl: string | null;
}

export interface CategorizedFeeds {
  noCategory: {
    isExpanded: boolean;
    feeds: FeedDescriptor[];
  };
  category: {
    name: string;
    isExpanded: boolean;
    feeds: FeedDescriptor[];
  }[];
}

export function normalizeFilterText(text: string): string {
  return text.trim().toLocaleLowerCase();
}

/**
 * Returns the feeds to show for `filterText`. With no filter, returns `categorizedFeeds` itself. Otherwise
 * returns a new object (the input is not changed) with only matching feeds, and every group open.
 */
export function filterCategorizedFeeds(
  categorizedFeeds: CategorizedFeeds,
  filterText: string,
): CategorizedFeeds {
  const normalizedFilterText = normalizeFilterText(filterText);
  if (normalizedFilterText === '') {
    return categorizedFeeds;
  }

  const filterFeeds = (feeds: FeedDescriptor[]) =>
    feeds.filter(f =>
      f.calculatedTitle.toLocaleLowerCase().includes(normalizedFilterText),
    );

  return {
    noCategory: {
      isExpanded: true,
      feeds: filterFeeds(categorizedFeeds.noCategory.feeds),
    },
    category: categorizedFeeds.category.map(c => ({
      name: c.name,
      isExpanded: true,
      feeds: filterFeeds(c.feeds),
    })),
  };
}

export function hasAnyFeeds(categorizedFeeds: CategorizedFeeds): boolean {
  return (
    categorizedFeeds.noCategory.feeds.length > 0 ||
    categorizedFeeds.category.some(c => c.feeds.length > 0)
  );
}
