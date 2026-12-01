import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { Router, RouterModule } from '@angular/router';
import { ClarityModule } from '@clr/angular';
import { defer, of } from 'rxjs';
import {
  type MockedObject,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { OPMLModalComponent } from '@app/routes/main/components/shared/vertical-nav/opml-modal/opml-modal.component';
import { SubscribeModalComponent } from '@app/routes/main/components/shared/vertical-nav/subscribe-modal/subscribe-modal.component';
import { FeedDescriptor } from '@app/routes/main/libs/feed-filter.lib';
import {
  FeedListFilterService,
  FeedObservableService,
  ReadCounterService,
  SubscribedFeedsFacadeService,
  UserCategoryObservableService,
} from '@app/routes/main/services';
import { AppAlertsService } from '@app/services';
import {
  FeedService,
  OPMLService,
  ProgressService,
  UserCategoryService,
} from '@app/services/data';

import { VerticalNavComponent } from './vertical-nav.component';

@Component({ template: '' })
class StubComponent {}

function feed(uuid: string, calculatedTitle: string) {
  return {
    uuid,
    calculatedTitle,
    feedUrl: `feed-${uuid}`,
    homeUrl: null,
  };
}

function uuids(feeds: FeedDescriptor[] | undefined) {
  return feeds?.map(f => f.uuid);
}

// Types into the filter box like a user. (Setting `filterText` directly does not mark the view dirty, which the
// zoneless test runner needs before it re-renders.)
async function typeFilter(
  fixture: ComponentFixture<VerticalNavComponent>,
  text: string,
) {
  const input = (fixture.nativeElement as HTMLElement).querySelector(
    'input[aria-label="Filter feeds"]',
  );
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('filter input not found');
  }
  input.value = text;
  input.dispatchEvent(new Event('input'));
  fixture.detectChanges();
  await fixture.whenStable();
}

async function createWithData() {
  const fixture = TestBed.createComponent(VerticalNavComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

describe('VerticalNavComponent', () => {
  let subscribedFeeds: ReturnType<typeof feed>[];

  beforeEach(async () => {
    subscribedFeeds = [
      feed('a', 'Alpha News'),
      feed('b', 'Beta Blog'),
      feed('c', 'Gamma Alpha'),
    ];

    await TestBed.configureTestingModule({
      imports: [
        FormsModule,
        // TODO should be replacable when Clarity v18\+ is released/used
        BrowserAnimationsModule,
        ClarityModule,
        RouterModule.forRoot([{ path: '**', component: StubComponent }]),
        VerticalNavComponent,
        SubscribeModalComponent,
        OPMLModalComponent,
      ],
      providers: [
        FeedObservableService,
        UserCategoryObservableService,
        FeedListFilterService,
        {
          provide: ReadCounterService,
          useValue: {
            readAll: vi.fn().mockName('ReadCounterService.readAll'),
            feedCounts$: of({}),
          },
        },
        {
          provide: FeedService,
          useValue: {
            queryAll: vi.fn().mockName('FeedService.queryAll'),
            get: vi.fn().mockName('FeedService.get'),
            subscribe: vi.fn().mockName('FeedService.subscribe'),
          },
        },
        {
          provide: UserCategoryService,
          useValue: {
            queryAll: vi
              .fn()
              .mockName('UserCategoryService.queryAll')
              .mockReturnValue(
                of({
                  objects: [{ text: 'Tech', feedUuids: ['a', 'b'] }],
                }),
              ),
          },
        },
        {
          provide: OPMLService,
          useValue: {
            upload: vi.fn().mockName('OPMLService.upload'),
          },
        },
        {
          provide: ProgressService,
          useValue: {
            checkProgress: vi.fn().mockName('ProgressService.checkProgress'),
          },
        },
        {
          provide: SubscribedFeedsFacadeService,
          useValue: {
            feeds$: defer(() => of(subscribedFeeds)),
            invalidate: vi
              .fn()
              .mockName('SubscribedFeedsFacadeService.invalidate'),
          },
        },
      ],
    }).compileComponents();
  });

  it('should create the component', async () => {
    const componentFixture = await createWithData();
    expect(componentFixture.componentInstance).toBeTruthy();
  });

  it('should filter visible feeds by title', async () => {
    const component = (await createWithData()).componentInstance;

    component.filterText = 'alpha';

    expect(component.isFiltering).toBe(true);
    expect(uuids(component.visibleFeeds.category[0]?.feeds)).toEqual(['a']);
    expect(uuids(component.visibleFeeds.noCategory.feeds)).toEqual(['c']);
  });

  it('should restore folder state when the filter is cleared', async () => {
    const component = (await createWithData()).componentInstance;
    expect(component.categorizedFeeds.category[0]?.isExpanded).toBe(false);

    component.filterText = 'alpha';
    const visibleTech = component.visibleFeeds.category[0];
    expect(visibleTech?.isExpanded).toBe(true);
    // the user collapses the folder while filtering
    if (visibleTech !== undefined) {
      visibleTech.isExpanded = false;
    }

    component.clearFilter();

    expect(component.visibleFeeds).toBe(component.categorizedFeeds);
    expect(component.categorizedFeeds.category[0]?.isExpanded).toBe(false);
  });

  it("should keep a navigated feed's folder open after clearing", async () => {
    const fixture = await createWithData();
    const component = fixture.componentInstance;

    component.filterText = 'alpha';
    await TestBed.inject(Router).navigateByUrl('/main/feed/feed-a');
    await fixture.whenStable();
    component.clearFilter();

    expect(component.categorizedFeeds.category[0]?.isExpanded).toBe(true);
  });

  it('should apply the filter to a feed added while filtering', async () => {
    const fixture = await createWithData();
    const component = fixture.componentInstance;
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.filterText = 'alpha';
    component['feedSubscribed']({
      feed: feed('d', 'Delta'),
      alreadySubscribed: false,
    });
    await fixture.whenStable();

    expect(uuids(component.visibleFeeds.noCategory.feeds)).not.toContain('d');

    component.clearFilter();

    expect(uuids(component.visibleFeeds.noCategory.feeds)).toContain('d');
  });

  it('should confirm a new subscription and open the feed', async () => {
    const fixture = await createWithData();
    const component = fixture.componentInstance;
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    const alerts: string[] = [];
    TestBed.inject(AppAlertsService).appAlertDescriptor$.subscribe(a =>
      alerts.push(a.text),
    );

    component['feedSubscribed']({
      feed: feed('d', 'Delta'),
      alreadySubscribed: false,
    });

    expect(uuids(component.categorizedFeeds.noCategory.feeds)).toContain('d');
    expect(alerts).toEqual(['Subscribed to “Delta”.']);
    expect(navigate).toHaveBeenCalledWith(['/main/feed', 'feed-d']);
  });

  it('should open an already-subscribed feed without a toast', async () => {
    const fixture = await createWithData();
    const component = fixture.componentInstance;
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    const alerts: string[] = [];
    TestBed.inject(AppAlertsService).appAlertDescriptor$.subscribe(a =>
      alerts.push(a.text),
    );

    component['feedSubscribed']({
      feed: feed('a', 'Alpha News'),
      alreadySubscribed: true,
    });

    expect(alerts).toEqual([]);
    expect(
      component.categorizedFeeds.noCategory.feeds.filter(f => f.uuid === 'a'),
    ).toEqual([]);
    expect(navigate).toHaveBeenCalledWith(['/main/feed', 'feed-a']);
  });

  it('should refresh and report an OPML import that finished in the background', async () => {
    const fixture = await createWithData();
    const component = fixture.componentInstance;
    const alerts: { text: string; type: string }[] = [];
    TestBed.inject(AppAlertsService).appAlertDescriptor$.subscribe(a =>
      alerts.push({ text: a.text, type: a.type }),
    );
    let feedsChangedCount = 0;
    TestBed.inject(FeedObservableService).feedsChanged.subscribe(
      () => feedsChangedCount++,
    );

    component['opmlImportFinished']({
      addedCount: 2,
      failedFeeds: [{ feedUrl: 'http://example.com/rss', title: null }],
      shownInModal: false,
    });

    expect(feedsChangedCount).toBe(1);
    expect(alerts).toEqual([
      {
        text: 'OPML import finished. Subscribed to 2 new feeds. 1 feed could not be loaded: http://example.com/rss.',
        type: 'warning',
      },
    ]);
  });

  it('should not toast an OPML import whose result the modal shows', async () => {
    const fixture = await createWithData();
    const component = fixture.componentInstance;
    const alerts: string[] = [];
    TestBed.inject(AppAlertsService).appAlertDescriptor$.subscribe(a =>
      alerts.push(a.text),
    );

    component['opmlImportFinished']({
      addedCount: 0,
      failedFeeds: [{ feedUrl: 'http://example.com/rss', title: 'Example' }],
      shownInModal: true,
    });

    expect(alerts).toEqual([]);
  });

  it('should drop a feed after it is unsubscribed elsewhere', async () => {
    const fixture = await createWithData();
    const component = fixture.componentInstance;
    const mockFacade = TestBed.inject(
      SubscribedFeedsFacadeService,
    ) as MockedObject<SubscribedFeedsFacadeService>;

    subscribedFeeds = subscribedFeeds.filter(f => f.uuid !== 'a');
    TestBed.inject(FeedObservableService).feedsChanged.next();
    await fixture.whenStable();

    expect(mockFacade.invalidate).toHaveBeenCalled();
    expect(uuids(component.categorizedFeeds.category[0]?.feeds)).toEqual(['b']);
  });

  it('should put a re-subscribed feed back in its folder', async () => {
    subscribedFeeds = subscribedFeeds.filter(f => f.uuid !== 'a');
    const fixture = await createWithData();
    const component = fixture.componentInstance;
    expect(uuids(component.categorizedFeeds.category[0]?.feeds)).toEqual(['b']);

    subscribedFeeds = [feed('a', 'Alpha News'), ...subscribedFeeds];
    TestBed.inject(FeedObservableService).feedsChanged.next();
    await fixture.whenStable();

    expect(uuids(component.categorizedFeeds.category[0]?.feeds)).toEqual([
      'a',
      'b',
    ]);
  });

  it('should keep the filter text when the sidebar is re-created', async () => {
    const fixture1 = await createWithData();
    fixture1.componentInstance.filterText = 'beta';
    fixture1.destroy();

    const component = (await createWithData()).componentInstance;

    expect(component.filterText).toBe('beta');
    expect(uuids(component.visibleFeeds.category[0]?.feeds)).toEqual(['b']);
  });

  it('should show the filter box', async () => {
    const element: HTMLElement = (await createWithData()).nativeElement;

    expect(
      element.querySelector('input[aria-label="Filter feeds"]'),
    ).not.toBeNull();
    expect(
      element.querySelector('button[aria-label="Clear feed filter"]'),
    ).toBeNull();
  });

  it('should filter the rendered list as the user types', async () => {
    const fixture = await createWithData();
    const element: HTMLElement = fixture.nativeElement;

    await typeFilter(fixture, 'beta');

    const titles = Array.from(element.querySelectorAll('.app--feed-title'), e =>
      e.textContent?.trim(),
    );
    expect(titles).toContain('Beta Blog');
    expect(titles).not.toContain('Alpha News');
    expect(titles).not.toContain('Gamma Alpha');
  });

  it('should clear the filter with the clear button', async () => {
    const fixture = await createWithData();
    const element: HTMLElement = fixture.nativeElement;

    await typeFilter(fixture, 'alpha');
    const clearButton = element.querySelector<HTMLButtonElement>(
      'button[aria-label="Clear feed filter"]',
    );
    expect(clearButton).not.toBeNull();
    clearButton?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.filterText).toBe('');
    expect(
      element.querySelector<HTMLInputElement>(
        'input[aria-label="Filter feeds"]',
      )?.value,
    ).toBe('');
  });

  it('should show "No matching feeds" when nothing matches', async () => {
    const fixture = await createWithData();
    const element: HTMLElement = fixture.nativeElement;

    await typeFilter(fixture, 'zzz');
    expect(element.textContent).toContain('No matching feeds');

    await typeFilter(fixture, '   ');
    expect(element.textContent).not.toContain('No matching feeds');
  });

  it('should hide the filter box when the sidebar is collapsed', async () => {
    const fixture = await createWithData();
    const element: HTMLElement = fixture.nativeElement;

    const collapseButton =
      element.querySelector<HTMLButtonElement>('button.nav-trigger');
    expect(collapseButton).not.toBeNull();
    collapseButton?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.isNavCollapsed).toBe(true);
    expect(
      element.querySelector('input[aria-label="Filter feeds"]'),
    ).toBeNull();
  });

  it('should not filter while the sidebar is collapsed', async () => {
    const fixture = await createWithData();
    const element: HTMLElement = fixture.nativeElement;
    const component = fixture.componentInstance;
    await typeFilter(fixture, 'beta');

    const collapseButton =
      element.querySelector<HTMLButtonElement>('button.nav-trigger');
    collapseButton?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.isNavCollapsed).toBe(true);
    expect(component.filterText).toBe('beta');
    expect(component.visibleFeeds).toBe(component.categorizedFeeds);

    collapseButton?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.isNavCollapsed).toBe(false);
    expect(uuids(component.visibleFeeds.category[0]?.feeds)).toEqual(['b']);
  });

  it('should return focus to the filter box after clearing', async () => {
    const fixture = await createWithData();
    const element: HTMLElement = fixture.nativeElement;
    document.body.appendChild(element);
    try {
      await typeFilter(fixture, 'alpha');
      const clearButton = element.querySelector<HTMLButtonElement>(
        'button[aria-label="Clear feed filter"]',
      );
      clearButton?.focus();
      clearButton?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(
        element.querySelector('input[aria-label="Filter feeds"]'),
      );
    } finally {
      element.remove();
    }
  });
});
