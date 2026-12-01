import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
} from '@angular/core';
import {
  ClrAlertModule,
  ClrCommonFormsModule,
  ClrFileInputModule,
  ClrIconModule,
  ClrModalModule,
} from '@clr/angular';
import { Observable, Subject, firstValueFrom, of } from 'rxjs';
import { catchError, map, switchMap, take, takeUntil } from 'rxjs/operators';

import { HttpErrorService } from '@app/services';
import { FeedService, OPMLService, ProgressService } from '@app/services/data';
import { FailedFeed } from '@app/services/data/progress.service';

interface ProgressStatus {
  totalCount: number;
  finishedCount: number;
}

export interface OPMLImportSummary {
  // new subscriptions, or null if the subscription count could not be read
  addedCount: number | null;
  failedFeeds: FailedFeed[];
  // the modal was open when the import finished, and kept open to show the failed feeds
  shownInModal: boolean;
}

export interface OPMLModalResult {
  // the modal was closed while an import was still running; `importFinished` reports it later
  importRunning: boolean;
}

const MAX_LISTED_FAILED_FEEDS = 5;

function plural(count: number, singular: string, pluralForm: string) {
  return count === 1 ? singular : pluralForm;
}

export function failedFeedLabel(failedFeed: FailedFeed) {
  return failedFeed.title?.trim() || failedFeed.feedUrl;
}

// The headline for a finished import, such as "Subscribed to 3 new feeds."
export function describeImportResult(summary: OPMLImportSummary) {
  const { addedCount } = summary;
  if (addedCount === null) {
    return 'OPML import finished.';
  }
  if (addedCount === 0) {
    return summary.failedFeeds.length > 0
      ? 'OPML import finished. No new feeds were added.'
      : 'OPML import finished. You were already subscribed to every feed in the file.';
  }
  return `OPML import finished. Subscribed to ${addedCount} new ${plural(addedCount, 'feed', 'feeds')}.`;
}

// One line for a toast: the headline, plus the feeds that failed when there are any.
export function describeImportSummary(summary: OPMLImportSummary) {
  const result = describeImportResult(summary);
  const failedFeeds = summary.failedFeeds;
  if (failedFeeds.length < 1) {
    return result;
  }

  const listed = failedFeeds
    .slice(0, MAX_LISTED_FAILED_FEEDS)
    .map(failedFeedLabel);
  const rest = failedFeeds.length - listed.length;
  const names =
    rest > 0 ? `${listed.join(', ')} and ${rest} more` : listed.join(', ');
  const count = failedFeeds.length;
  return `${result} ${count} ${plural(count, 'feed', 'feeds')} could not be loaded: ${names}.`;
}

@Component({
  selector: 'app-opml-modal',
  templateUrl: './opml-modal.component.html',
  styleUrls: ['./opml-modal.component.scss'],
  imports: [
    ClrModalModule,
    ClrFileInputModule,
    ClrCommonFormsModule,
    ClrIconModule,
    ClrAlertModule,
    DecimalPipe,
  ],
})
export class OPMLModalComponent implements OnDestroy {
  private opmlService = inject(OPMLService);
  private progressService = inject(ProgressService);
  private feedService = inject(FeedService);
  private httpErrorService = inject(HttpErrorService);
  private changeDetectorRef = inject(ChangeDetectorRef);

  open = false;

  @ViewChild('opmlFileInput', { static: false })
  private opmlFileInput?: ElementRef<HTMLInputElement>;

  hasFile = false;

  uploading = false;

  progressStatus: ProgressStatus | null = null;

  errorString: string | null = null;

  // shown in place of the form when an import finished with failed feeds while the modal was open
  summary: OPMLImportSummary | null = null;

  readonly describeImportResult = describeImportResult;
  readonly failedFeedLabel = failedFeedLabel;

  result = new Subject<OPMLModalResult>();

  // emits once per import when it finishes, whether or not the modal is still open
  readonly importFinished = new Subject<OPMLImportSummary>();

  private readonly progressCheckInterval = 2000;

  private readonly unsubscribe$ = new Subject<void>();

  // The subscription count when the upload started, so the summary can say how many feeds are new.
  private subscribedCountBefore: number | null = null;

  // The next progress check, if one is scheduled. Cleared on destroy, because
  // a check started after destroy would subscribe with a completed
  // `unsubscribe$`, which never cancels it.
  private progressCheckTimeoutId: number | null = null;

  ngOnDestroy() {
    if (this.progressCheckTimeoutId !== null) {
      window.clearTimeout(this.progressCheckTimeoutId);
      this.progressCheckTimeoutId = null;
    }

    this.result.complete();
    this.importFinished.complete();

    this.unsubscribe$.next();
    this.unsubscribe$.complete();
  }

  reset() {
    // An import that runs in the background keeps its state, so reopening the modal shows its progress.
    if (this.uploading) {
      return;
    }

    // The input is not rendered while a summary is shown. It is created empty when the summary is cleared.
    const nativeElement = this.opmlFileInput?.nativeElement;
    if (nativeElement !== undefined) {
      nativeElement.value = '';
      // ClrFileInput updates its button label on 'change', not on value writes.
      nativeElement.dispatchEvent(new Event('change', { bubbles: true }));
    }
    this.hasFile = false;
    this.progressStatus = null;
    this.errorString = null;
    this.summary = null;
  }

  onFileChange() {
    const files = this.opmlFileInput?.nativeElement.files;
    this.hasFile = files !== null && files !== undefined && files.length > 0;
    this.errorString = null;
  }

  openChanged(open: boolean) {
    this.open = open;

    if (!open) {
      this.result.next({ importRunning: this.uploading });
    }
  }

  close() {
    this.openChanged(false);
  }

  finish() {
    if (this.opmlFileInput === undefined) {
      throw new Error();
    }

    const file = this.opmlFileInput.nativeElement.files?.[0];
    if (file === undefined || this.uploading) {
      return;
    }

    this.errorString = null;
    this.summary = null;
    this.progressStatus = null;
    this.uploading = true;

    this.countSubscribedFeeds()
      .pipe(
        switchMap(subscribedCountBefore => {
          this.subscribedCountBefore = subscribedCountBefore;
          return readFileAsText(file);
        }),
        switchMap(text => this.opmlService.upload(text)),
        takeUntil(this.unsubscribe$),
      )
      .subscribe({
        next: response => {
          if (response.status === 202) {
            const body = response.body;
            if (typeof body === 'string') {
              this.checkProgress(body);
            } else {
              this.fail(
                'Unexpected response from the server. Please try again.',
              );
            }
          } else {
            // every feed in the file was already known to the server, so the subscriptions are done
            this.finishImport([]);
          }
        },
        error: (error: unknown) => {
          if (error instanceof FileReadError) {
            this.fail('Failed to read file');
          } else if (
            error instanceof HttpErrorResponse &&
            [400, 413, 422].includes(error.status)
          ) {
            console.error('OPML file rejected', error);
            this.fail(
              'This file is not a valid OPML file. Export your subscriptions from your old reader as OPML, then try again.',
            );
          } else {
            this.fail(null);
            this.httpErrorService.handleError(error);
          }
        },
      });
  }

  private checkProgress(progressUuid: string) {
    this.progressService
      .checkProgress(progressUuid)
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe({
        next: status => {
          switch (status.state) {
            case 'notstarted':
            case 'started':
              this.progressStatus = {
                totalCount: status.totalCount,
                finishedCount: status.finishedCount,
              };
              this.changeDetectorRef.markForCheck();
              this.progressCheckTimeoutId = window.setTimeout(() => {
                this.progressCheckTimeoutId = null;
                this.checkProgress(progressUuid);
              }, this.progressCheckInterval);
              break;
            case 'finished':
              this.finishImport(status.failedFeeds);
              break;
          }
        },
        error: (error: unknown) => {
          // The import may still be running on the server. Unlock the modal
          // so the user can close it, rather than leave it stuck.
          this.progressStatus = null;
          this.fail(
            'Lost track of the import. Your feeds may still be importing.',
          );

          this.httpErrorService.handleError(error);
        },
      });
  }

  private finishImport(failedFeeds: FailedFeed[]) {
    this.countSubscribedFeeds()
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe({
        next: subscribedCountAfter => {
          const before = this.subscribedCountBefore;
          const addedCount =
            before !== null && subscribedCountAfter !== null
              ? Math.max(subscribedCountAfter - before, 0)
              : null;

          const shownInModal = this.open && failedFeeds.length > 0;
          const summary: OPMLImportSummary = {
            addedCount,
            failedFeeds,
            shownInModal,
          };

          this.uploading = false;
          this.progressStatus = null;
          this.subscribedCountBefore = null;

          if (shownInModal) {
            this.summary = summary;
          } else if (this.open) {
            this.open = false;
            this.result.next({ importRunning: false });
          }
          this.changeDetectorRef.markForCheck();

          this.importFinished.next(summary);
        },
      });
  }

  // A count that fails is reported as null rather than failing the import, which has already happened.
  private countSubscribedFeeds(): Observable<number | null> {
    return this.feedService
      .query({
        search: 'isSubscribed:"true"',
        returnObjects: false,
        returnTotalCount: true,
      })
      .pipe(
        map(response => response.totalCount ?? null),
        catchError(() => of(null)),
      );
  }

  private fail(errorString: string | null) {
    this.errorString = errorString;
    this.uploading = false;
    this.changeDetectorRef.markForCheck();
  }
}

class FileReadError extends Error {}

function readFileAsText(file: File) {
  return new Observable<string>(subscriber => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        subscriber.next(reader.result);
        subscriber.complete();
      } else {
        subscriber.error(new FileReadError());
      }
    };
    reader.onerror = () => {
      subscriber.error(new FileReadError());
    };
    reader.readAsText(file);
    return () => {
      if (reader.readyState === FileReader.LOADING) {
        reader.abort();
      }
    };
  });
}

export function openModal(modal: OPMLModalComponent) {
  modal.reset();
  modal.open = true;

  return firstValueFrom(modal.result.pipe(take(1)));
}
