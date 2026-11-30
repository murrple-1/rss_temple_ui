import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { Router, RouterModule } from '@angular/router';
import { ClarityModule } from '@clr/angular';
import { of } from 'rxjs';
import {
  type MockedObject,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { InfoModalComponent } from '@app/components/shared/info-modal/info-modal.component';
import { ExposedFeedsModalComponent } from '@app/routes/main/components/shared/vertical-nav/exposed-feeds-modal/exposed-feeds-modal.component';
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

async function createWithData() {
  const fixture = TestBed.createComponent(VerticalNavComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

describe('VerticalNavComponent', () => {
  beforeEach(async () => {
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
        ExposedFeedsModalComponent,
        InfoModalComponent,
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
            feeds$: of([
              feed('a', 'Alpha News'),
              feed('b', 'Beta Blog'),
              feed('c', 'Gamma Alpha'),
            ]),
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
    const mockFeedService = TestBed.inject(
      FeedService,
    ) as MockedObject<FeedService>;
    mockFeedService.get.mockReturnValue(
      of({
        uuid: 'd',
        title: 'Delta',
        isSubscribed: false,
        homeUrl: null,
        isDead: false,
      }),
    );
    mockFeedService.subscribe.mockReturnValue(of(undefined));
    const fixture = await createWithData();
    const component = fixture.componentInstance;

    component.filterText = 'alpha';
    component['doFeedAdd']('feed-d', undefined);
    await fixture.whenStable();

    expect(uuids(component.visibleFeeds.noCategory.feeds)).not.toContain('d');

    component.clearFilter();

    expect(uuids(component.visibleFeeds.noCategory.feeds)).toContain('d');
  });

  it('should keep the filter text when the sidebar is re-created', async () => {
    const fixture1 = await createWithData();
    fixture1.componentInstance.filterText = 'beta';
    fixture1.destroy();

    const component = (await createWithData()).componentInstance;

    expect(component.filterText).toBe('beta');
    expect(uuids(component.visibleFeeds.category[0]?.feeds)).toEqual(['b']);
  });
});
