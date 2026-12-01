import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  ViewChild,
  inject,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import {
  ClrAlertModule,
  ClrCommonFormsModule,
  ClrIconModule,
  ClrInputModule,
  ClrLoadingButtonModule,
  ClrLoadingModule,
  ClrModalModule,
  ClrRadioModule,
} from '@clr/angular';
import { Observable, Subject, firstValueFrom, of } from 'rxjs';
import { map, switchMap, take, takeUntil } from 'rxjs/operators';

import { UrlValidatorDirective } from '@app/directives/url-validator.directive';
import { HttpErrorService } from '@app/services';
import { FeedService } from '@app/services/data';

export interface SubscribedFeed {
  uuid: string;
  feedUrl: string;
  calculatedTitle: string;
  homeUrl: string | null;
}

export interface SubscribeResult {
  feed: SubscribedFeed;
  // the user was subscribed before this add, so nothing changed
  alreadySubscribed: boolean;
}

export interface ExposedFeedChoice {
  title: string;
  url: string;
}

type Step = 'form' | 'choose';

const NO_TITLE = '[No Title]';

@Component({
  selector: 'app-subscribe-modal',
  templateUrl: './subscribe-modal.component.html',
  styleUrls: ['./subscribe-modal.component.scss'],
  imports: [
    FormsModule,
    ClrAlertModule,
    ClrCommonFormsModule,
    ClrIconModule,
    ClrModalModule,
    ClrInputModule,
    ClrLoadingButtonModule,
    ClrLoadingModule,
    ClrRadioModule,
    UrlValidatorDirective,
  ],
})
export class SubscribeModalComponent implements OnDestroy {
  private feedService = inject(FeedService);
  private httpErrorService = inject(HttpErrorService);
  private changeDetectorRef = inject(ChangeDetectorRef);

  open = false;

  step: Step = 'form';
  busy = false;
  errorString: string | null = null;
  // set when the URL is a feed the user already has, so the modal can offer to open it
  alreadySubscribedFeed: SubscribedFeed | null = null;

  feedUrl = '';
  customName = '';

  exposedFeeds: ExposedFeedChoice[] = [];
  selectedFeedUrl: string | null = null;

  result = new Subject<SubscribeResult | undefined>();

  @ViewChild('subscribeForm', { static: true })
  _subscribeForm?: NgForm;

  private readonly cancel$ = new Subject<void>();

  ngOnDestroy() {
    this.cancel$.next();
    this.cancel$.complete();
    this.result.complete();
  }

  openChanged(open: boolean) {
    if (!open) {
      this.cancel$.next();
      this.result.next(undefined);
    }

    this.open = open;
  }

  reset() {
    if (this._subscribeForm === undefined) {
      throw new Error();
    }
    this._subscribeForm.resetForm({
      feedUrl: '',
      customName: '',
    });
    this.step = 'form';
    this.busy = false;
    this.errorString = null;
    this.alreadySubscribedFeed = null;
    this.exposedFeeds = [];
    this.selectedFeedUrl = null;
  }

  finish() {
    if (this.busy) {
      return;
    }

    if (this.step === 'choose') {
      if (this.selectedFeedUrl !== null) {
        this.subscribeTo(this.selectedFeedUrl);
      }
      return;
    }

    if (this._subscribeForm?.invalid) {
      return;
    }

    const feedUrl = this.feedUrl.trim();
    if (feedUrl.length < 1) {
      return;
    }

    this.startWork();

    this.feedService
      .lookupFeeds(feedUrl)
      .pipe(takeUntil(this.cancel$))
      .subscribe({
        next: exposedFeeds => {
          if (exposedFeeds.length < 1) {
            this.fail(
              'No feed found at this URL. Check the address, or use the link to the feed itself.',
            );
          } else if (exposedFeeds.length === 1) {
            this.subscribeTo((exposedFeeds[0] as { href: string }).href);
          } else {
            this.exposedFeeds = exposedFeeds.map(ef => ({
              title: ef.title.trim() || NO_TITLE,
              url: ef.href,
            }));
            this.selectedFeedUrl = null;
            this.step = 'choose';
            this.busy = false;
            this.changeDetectorRef.markForCheck();
          }
        },
        error: (error: unknown) => {
          this.handleError(
            error,
            'Could not load that URL. Check the address.',
          );
        },
      });
  }

  back() {
    this.step = 'form';
    this.errorString = null;
    this.alreadySubscribedFeed = null;
  }

  openAlreadySubscribedFeed() {
    const feed = this.alreadySubscribedFeed;
    if (feed === null) {
      return;
    }
    this.close({ feed, alreadySubscribed: true });
  }

  private subscribeTo(feedUrl: string) {
    const customTitle =
      this.customName.trim() !== '' ? this.customName.trim() : undefined;

    this.startWork();

    this.feedService
      .get(feedUrl, {
        fields: [
          'uuid',
          'feedUrl',
          'title',
          'customTitle',
          'calculatedTitle',
          'homeUrl',
          'isSubscribed',
        ],
      })
      .pipe(
        takeUntil(this.cancel$),
        switchMap(feed => {
          const subscribedFeed: SubscribedFeed = {
            uuid: feed.uuid as string,
            feedUrl: feed.feedUrl ?? feedUrl,
            calculatedTitle: (feed.calculatedTitle ?? feed.title ?? '').trim(),
            homeUrl: feed.homeUrl ?? null,
          };

          if (feed.isSubscribed) {
            return of({ feed: subscribedFeed, alreadySubscribed: true });
          }

          if (customTitle !== undefined) {
            subscribedFeed.calculatedTitle = customTitle;
          } else {
            subscribedFeed.calculatedTitle = (feed.title ?? '').trim();
          }

          return (
            this.feedService.subscribe(
              feedUrl,
              customTitle,
            ) as Observable<unknown>
          ).pipe(
            map(() => ({ feed: subscribedFeed, alreadySubscribed: false })),
          );
        }),
      )
      .subscribe({
        next: ({ feed, alreadySubscribed }) => {
          if (feed.calculatedTitle === '') {
            feed.calculatedTitle = NO_TITLE;
          }

          if (alreadySubscribed) {
            this.alreadySubscribedFeed = feed;
            this.fail(
              `You're already subscribed to “${feed.calculatedTitle}”.`,
            );
          } else {
            this.close({ feed, alreadySubscribed: false });
          }
        },
        error: (error: unknown) => {
          let message =
            'That URL is not a feed RSS Temple can read. Check that it points to an RSS or Atom feed.';
          if (error instanceof HttpErrorResponse && error.status === 409) {
            message =
              customTitle !== undefined
                ? `You already have a feed named “${customTitle}”. Choose another custom name.`
                : "You're already subscribed to this feed.";
          }
          this.handleError(error, message);
        },
      });
  }

  private startWork() {
    this.busy = true;
    this.errorString = null;
    this.alreadySubscribedFeed = null;
    this.changeDetectorRef.markForCheck();
  }

  private fail(message: string) {
    this.errorString = message;
    this.busy = false;
    this.changeDetectorRef.markForCheck();
  }

  // Errors about the request itself (offline, session expired, throttled) go to the app-wide handler, which
  // also logs out on 401. Errors about the URL are shown in the modal, so the user can fix it and try again.
  private handleError(error: unknown, urlMessage: string) {
    if (
      error instanceof HttpErrorResponse &&
      [400, 404, 409, 422, 507].includes(error.status)
    ) {
      console.error(urlMessage, error);
      this.fail(urlMessage);
      return;
    }

    this.busy = false;
    this.changeDetectorRef.markForCheck();
    this.httpErrorService.handleError(error);
  }

  private close(result: SubscribeResult) {
    this.busy = false;
    this.open = false;
    this.changeDetectorRef.markForCheck();
    this.result.next(result);
  }
}

export function openModal(modal: SubscribeModalComponent) {
  modal.reset();
  modal.open = true;

  return firstValueFrom(modal.result.pipe(take(1)));
}
