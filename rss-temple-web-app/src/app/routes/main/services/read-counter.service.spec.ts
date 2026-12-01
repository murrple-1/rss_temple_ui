import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { CookieService } from 'ngx-cookie-service';
import { of } from 'rxjs';
import {
  type MockedObject,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AuthStateService } from '@app/services';
import { FeedEntryService, FeedService } from '@app/services/data';
import {
  MOCK_COOKIE_SERVICE_CONFIG,
  MockCookieService,
} from '@app/test/cookie.service.mock';

import { FeedObservableService } from './feed-observable.service';
import { ReadCounterService } from './read-counter.service';

describe('ReadCounterService', () => {
  beforeEach(() => {
    const mockFeedService = {
      queryAll: vi.fn().mockName('FeedService.queryAll'),
    };
    mockFeedService.queryAll.mockReturnValue(
      of({
        objects: [],
        totalCount: 0,
      }),
    );

    TestBed.configureTestingModule({
      providers: [
        {
          provide: Router,
          useValue: {
            navigate: vi.fn().mockName('Router.navigate'),
          },
        },
        {
          provide: MOCK_COOKIE_SERVICE_CONFIG,
          useValue: {},
        },
        {
          provide: CookieService,
          useClass: MockCookieService,
        },
        {
          provide: FeedService,
          useValue: mockFeedService,
        },
        {
          provide: FeedEntryService,
          useValue: {
            query: vi.fn().mockName('FeedEntryService.query'),
          },
        },
        FeedObservableService,
        ReadCounterService,
      ],
    });
  });

  beforeEach(() => {
    const authStateService = TestBed.inject(AuthStateService);
    authStateService.removeLoggedInFlagFromCookieStorage();
    authStateService.removeLoggedInFlagFromLocalStorage();
  });

  it('should initialize', () => {
    const readCounterService = TestBed.inject(ReadCounterService);

    expect(readCounterService).toBeTruthy();
  });

  it('should reload the counts when the subscribed feeds change', async () => {
    const mockFeedService = TestBed.inject(
      FeedService,
    ) as MockedObject<FeedService>;
    mockFeedService.queryAll.mockReturnValue(
      of({
        objects: [
          { uuid: 'a', unreadCount: 3 },
          { uuid: 'b', unreadCount: 2 },
        ],
      }),
    );
    const readCounterService = TestBed.inject(ReadCounterService);
    let feedCounts: Record<string, number> | null = null;
    readCounterService.feedCounts$.subscribe(fc => {
      feedCounts = fc;
    });

    TestBed.inject(AuthStateService).isLoggedIn$.next(true);
    await vi.waitFor(() => expect(feedCounts).toEqual({ a: 3, b: 2 }));

    // feed 'a' was unsubscribed
    mockFeedService.queryAll.mockReturnValue(
      of({
        objects: [{ uuid: 'b', unreadCount: 2 }],
      }),
    );
    TestBed.inject(FeedObservableService).feedsChanged.next();

    await vi.waitFor(() => expect(feedCounts).toEqual({ b: 2 }));
  });

  it('should load the count of a newly added feed', async () => {
    const mockFeedService = TestBed.inject(
      FeedService,
    ) as MockedObject<FeedService>;
    mockFeedService.queryAll.mockReturnValue(
      of({
        objects: [{ uuid: 'a', unreadCount: 3 }],
      }),
    );
    const readCounterService = TestBed.inject(ReadCounterService);
    let feedCounts: Record<string, number> | null = null;
    readCounterService.feedCounts$.subscribe(fc => {
      feedCounts = fc;
    });

    TestBed.inject(AuthStateService).isLoggedIn$.next(true);
    await vi.waitFor(() => expect(feedCounts).toEqual({ a: 3 }));

    // feed 'b' was added from the subscribe modal
    mockFeedService.queryAll.mockReturnValue(
      of({
        objects: [
          { uuid: 'a', unreadCount: 3 },
          { uuid: 'b', unreadCount: 7 },
        ],
      }),
    );
    TestBed.inject(FeedObservableService).feedAdded.next({ uuid: 'b' });

    await vi.waitFor(() => expect(feedCounts).toEqual({ a: 3, b: 7 }));
  });

  it('should not load counts on a feed change while logged out', async () => {
    const mockFeedService = TestBed.inject(
      FeedService,
    ) as MockedObject<FeedService>;
    TestBed.inject(ReadCounterService);
    mockFeedService.queryAll.mockClear();

    TestBed.inject(FeedObservableService).feedsChanged.next();
    await new Promise(resolve => setTimeout(resolve, 100));

    expect(mockFeedService.queryAll).not.toHaveBeenCalled();
  });

  // TODO more tests
});
