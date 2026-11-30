import { describe, expect, it } from 'vitest';

import {
  CategorizedFeeds,
  FeedDescriptor,
  filterCategorizedFeeds,
  hasAnyFeeds,
  normalizeFilterText,
} from './feed-filter.lib';

function makeFeed(uuid: string, calculatedTitle: string): FeedDescriptor {
  return {
    uuid,
    calculatedTitle,
    feedUrl: `feed-${uuid}`,
    homeUrl: null,
  };
}

function makeCategorized(): CategorizedFeeds {
  return {
    noCategory: {
      isExpanded: false,
      feeds: [makeFeed('c', 'Gamma Alpha')],
    },
    category: [
      {
        name: 'Tech',
        isExpanded: false,
        feeds: [makeFeed('a', 'Alpha News'), makeFeed('b', 'Beta Blog')],
      },
      {
        name: 'Lang',
        isExpanded: false,
        feeds: [makeFeed('cpp', 'C++ Weekly'), makeFeed('dot', 'a.b')],
      },
    ],
  };
}

function uuids(feeds: FeedDescriptor[] | undefined) {
  return feeds?.map(f => f.uuid);
}

describe('feed-filter.lib', () => {
  it('should normalize filter text', () => {
    expect(normalizeFilterText('  AlPha ')).toBe('alpha');
    expect(normalizeFilterText('   ')).toBe('');
  });

  it('should return the input unchanged for empty or whitespace text', () => {
    const cf = makeCategorized();
    expect(filterCategorizedFeeds(cf, '')).toBe(cf);
    expect(filterCategorizedFeeds(cf, '   ')).toBe(cf);
  });

  it('should match titles case-insensitively by substring', () => {
    const result = filterCategorizedFeeds(makeCategorized(), 'ALPHA');
    expect(uuids(result.category[0]?.feeds)).toEqual(['a']);
    expect(result.category[1]?.feeds).toEqual([]);
    expect(uuids(result.noCategory.feeds)).toEqual(['c']);
    expect(
      uuids(
        filterCategorizedFeeds(makeCategorized(), 'ta b').category[0]?.feeds,
      ),
    ).toEqual(['b']);
  });

  it('should match regex characters literally', () => {
    expect(
      uuids(
        filterCategorizedFeeds(makeCategorized(), 'c++').category[1]?.feeds,
      ),
    ).toEqual(['cpp']);
    expect(
      uuids(
        filterCategorizedFeeds(makeCategorized(), 'a.b').category[1]?.feeds,
      ),
    ).toEqual(['dot']);
    expect(hasAnyFeeds(filterCategorizedFeeds(makeCategorized(), 'a.c'))).toBe(
      false,
    );
  });

  it('should open every group while filtering', () => {
    const result = filterCategorizedFeeds(makeCategorized(), 'alpha');
    expect(result.noCategory.isExpanded).toBe(true);
    expect(result.category.map(c => c.isExpanded)).toEqual([true, true]);
    expect(result.category.map(c => c.name)).toEqual(['Tech', 'Lang']);
  });

  it('should not mutate the input', () => {
    const cf = makeCategorized();
    filterCategorizedFeeds(cf, 'alpha');
    expect(cf).toEqual(makeCategorized());
  });

  it('should report whether any group has feeds', () => {
    expect(hasAnyFeeds(makeCategorized())).toBe(true);
    expect(hasAnyFeeds(filterCategorizedFeeds(makeCategorized(), 'zzz'))).toBe(
      false,
    );
  });
});
