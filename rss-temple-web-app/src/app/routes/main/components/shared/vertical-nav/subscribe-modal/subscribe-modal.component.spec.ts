import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { ClarityModule } from '@clr/angular';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { HttpErrorService } from '@app/services';
import { FeedService } from '@app/services/data';

import {
  SubscribeModalComponent,
  SubscribeResult,
  openModal,
} from './subscribe-modal.component';

const FEED_UUID = '0190a9b8-8b8e-7000-8000-000000000001';

function serverFeed(overrides: Record<string, unknown> = {}) {
  return {
    uuid: FEED_UUID,
    feedUrl: 'http://example.com/rss.xml',
    title: 'Example Feed',
    customTitle: null,
    calculatedTitle: 'Example Feed',
    homeUrl: 'http://example.com',
    isSubscribed: false,
    ...overrides,
  };
}

describe('SubscribeModalComponent', () => {
  let lookupFeeds: ReturnType<typeof vi.fn>;
  let get: ReturnType<typeof vi.fn>;
  let subscribe: ReturnType<typeof vi.fn>;
  let handleError: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    lookupFeeds = vi.fn().mockName('FeedService.lookupFeeds');
    get = vi.fn().mockName('FeedService.get');
    subscribe = vi
      .fn()
      .mockName('FeedService.subscribe')
      .mockReturnValue(of(undefined));
    handleError = vi.fn().mockName('HttpErrorService.handleError');

    await TestBed.configureTestingModule({
      imports: [
        FormsModule,
        // TODO should be replacable when Clarity v18\+ is released/used
        BrowserAnimationsModule,
        ClarityModule,
        SubscribeModalComponent,
      ],
      providers: [
        { provide: FeedService, useValue: { lookupFeeds, get, subscribe } },
        { provide: HttpErrorService, useValue: { handleError } },
      ],
    }).compileComponents();
  });

  async function openWith(feedUrl: string, customName = '') {
    const fixture = TestBed.createComponent(SubscribeModalComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();

    const results: (SubscribeResult | undefined)[] = [];
    void openModal(component).then(r => results.push(r));
    fixture.detectChanges();
    await fixture.whenStable();
    // set the values through the inputs, so the form's controls (which `finish` validates) see them
    const element = fixture.nativeElement as HTMLElement;
    for (const [name, value] of [
      ['feedUrl', feedUrl],
      ['customName', customName],
    ] as const) {
      const input = element.ownerDocument.querySelector<HTMLInputElement>(
        `input[name=${name}]`,
      );
      if (input === null) {
        throw new Error(`${name} input not found`);
      }
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
    await fixture.whenStable();
    return { fixture, component, results };
  }

  it('should create the component', async () => {
    const componentFixture = TestBed.createComponent(SubscribeModalComponent);
    const component = componentFixture.componentInstance;
    expect(component).toBeTruthy();
    componentFixture.detectChanges();
    await componentFixture.whenStable();
  });

  it('should subscribe to the only feed found and close', async () => {
    lookupFeeds.mockReturnValue(
      of([{ title: 'Example Feed', href: 'http://example.com/rss.xml' }]),
    );
    get.mockReturnValue(of(serverFeed()));
    const { component, results } = await openWith('http://example.com');

    component.finish();
    await Promise.resolve();

    expect(subscribe).toHaveBeenCalledWith(
      'http://example.com/rss.xml',
      undefined,
    );
    expect(component.open).toBe(false);
    expect(results).toEqual([
      {
        feed: {
          uuid: FEED_UUID,
          feedUrl: 'http://example.com/rss.xml',
          calculatedTitle: 'Example Feed',
          homeUrl: 'http://example.com',
        },
        alreadySubscribed: false,
      },
    ]);
  });

  it('should use the custom name as the title', async () => {
    lookupFeeds.mockReturnValue(
      of([{ title: 'Example Feed', href: 'http://example.com/rss.xml' }]),
    );
    get.mockReturnValue(of(serverFeed()));
    const { component, results } = await openWith(
      'http://example.com',
      '  My Name ',
    );

    component.finish();
    await Promise.resolve();

    expect(subscribe).toHaveBeenCalledWith(
      'http://example.com/rss.xml',
      'My Name',
    );
    expect(results[0]?.feed.calculatedTitle).toBe('My Name');
  });

  it('should keep the modal open with an error when no feed is found', async () => {
    lookupFeeds.mockReturnValue(of([]));
    const { component, results } = await openWith('http://example.com');

    component.finish();

    expect(component.open).toBe(true);
    expect(component.busy).toBe(false);
    expect(component.errorString).toContain('No feed found');
    expect(component.feedUrl).toBe('http://example.com');
    expect(results).toEqual([]);
  });

  it('should let the user choose when the site has several feeds', async () => {
    lookupFeeds.mockReturnValue(
      of([
        { title: 'Posts', href: 'http://example.com/posts.xml' },
        { title: ' ', href: 'http://example.com/comments.xml' },
      ]),
    );
    get.mockReturnValue(
      of(serverFeed({ feedUrl: 'http://example.com/comments.xml' })),
    );
    const { component, results } = await openWith('http://example.com');

    component.finish();

    expect(component.step).toBe('choose');
    expect(component.exposedFeeds).toEqual([
      { title: 'Posts', url: 'http://example.com/posts.xml' },
      { title: '[No Title]', url: 'http://example.com/comments.xml' },
    ]);

    // nothing chosen yet
    component.finish();
    expect(get).not.toHaveBeenCalled();

    component.selectedFeedUrl = 'http://example.com/comments.xml';
    component.finish();
    await Promise.resolve();

    expect(subscribe).toHaveBeenCalledWith(
      'http://example.com/comments.xml',
      undefined,
    );
    expect(results).toHaveLength(1);
  });

  it('should offer to open a feed the user is already subscribed to', async () => {
    lookupFeeds.mockReturnValue(
      of([{ title: 'Example Feed', href: 'http://example.com/rss.xml' }]),
    );
    get.mockReturnValue(
      of(
        serverFeed({
          isSubscribed: true,
          customTitle: 'Mine',
          calculatedTitle: 'Mine',
        }),
      ),
    );
    const { component, results } = await openWith('http://example.com');

    component.finish();

    expect(subscribe).not.toHaveBeenCalled();
    expect(component.open).toBe(true);
    expect(component.errorString).toBe("You're already subscribed to “Mine”.");
    expect(component.alreadySubscribedFeed?.calculatedTitle).toBe('Mine');

    component.openAlreadySubscribedFeed();
    await Promise.resolve();

    expect(component.open).toBe(false);
    expect(results[0]?.alreadySubscribed).toBe(true);
  });

  it('should show an unreadable feed in the modal', async () => {
    lookupFeeds.mockReturnValue(
      of([{ title: 'Broken', href: 'http://example.com/rss.xml' }]),
    );
    get.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404 })),
    );
    const { component } = await openWith('http://example.com');

    component.finish();

    expect(component.open).toBe(true);
    expect(component.busy).toBe(false);
    expect(component.errorString).toContain('not a feed');
    expect(handleError).not.toHaveBeenCalled();
  });

  it('should explain a custom name that is already used', async () => {
    lookupFeeds.mockReturnValue(
      of([{ title: 'Example Feed', href: 'http://example.com/rss.xml' }]),
    );
    get.mockReturnValue(of(serverFeed()));
    subscribe.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409 })),
    );
    const { component } = await openWith('http://example.com', 'Taken');

    component.finish();

    expect(component.errorString).toContain('“Taken”');
    expect(component.open).toBe(true);
  });

  it('should pass connection errors to the app-wide handler', async () => {
    lookupFeeds.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );
    const { component } = await openWith('http://example.com');

    component.finish();

    expect(handleError).toHaveBeenCalledTimes(1);
    expect(component.errorString).toBeNull();
    expect(component.busy).toBe(false);
    expect(component.open).toBe(true);
  });

  it('should go back to the form from the feed choice', async () => {
    lookupFeeds.mockReturnValue(
      of([
        { title: 'A', href: 'http://example.com/a.xml' },
        { title: 'B', href: 'http://example.com/b.xml' },
      ]),
    );
    const { component } = await openWith('http://example.com');

    component.finish();
    component.back();

    expect(component.step).toBe('form');
    expect(component.feedUrl).toBe('http://example.com');
  });
});
