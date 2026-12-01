import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { RouterModule } from '@angular/router';
import { ClarityModule } from '@clr/angular';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HttpErrorService } from '@app/services';
import { OPMLService, ProgressService } from '@app/services/data';

import { OPMLModalComponent } from './opml-modal.component';

// `checkProgress` is private; the tests drive the polling through it directly.
interface WithCheckProgress {
  checkProgress(progressUuid: string): void;
}

describe('OPMLModalComponent', () => {
  let upload: ReturnType<typeof vi.fn>;
  let checkProgress: ReturnType<typeof vi.fn>;
  let handleError: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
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
});
