import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { RouterModule } from '@angular/router';
import { ClarityModule } from '@clr/angular';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HttpErrorService } from '@app/services';
import { FeedService, OPMLService, ProgressService } from '@app/services/data';

import {
  OPMLImportSummary,
  OPMLModalComponent,
  OPMLModalResult,
  describeImportSummary,
  openModal,
} from './opml-modal.component';

// `checkProgress` is private; the tests drive the polling through it directly.
interface WithCheckProgress {
  checkProgress(progressUuid: string): void;
}

describe('OPMLModalComponent', () => {
  let upload: ReturnType<typeof vi.fn>;
  let checkProgress: ReturnType<typeof vi.fn>;
  let handleError: ReturnType<typeof vi.fn>;
  let query: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    query = vi
      .fn()
      .mockName('FeedService.query')
      .mockReturnValue(of({ totalCount: 5 }));
    upload = vi.fn().mockName('OPMLService.upload');
    checkProgress = vi.fn().mockName('ProgressService.checkProgress');
    handleError = vi.fn().mockName('HttpErrorService.handleError');

    await TestBed.configureTestingModule({
      imports: [
        ClarityModule,
        // TODO should be replacable when Clarity v18\+ is released/used
        BrowserAnimationsModule,
        RouterModule.forRoot([]),
        OPMLModalComponent,
      ],
      providers: [
        {
          provide: OPMLService,
          useValue: { upload },
        },
        {
          provide: ProgressService,
          useValue: { checkProgress },
        },
        {
          provide: HttpErrorService,
          useValue: { handleError },
        },
        {
          provide: FeedService,
          useValue: { query },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should create the component', async () => {
    const componentFixture = TestBed.createComponent(OPMLModalComponent);
    const component = componentFixture.componentInstance;
    expect(component).toBeTruthy();
    componentFixture.detectChanges();
    await componentFixture.whenStable();
  });

  it('should report a 202 response with an unexpected body', async () => {
    upload.mockReturnValue(of({ status: 202, body: { unexpected: true } }));

    const componentFixture = TestBed.createComponent(OPMLModalComponent);
    const component = componentFixture.componentInstance;
    component.open = true;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const input = (
      componentFixture.nativeElement as HTMLElement
    ).querySelector<HTMLInputElement>('input[type=file]');
    expect(input).not.toBeNull();
    Object.defineProperty(input, 'files', {
      value: [new File(['<opml/>'], 'subs.opml', { type: 'text/xml' })],
    });

    component.finish();
    expect(component.uploading).toBe(true);

    await vi.waitFor(() => {
      expect(upload).toHaveBeenCalledTimes(1);
      expect(component.uploading).toBe(false);
    });
    expect(component.errorString).not.toBeNull();
    expect(component.open).toBe(true);
    expect(checkProgress).not.toHaveBeenCalled();
  });

  it('should unlock the modal when a progress check fails', () => {
    checkProgress.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );

    const componentFixture = TestBed.createComponent(OPMLModalComponent);
    const component = componentFixture.componentInstance;
    component.uploading = true;
    component.progressStatus = { totalCount: 10, finishedCount: 3 };

    (component as unknown as WithCheckProgress).checkProgress('uuid');

    expect(component.uploading).toBe(false);
    expect(component.progressStatus).toBeNull();
    expect(component.errorString).not.toBeNull();
    expect(handleError).toHaveBeenCalledTimes(1);
  });

  it('should keep polling while the import runs', () => {
    vi.useFakeTimers();
    checkProgress.mockReturnValue(
      of({ state: 'started', totalCount: 10, finishedCount: 3 }),
    );

    const componentFixture = TestBed.createComponent(OPMLModalComponent);
    const component = componentFixture.componentInstance;

    (component as unknown as WithCheckProgress).checkProgress('uuid');
    expect(checkProgress).toHaveBeenCalledTimes(1);
    expect(component.progressStatus).toEqual({
      totalCount: 10,
      finishedCount: 3,
    });

    vi.advanceTimersByTime(2000);
    expect(checkProgress).toHaveBeenCalledTimes(2);

    componentFixture.destroy();
  });

  it('should stop polling once destroyed', () => {
    vi.useFakeTimers();
    checkProgress.mockReturnValue(
      of({ state: 'started', totalCount: 10, finishedCount: 3 }),
    );

    const componentFixture = TestBed.createComponent(OPMLModalComponent);
    const component = componentFixture.componentInstance;

    (component as unknown as WithCheckProgress).checkProgress('uuid');
    expect(checkProgress).toHaveBeenCalledTimes(1);

    componentFixture.destroy();
    vi.advanceTimersByTime(10000);

    expect(checkProgress).toHaveBeenCalledTimes(1);
  });

  async function openWithFile() {
    const componentFixture = TestBed.createComponent(OPMLModalComponent);
    const component = componentFixture.componentInstance;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const results: OPMLModalResult[] = [];
    void openModal(component).then(r => results.push(r));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const input = (
      componentFixture.nativeElement as HTMLElement
    ).querySelector<HTMLInputElement>('input[type=file]');
    if (input === null) {
      throw new Error('file input not found');
    }
    Object.defineProperty(input, 'files', {
      value: [new File(['<opml/>'], 'subs.opml', { type: 'text/xml' })],
    });
    input.dispatchEvent(new Event('change'));

    const summaries: OPMLImportSummary[] = [];
    component.importFinished.subscribe(s => summaries.push(s));

    return { componentFixture, component, results, summaries };
  }

  it('should not upload until a file is chosen', async () => {
    const componentFixture = TestBed.createComponent(OPMLModalComponent);
    const component = componentFixture.componentInstance;
    component.open = true;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    expect(component.hasFile).toBe(false);
    const button = (
      componentFixture.nativeElement as HTMLElement
    ).ownerDocument.querySelector<HTMLButtonElement>('.modal-footer .btn');
    expect(button?.disabled).toBe(true);

    component.finish();
    expect(component.open).toBe(true);
    expect(upload).not.toHaveBeenCalled();
  });

  it('should show a rejected file in the modal', async () => {
    upload.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );
    const { component } = await openWithFile();
    expect(component.hasFile).toBe(true);

    component.finish();

    await vi.waitFor(() => {
      expect(component.uploading).toBe(false);
    });
    expect(component.errorString).toContain('not a valid OPML file');
    expect(component.open).toBe(true);
    expect(handleError).not.toHaveBeenCalled();
  });

  it('should close and report new feeds when nothing needs importing', async () => {
    upload.mockReturnValue(of({ status: 204, body: null }));
    query
      .mockReturnValueOnce(of({ totalCount: 5 }))
      .mockReturnValueOnce(of({ totalCount: 8 }));
    const { component, results, summaries } = await openWithFile();

    component.finish();

    await vi.waitFor(() => {
      expect(summaries).toHaveLength(1);
    });
    expect(summaries[0]).toEqual({
      addedCount: 3,
      failedFeeds: [],
      shownInModal: false,
    });
    expect(component.open).toBe(false);
    expect(results).toEqual([{ importRunning: false }]);
  });

  it('should keep the modal open to list failed feeds', async () => {
    const failedFeeds = [{ feedUrl: 'http://example.com/rss', title: 'Gone' }];
    upload.mockReturnValue(of({ status: 202, body: 'progress-uuid' }));
    checkProgress.mockReturnValue(
      of({
        state: 'finished',
        totalCount: 2,
        finishedCount: 2,
        failedCount: 1,
        failedFeeds,
      }),
    );
    query
      .mockReturnValueOnce(of({ totalCount: 5 }))
      .mockReturnValueOnce(of({ totalCount: 6 }));
    const { component, results, summaries } = await openWithFile();

    component.finish();

    await vi.waitFor(() => {
      expect(summaries).toHaveLength(1);
    });
    expect(checkProgress).toHaveBeenCalledWith('progress-uuid');
    expect(component.open).toBe(true);
    expect(component.summary).toEqual({
      addedCount: 1,
      failedFeeds,
      shownInModal: true,
    });
    expect(results).toEqual([]);

    component.close();
    // `openModal` resolves its promise, so the result arrives a microtask later
    await Promise.resolve();
    await Promise.resolve();
    expect(results).toEqual([{ importRunning: false }]);
  });

  it('should keep importing after the modal is closed', async () => {
    vi.useFakeTimers();
    upload.mockReturnValue(of({ status: 202, body: 'progress-uuid' }));
    checkProgress.mockReturnValue(
      of({ state: 'started', totalCount: 10, finishedCount: 3 }),
    );
    const { component, results, summaries } = await openWithFile();

    component.finish();
    await vi.waitFor(() => {
      expect(component.progressStatus).not.toBeNull();
    });

    component.openChanged(false);
    // `openModal` resolves its promise, so the result arrives a microtask later
    await Promise.resolve();
    await Promise.resolve();
    expect(results).toEqual([{ importRunning: true }]);

    // reopening shows the running import rather than a fresh form
    component.reset();
    expect(component.uploading).toBe(true);

    checkProgress.mockReturnValue(
      of({
        state: 'finished',
        totalCount: 10,
        finishedCount: 10,
        failedCount: 1,
        failedFeeds: [{ feedUrl: 'http://example.com/rss', title: null }],
      }),
    );
    vi.advanceTimersByTime(2000);

    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.shownInModal).toBe(false);
    expect(component.uploading).toBe(false);
  });

  it('should report a null count when the subscription count fails', async () => {
    upload.mockReturnValue(of({ status: 204, body: null }));
    query.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    const { component, summaries } = await openWithFile();

    component.finish();

    await vi.waitFor(() => {
      expect(summaries).toHaveLength(1);
    });
    expect(summaries[0]?.addedCount).toBeNull();
  });
});

describe('describeImportSummary', () => {
  it('should describe an import with no new feeds', () => {
    expect(
      describeImportSummary({
        addedCount: 0,
        failedFeeds: [],
        shownInModal: false,
      }),
    ).toBe(
      'OPML import finished. You were already subscribed to every feed in the file.',
    );
  });

  it('should describe new feeds', () => {
    expect(
      describeImportSummary({
        addedCount: 1,
        failedFeeds: [],
        shownInModal: false,
      }),
    ).toBe('OPML import finished. Subscribed to 1 new feed.');
  });

  it('should list at most five failed feeds', () => {
    const failedFeeds = Array.from({ length: 7 }, (_, i) => ({
      feedUrl: `http://example.com/${i}`,
      title: i === 0 ? 'First' : null,
    }));
    expect(
      describeImportSummary({
        addedCount: 2,
        failedFeeds,
        shownInModal: false,
      }),
    ).toBe(
      'OPML import finished. Subscribed to 2 new feeds. 7 feeds could not be loaded: ' +
        'First, http://example.com/1, http://example.com/2, http://example.com/3, http://example.com/4 and 2 more.',
    );
  });
});
