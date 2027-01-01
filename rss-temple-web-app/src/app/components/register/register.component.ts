import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  ClrAccordionModule,
  ClrAlertModule,
  ClrCommonFormsModule,
  ClrConditionalModule,
  ClrDatagridModule,
  ClrIconModule,
  ClrInputModule,
  ClrLoadingButtonModule,
  ClrLoadingModule,
  ClrLoadingState,
} from '@clr/angular';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { z } from 'zod';

import {
  InfoModalComponent,
  openModal as openInfoModal,
} from '@app/components/shared/info-modal/info-modal.component';
import { EmailValidatorDirective } from '@app/directives/email-validator.directive';
import { PasswordValidatorDirective } from '@app/directives/password-validator.directive';
import { PasswordsMatchValidatorDirective } from '@app/directives/passwords-match-validator.directive';
import {
  MinLength as PasswordMinLength,
  SpecialCharacters as PasswordSpecialCharacters,
  passwordRejectedText,
  passwordRequirementsTextHtml,
} from '@app/libs/password.lib';
import { AppAlertsService, ModalOpenService } from '@app/services';
import { RegistrationService } from '@app/services/data';
import type { Challenge } from '@app/services/data/registration.service';

import { AltchaComponent } from './altcha/altcha.component';

const Z422Error = z.record(z.string(), z.unknown());

/**
 * How many challenges in a row may expire unsolved before the page stops
 * asking for another. A device whose clock is far ahead sees every challenge
 * as expired at once.
 */
const MAX_EXPIRED_CHALLENGES = 2;

@Component({
  templateUrl: './register.component.html',
  styleUrls: ['./register.component.scss'],
  imports: [
    FormsModule,
    ClrCommonFormsModule,
    PasswordsMatchValidatorDirective,
    ClrInputModule,
    EmailValidatorDirective,
    PasswordValidatorDirective,
    ClrAccordionModule,
    ClrDatagridModule,
    ClrConditionalModule,
    ClrIconModule,
    ClrAlertModule,
    ClrLoadingButtonModule,
    ClrLoadingModule,
    RouterLink,
    InfoModalComponent,
    AltchaComponent,
  ],
})
export class RegisterComponent implements OnInit, OnDestroy {
  private router = inject(Router);
  private zone = inject(NgZone);
  private registrationService = inject(RegistrationService);
  private appAlertsService = inject(AppAlertsService);
  private modalOpenService = inject(ModalOpenService);

  readonly passwordHelperTextHtml = passwordRequirementsTextHtml('en');
  readonly passwordMinLength = PasswordMinLength;
  readonly passwordSpecialCharacters = PasswordSpecialCharacters.join('');

  email = '';
  password = '';
  passwordCheck = '';

  /** `null` if the server doesn't require one, `undefined` until it is known */
  challenge: Challenge | null | undefined;
  challengeFailed = false;
  altcha: string | null = null;

  private expiredChallenges = 0;

  readonly ClrLoadingState = ClrLoadingState;
  registerButtonState = ClrLoadingState.DEFAULT;

  @ViewChild('registerForm', { static: true })
  registerForm?: NgForm;

  @ViewChild(InfoModalComponent, { static: true })
  infoModal?: InfoModalComponent;

  private readonly unsubscribe$ = new Subject<void>();

  ngOnInit() {
    this.loadChallenge();
  }

  ngOnDestroy() {
    this.unsubscribe$.next();
    this.unsubscribe$.complete();
  }

  loadChallenge() {
    this.challenge = undefined;
    this.challengeFailed = false;
    this.altcha = null;

    this.registrationService
      .getChallenge()
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe({
        next: challenge => {
          this.zone.run(() => {
            this.challenge = challenge;
          });
        },
        error: this.onChallengeError.bind(this),
      });
  }

  onChallengeSolved(altcha: string | null) {
    this.altcha = altcha;
    if (altcha !== null) {
      this.expiredChallenges = 0;
    }
  }

  onChallengeExpired() {
    this.expiredChallenges += 1;
    if (this.expiredChallenges <= MAX_EXPIRED_CHALLENGES) {
      this.loadChallenge();
      return;
    }

    this.appAlertsService.appAlertDescriptor$.next({
      autoCloseInterval: 5000,
      canClose: true,
      text: 'Verification keeps expiring: Please check the clock on your device',
      type: 'warning',
      key: 'altcha-expired',
    });

    this.challenge = undefined;
    this.challengeFailed = true;
    this.altcha = null;
  }

  onRetryChallenge() {
    this.expiredChallenges = 0;
    this.loadChallenge();
  }

  onChallengeError(error: unknown) {
    let text = 'Unknown Error';
    let type: 'danger' | 'warning' = 'danger';
    let key = 'unknown-error';
    if (error instanceof HttpErrorResponse && error.status === 0) {
      text = 'Unable to connect to server';
      key = 'unable-to-connect';
    } else if (error instanceof HttpErrorResponse && error.status === 429) {
      text = 'Request throttled: Please try again in a few minutes';
      type = 'warning';
      key = 'throttled';
    } else {
      console.error('Unknown Error', error);
    }

    this.appAlertsService.appAlertDescriptor$.next({
      autoCloseInterval: 5000,
      canClose: true,
      text,
      type,
      key,
    });

    this.zone.run(() => {
      this.challenge = undefined;
      this.challengeFailed = true;
      this.altcha = null;
    });
  }

  onRegister() {
    if (this.registerForm === undefined) {
      throw new Error();
    }

    if (this.registerForm.invalid) {
      return;
    }

    if (this.challenge !== null && this.altcha === null) {
      this.appAlertsService.appAlertDescriptor$.next({
        autoCloseInterval: 5000,
        canClose: true,
        text: this.challengeFailed
          ? 'Verification failed: Press "Retry verification" first'
          : 'Please wait for the verification to finish, then try again',
        type: 'warning',
        key: this.challengeFailed ? 'altcha-failed' : 'altcha-pending',
      });
      return;
    }

    this.registerButtonState = ClrLoadingState.LOADING;

    this.registrationService
      .register(this.email, this.password, this.altcha)
      .pipe(takeUntil(this.unsubscribe$))
      .subscribe({
        next: this.handleRegisterSuccess.bind(this),
        error: this.handleRegisterError.bind(this),
      });
  }

  private async handleRegisterSuccess() {
    const infoModalComponent = this.infoModal;
    if (infoModalComponent === undefined) {
      throw new Error('infoModalComponent undefined');
    }

    this.modalOpenService.openModal(async () => {
      await openInfoModal(
        'Registration Started',
        'You will receive an email at the address you specified with a confirmation link. ' +
          'You will be unable to login until the link has been followed.',
        'info',
        infoModalComponent,
      );
      this.router.navigate(['/login']);
    });
  }

  private handleRegisterError(error: unknown) {
    let errorMessage = 'Unknown Error';
    let key: string | null = 'unknown-error';
    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 0: {
          errorMessage = 'Unable to connect to server';
          key = 'unable-to-connect';
          break;
        }
        case 409: {
          errorMessage = 'Email already in use';
          key = null;
          break;
        }
        case 422: {
          const errorRecord = Z422Error.safeParse(error.error);
          if (errorRecord.success) {
            const keys = Object.keys(errorRecord.data);
            if (keys.includes('altcha')) {
              errorMessage = 'Verification failed: Please try again';
              key = null;
            } else if (keys.includes('password')) {
              errorMessage = passwordRejectedText(error.error);
              key = null;
            }
          }
          break;
        }
        case 429: {
          errorMessage = 'Request throttled: Please try again in a few minutes';
          key = 'throttled';
          break;
        }
      }
    }

    this.appAlertsService.appAlertDescriptor$.next({
      autoCloseInterval: 5000,
      canClose: true,
      text: errorMessage,
      type: 'danger',
      key,
    });

    this.zone.run(() => {
      this.registerButtonState = ClrLoadingState.DEFAULT;
    });

    // The server uses up the solution, whatever the error was. Unless the
    // request didn't get that far
    const solutionUnused =
      error instanceof HttpErrorResponse &&
      (error.status === 0 || error.status === 429);
    if (this.challenge !== null && !solutionUnused) {
      this.loadChallenge();
    }
  }
}
