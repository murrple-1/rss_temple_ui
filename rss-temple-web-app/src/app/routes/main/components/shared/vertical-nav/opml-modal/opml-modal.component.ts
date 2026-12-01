import { DecimalPipe } from '@angular/common';
import {
  Component,
  ElementRef,
  NgZone,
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
import { Subject, firstValueFrom } from 'rxjs';
import { take, takeUntil } from 'rxjs/operators';

import { HttpErrorService } from '@app/services';
import { OPMLService, ProgressService } from '@app/services/data';

interface ProgressStatus {
  totalCount: number;
  finishedCount: number;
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
  private zone = inject(NgZone);
  private opmlService = inject(OPMLService);
  private progressService = inject(ProgressService);
  private httpErrorService = inject(HttpErrorService);

  open = false;

  @ViewChild('opmlFileInput', { static: false })
  private opmlFileInput?: ElementRef<HTMLInputElement>;

  uploading = false;

  progressStatus: ProgressStatus | null = null;

  errorString: string | null = null;

  result = new Subject<void>();

  private readonly progressCheckInterval = 2000;

  private readonly unsubscribe$ = new Subject<void>();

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

    this.unsubscribe$.next();
    this.unsubscribe$.complete();
  }

  reset() {
    if (this.opmlFileInput === undefined) {
      throw new Error();
    }

    const nativeElement = this.opmlFileInput.nativeElement;
    nativeElement.value = '';
    // ClrFileInput updates its button label on 'change', not on value writes.
    nativeElement.dispatchEvent(new Event('change', { bubbles: true }));
    this.uploading = false;
    this.progressStatus = null;
    this.errorString = null;
  }

  openChanged(open: boolean) {
    if (!open) {
      this.result.next();
    }

    this.open = open;
  }

  finish() {
    if (this.opmlFileInput === undefined) {
      throw new Error();
    }

    this.errorString = null;

    const nativeElement = this.opmlFileInput.nativeElement;
    if (nativeElement.files && nativeElement.files.length > 0) {
      const file = nativeElement.files[0] as File;

      const reader = new FileReader();

      reader.onload = () => {
        if (reader.result !== null) {
          this.opmlService
            .upload(reader.result)
            .pipe(takeUntil(this.unsubscribe$))
            .subscribe({
              next: response => {
                if (response.status === 200) {
                  this.result.next();
                  this.zone.run(() => {
                    this.open = false;
                  });
                } else if (response.status === 202) {
                  const body = response.body;
                  if (typeof body === 'string') {
                    this.zone.run(() => {
                      this.checkProgress(body);
                    });
                  } else {
                    this.zone.run(() => {
                      this.errorString =
                        'Unexpected response from the server. Please try again.';
                      this.uploading = false;
                    });
                  }
                } else {
                  this.result.next();
                  this.zone.run(() => {
                    this.open = false;
                  });
                }
              },
              error: error => {
                this.zone.run(() => {
                  this.uploading = false;
                });

                this.httpErrorService.handleError(error);
              },
            });
        }
      };

      reader.onerror = () => {
        this.zone.run(() => {
          this.errorString = 'Failed to read file';
          this.uploading = false;
        });
      };

      this.uploading = true;
      reader.readAsText(file);
    } else {
      this.result.next();
      this.open = false;
    }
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
              this.zone.run(() => {
                this.progressStatus = {
                  totalCount: status.totalCount,
                  finishedCount: status.finishedCount,
                };
              });
              this.progressCheckTimeoutId = window.setTimeout(() => {
                this.progressCheckTimeoutId = null;
                this.checkProgress(progressUuid);
              }, this.progressCheckInterval);
              break;
            case 'finished':
              this.result.next();
              this.zone.run(() => {
                this.open = false;
              });
              break;
          }
        },
        error: error => {
          // The import may still be running on the server. Unlock the modal
          // so the user can close it, rather than leave it stuck.
          this.zone.run(() => {
            this.errorString =
              'Lost track of the import. Your feeds may still be importing.';
            this.progressStatus = null;
            this.uploading = false;
          });

          this.httpErrorService.handleError(error);
        },
      });
  }
}

export function openModal(modal: OPMLModalComponent) {
  modal.reset();
  modal.open = true;

  return firstValueFrom(modal.result.pipe(take(1)));
}
