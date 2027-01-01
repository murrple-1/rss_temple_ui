import { HttpErrorResponse } from '@angular/common/http';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ClarityModule } from '@clr/angular';
import { of, throwError } from 'rxjs';
import { take } from 'rxjs/operators';
import {
  type MockedObject,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { InfoModalComponent } from '@app/components/shared/info-modal/info-modal.component';
import { EmailValidatorDirective } from '@app/directives/email-validator.directive';
import { PasswordValidatorDirective } from '@app/directives/password-validator.directive';
import { PasswordsMatchValidatorDirective } from '@app/directives/passwords-match-validator.directive';
import { AppAlertsService } from '@app/services';
import { AppAlertDescriptor } from '@app/services/app-alerts.service';
import { RegistrationService } from '@app/services/data';
import type { Challenge } from '@app/services/data/registration.service';
import { MockActivatedRoute } from '@app/test/activatedroute.mock';

import { AltchaComponent } from './altcha/altcha.component';
import { RegisterComponent } from './register.component';

@Component({ template: '' })
class MockComponent {}

@Component({ selector: 'app-altcha', template: '' })
class StubAltchaComponent {
  @Input()
  challenge?: Challenge;

  @Output()
  readonly solved = new EventEmitter<string | null>();

  @Output()
  readonly expired = new EventEmitter<void>();

  @Output()
  readonly failed = new EventEmitter<unknown>();
}

const CHALLENGE: Challenge = {
  parameters: {
    algorithm: 'PBKDF2/SHA-256',
    nonce: '00',
    salt: '00',
    cost: 1,
    keyLength: 32,
    keyPrefix: '00',
    expiresAt: 0,
  },
  signature: 'signature',
};

function getAltcha(componentFixture: ComponentFixture<RegisterComponent>) {
  return componentFixture.debugElement.query(By.directive(StubAltchaComponent))
    ?.componentInstance as StubAltchaComponent | undefined;
}

function solveChallenge(componentFixture: ComponentFixture<RegisterComponent>) {
  const altcha = getAltcha(componentFixture);
  if (altcha === undefined) {
    throw new Error('altcha undefined');
  }
  altcha.solved.emit('payload');
}

async function fillForm(componentFixture: ComponentFixture<RegisterComponent>) {
  componentFixture.detectChanges();
  await componentFixture.whenStable();

  for (const [name, value] of [
    ['email', 'test@test.com'],
    ['password', 'Password1!'],
    ['passwordCheck', 'Password1!'],
  ]) {
    const input = componentFixture.debugElement.query(
      By.css(`input[name="${name}"]`),
    ).nativeElement as HTMLInputElement;
    input.value = value ?? '';
    input.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();
  }
}

async function submit(componentFixture: ComponentFixture<RegisterComponent>) {
  const button = componentFixture.debugElement.query(
    By.css('button[type="submit"]'),
  ).nativeElement as HTMLButtonElement;
  button.click();
  componentFixture.detectChanges();
  await componentFixture.whenStable();
}

describe('RegisterComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        FormsModule,
        // TODO should be replacable when Clarity v18\+ is released/used
        BrowserAnimationsModule,
        ClarityModule,
        RouterModule.forRoot([
          {
            path: 'login',
            component: MockComponent,
          },
        ]),
        RegisterComponent,
        EmailValidatorDirective,
        PasswordValidatorDirective,
        PasswordsMatchValidatorDirective,
        InfoModalComponent,
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useClass: MockActivatedRoute,
        },
        {
          provide: RegistrationService,
          useValue: {
            getChallenge: vi
              .fn()
              .mockName('RegistrationService.getChallenge')
              .mockImplementation(() => of({ ...CHALLENGE })),
            register: vi.fn().mockName('RegistrationService.register'),
          },
        },
      ],
    })
      .overrideComponent(RegisterComponent, {
        remove: { imports: [AltchaComponent] },
        add: { imports: [StubAltchaComponent] },
      })
      .compileComponents();
  });

  it('should create the component', async () => {
    const componentFixture = TestBed.createComponent(RegisterComponent);
    const component = componentFixture.componentInstance;
    expect(component).toBeTruthy();
    componentFixture.detectChanges();
    await componentFixture.whenStable();
  });

  it('should handle missing email', async () => {
    const componentFixture = TestBed.createComponent(RegisterComponent);
    const component = componentFixture.componentInstance;
    const debugElement = componentFixture.debugElement;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const emailInput = debugElement.query(By.css('input[type="email"]'))
      .nativeElement as HTMLInputElement;
    emailInput.value = '';
    emailInput.dispatchEvent(new Event('input'));
    await componentFixture.whenStable();

    const passwordInput = debugElement.query(
      By.css('input[type="password"][name="password"]'),
    ).nativeElement as HTMLInputElement;
    passwordInput.value = 'Password1!';
    passwordInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordCheckInput = debugElement.query(
      By.css('input[type="password"][name="passwordCheck"]'),
    ).nativeElement as HTMLInputElement;
    passwordCheckInput.value = 'Password1!';
    passwordCheckInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const loginButton = debugElement.query(By.css('button[type="submit"]'))
      .nativeElement as HTMLButtonElement;
    loginButton.click();
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    expect(component.registerForm?.controls['email']?.errors ?? {}).toEqual(
      expect.objectContaining({
        required: expect.anything(),
      }),
    );
  });

  it('should handle malformed email', async () => {
    const componentFixture = TestBed.createComponent(RegisterComponent);
    const component = componentFixture.componentInstance;
    const debugElement = componentFixture.debugElement;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const emailInput = debugElement.query(
      By.css('input[type="email"][name="email"]'),
    ).nativeElement as HTMLInputElement;
    emailInput.value = 'bademail';
    emailInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordInput = debugElement.query(
      By.css('input[type="password"][name="password"]'),
    ).nativeElement as HTMLInputElement;
    passwordInput.value = 'Password1!';
    passwordInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordCheckInput = debugElement.query(
      By.css('input[type="password"][name="passwordCheck"]'),
    ).nativeElement as HTMLInputElement;
    passwordCheckInput.value = 'Password1!';
    passwordCheckInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const loginButton = debugElement.query(By.css('button[type="submit"]'))
      .nativeElement as HTMLButtonElement;
    loginButton.click();
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    expect(component.registerForm?.controls['email']?.errors).toEqual(
      expect.objectContaining({
        invalidemail: expect.anything(),
      }),
    );
  });

  it('should handle mismatched passwords', async () => {
    const componentFixture = TestBed.createComponent(RegisterComponent);
    const component = componentFixture.componentInstance;
    const debugElement = componentFixture.debugElement;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const emailInput = debugElement.query(By.css('input[type="email"]'))
      .nativeElement as HTMLInputElement;
    emailInput.value = 'test@test.com';
    emailInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordInput = debugElement.query(
      By.css('input[type="password"][name="password"]'),
    ).nativeElement as HTMLInputElement;
    passwordInput.value = 'Password1!';
    passwordInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordCheckInput = debugElement.query(
      By.css('input[type="password"][name="passwordCheck"]'),
    ).nativeElement as HTMLInputElement;
    passwordCheckInput.value = 'Password2!';
    passwordCheckInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const loginButton = debugElement.query(By.css('button[type="submit"]'))
      .nativeElement as HTMLButtonElement;
    loginButton.click();
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    expect(component.registerForm?.errors ?? {}).toEqual(
      expect.objectContaining({
        passwordsdonotmatch: expect.anything(),
      }),
    );
  });

  it('should handle missing password', async () => {
    const componentFixture = TestBed.createComponent(RegisterComponent);
    const component = componentFixture.componentInstance;
    const debugElement = componentFixture.debugElement;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const emailInput = debugElement.query(By.css('input[type="email"]'))
      .nativeElement as HTMLInputElement;
    emailInput.value = 'test@test.com';
    emailInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordInput = debugElement.query(
      By.css('input[type="password"][name="password"]'),
    ).nativeElement as HTMLInputElement;
    passwordInput.value = '';
    passwordInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordCheckInput = debugElement.query(
      By.css('input[type="password"][name="passwordCheck"]'),
    ).nativeElement as HTMLInputElement;
    passwordCheckInput.value = '';
    passwordCheckInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const loginButton = debugElement.query(By.css('button[type="submit"]'))
      .nativeElement as HTMLButtonElement;
    loginButton.click();
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    expect(component.registerForm?.controls['password']?.errors ?? {}).toEqual(
      expect.objectContaining({
        required: expect.anything(),
      }),
    );
    expect(
      component.registerForm?.controls['passwordCheck']?.errors ?? {},
    ).toEqual(
      expect.objectContaining({
        required: expect.anything(),
      }),
    );
  });

  it('should handle malformed password', async () => {
    const componentFixture = TestBed.createComponent(RegisterComponent);
    const component = componentFixture.componentInstance;
    const debugElement = componentFixture.debugElement;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const emailInput = debugElement.query(By.css('input[type="email"]'))
      .nativeElement as HTMLInputElement;
    emailInput.value = 'test@test.com';
    emailInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordInput = debugElement.query(
      By.css('input[type="password"][name="password"]'),
    ).nativeElement as HTMLInputElement;
    const passwordCheckInput = debugElement.query(
      By.css('input[type="password"][name="passwordCheck"]'),
    ).nativeElement as HTMLInputElement;
    const loginButton = debugElement.query(By.css('button[type="submit"]'))
      .nativeElement as HTMLButtonElement;

    const runMalformedPasswordTest = async (
      passwordText: string,
      errorKey: string,
    ) => {
      passwordInput.value = passwordText;
      passwordInput.dispatchEvent(new Event('input'));
      componentFixture.detectChanges();
      await componentFixture.whenStable();

      passwordCheckInput.value = passwordText;
      passwordCheckInput.dispatchEvent(new Event('input'));
      componentFixture.detectChanges();
      await componentFixture.whenStable();

      loginButton.click();
      componentFixture.detectChanges();
      await componentFixture.whenStable();

      expect(
        component.registerForm?.controls['password']?.errors ?? {},
      ).toEqual(
        expect.objectContaining({
          [errorKey]: expect.anything(),
        }),
      );
    };

    await runMalformedPasswordTest('Ab1!', 'minlength');
    await runMalformedPasswordTest('PASSWORD1!', 'nolowercase');
    await runMalformedPasswordTest('password1!', 'nouppercase');
    await runMalformedPasswordTest('Password!', 'nodigit');
    await runMalformedPasswordTest('Password1', 'nospecialcharacter');
  });

  it('should register', async () => {
    const mockRegistrationService = TestBed.inject(
      RegistrationService,
    ) as MockedObject<RegistrationService>;
    mockRegistrationService.register.mockReturnValue(of(undefined));

    const componentFixture = TestBed.createComponent(RegisterComponent);
    const debugElement = componentFixture.debugElement;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const emailInput = debugElement.query(By.css('input[type="email"]'))
      .nativeElement as HTMLInputElement;
    emailInput.value = 'test@test.com';
    emailInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordInput = debugElement.query(
      By.css('input[type="password"][name="password"]'),
    ).nativeElement as HTMLInputElement;
    passwordInput.value = 'Password1!';
    passwordInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordCheckInput = debugElement.query(
      By.css('input[type="password"][name="passwordCheck"]'),
    ).nativeElement as HTMLInputElement;
    passwordCheckInput.value = 'Password1!';
    passwordCheckInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    solveChallenge(componentFixture);
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const loginButton = debugElement.query(By.css('button[type="submit"]'))
      .nativeElement as HTMLButtonElement;
    loginButton.click();
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    expect(componentFixture.componentInstance.infoModal?.open).toBe(true);
  });

  it('should handle registration errors: cannot connect', async () => {
    const mockRegistrationService = TestBed.inject(
      RegistrationService,
    ) as MockedObject<RegistrationService>;
    mockRegistrationService.register.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 0,
          }),
      ),
    );
    vi.spyOn(console, 'error');
    const appAlertService = TestBed.inject(AppAlertsService);
    const appAlertEmitPromise = new Promise<AppAlertDescriptor>(resolve => {
      appAlertService.appAlertDescriptor$.pipe(take(1)).subscribe({
        next: event => {
          resolve(event);
        },
      });
    });

    const componentFixture = TestBed.createComponent(RegisterComponent);
    const debugElement = componentFixture.debugElement;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const emailInput = debugElement.query(By.css('input[type="email"]'))
      .nativeElement as HTMLInputElement;
    emailInput.value = 'test@test.com';
    emailInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordInput = debugElement.query(
      By.css('input[type="password"][name="password"]'),
    ).nativeElement as HTMLInputElement;
    passwordInput.value = 'Password1!';
    passwordInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordCheckInput = debugElement.query(
      By.css('input[type="password"][name="passwordCheck"]'),
    ).nativeElement as HTMLInputElement;
    passwordCheckInput.value = 'Password1!';
    passwordCheckInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    solveChallenge(componentFixture);
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const loginButton = debugElement.query(By.css('button[type="submit"]'))
      .nativeElement as HTMLButtonElement;
    loginButton.click();
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    await expect(appAlertEmitPromise).resolves.toEqual(
      expect.objectContaining({
        text: expect.stringMatching(/Unable to connect to server/),
      }),
    );
  });

  it('should handle registration errors: email already in use', async () => {
    const mockRegistrationService = TestBed.inject(
      RegistrationService,
    ) as MockedObject<RegistrationService>;
    mockRegistrationService.register.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
          }),
      ),
    );
    const appAlertService = TestBed.inject(AppAlertsService);
    const appAlertEmitPromise = new Promise<AppAlertDescriptor>(resolve => {
      appAlertService.appAlertDescriptor$.pipe(take(1)).subscribe({
        next: event => {
          resolve(event);
        },
      });
    });

    const componentFixture = TestBed.createComponent(RegisterComponent);
    const debugElement = componentFixture.debugElement;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const emailInput = debugElement.query(By.css('input[type="email"]'))
      .nativeElement as HTMLInputElement;
    emailInput.value = 'test@test.com';
    emailInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordInput = debugElement.query(
      By.css('input[type="password"][name="password"]'),
    ).nativeElement as HTMLInputElement;
    passwordInput.value = 'Password1!';
    passwordInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordCheckInput = debugElement.query(
      By.css('input[type="password"][name="passwordCheck"]'),
    ).nativeElement as HTMLInputElement;
    passwordCheckInput.value = 'Password1!';
    passwordCheckInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    solveChallenge(componentFixture);
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const loginButton = debugElement.query(By.css('button[type="submit"]'))
      .nativeElement as HTMLButtonElement;
    loginButton.click();
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    await expect(appAlertEmitPromise).resolves.toEqual(
      expect.objectContaining({
        text: expect.stringMatching(/Email already in use/),
      }),
    );
  });

  it('should handle registration errors: rejected password', async () => {
    const mockRegistrationService = TestBed.inject(
      RegistrationService,
    ) as MockedObject<RegistrationService>;
    mockRegistrationService.register.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 422,
            error: { password: ['This password is too common.'] },
          }),
      ),
    );
    const appAlertService = TestBed.inject(AppAlertsService);
    const appAlertEmitPromise = new Promise<AppAlertDescriptor>(resolve => {
      appAlertService.appAlertDescriptor$.pipe(take(1)).subscribe({
        next: event => {
          resolve(event);
        },
      });
    });

    const componentFixture = TestBed.createComponent(RegisterComponent);
    const debugElement = componentFixture.debugElement;
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const emailInput = debugElement.query(By.css('input[type="email"]'))
      .nativeElement as HTMLInputElement;
    emailInput.value = 'test@test.com';
    emailInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordInput = debugElement.query(
      By.css('input[type="password"][name="password"]'),
    ).nativeElement as HTMLInputElement;
    passwordInput.value = 'Password1!';
    passwordInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const passwordCheckInput = debugElement.query(
      By.css('input[type="password"][name="passwordCheck"]'),
    ).nativeElement as HTMLInputElement;
    passwordCheckInput.value = 'Password1!';
    passwordCheckInput.dispatchEvent(new Event('input'));
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    solveChallenge(componentFixture);
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const loginButton = debugElement.query(By.css('button[type="submit"]'))
      .nativeElement as HTMLButtonElement;
    loginButton.click();
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    await expect(appAlertEmitPromise).resolves.toEqual(
      expect.objectContaining({
        text: expect.stringMatching(/This password is too common\./),
      }),
    );
  });

  describe('challenge', () => {
    let registrationService: MockedObject<RegistrationService>;
    let alerts: AppAlertDescriptor[];

    beforeEach(() => {
      registrationService = TestBed.inject(
        RegistrationService,
      ) as MockedObject<RegistrationService>;
      registrationService.register.mockReturnValue(of(undefined));

      alerts = [];
      TestBed.inject(AppAlertsService).appAlertDescriptor$.subscribe(alert =>
        alerts.push(alert),
      );
    });

    it('should send the solution', async () => {
      const componentFixture = TestBed.createComponent(RegisterComponent);
      await fillForm(componentFixture);
      solveChallenge(componentFixture);
      await submit(componentFixture);

      expect(registrationService.register).toHaveBeenCalledExactlyOnceWith(
        'test@test.com',
        'Password1!',
        'payload',
      );
    });

    it('should not register before it is solved', async () => {
      const componentFixture = TestBed.createComponent(RegisterComponent);
      await fillForm(componentFixture);
      await submit(componentFixture);

      expect(registrationService.register).not.toHaveBeenCalled();
      expect(alerts.map(alert => alert.key)).toEqual(['altcha-pending']);
    });

    it('should register without one if the server requires none', async () => {
      registrationService.getChallenge.mockReturnValue(of(null));

      const componentFixture = TestBed.createComponent(RegisterComponent);
      await fillForm(componentFixture);
      expect(getAltcha(componentFixture)).toBeUndefined();
      await submit(componentFixture);

      expect(registrationService.register).toHaveBeenCalledExactlyOnceWith(
        'test@test.com',
        'Password1!',
        null,
      );
    });

    it('should get a new one after a registration error', async () => {
      registrationService.register.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 422,
              error: { altcha: 'invalid' },
            }),
        ),
      );

      const componentFixture = TestBed.createComponent(RegisterComponent);
      await fillForm(componentFixture);
      solveChallenge(componentFixture);
      await submit(componentFixture);

      expect(alerts.map(alert => alert.text)).toEqual([
        'Verification failed: Please try again',
      ]);
      expect(registrationService.getChallenge).toHaveBeenCalledTimes(2);
      expect(componentFixture.componentInstance.altcha).toBeNull();
    });

    it('should get a new one when it expires', async () => {
      const componentFixture = TestBed.createComponent(RegisterComponent);
      await fillForm(componentFixture);
      getAltcha(componentFixture)?.expired.emit();

      expect(registrationService.getChallenge).toHaveBeenCalledTimes(2);
    });

    it('should offer a retry if it fails to load', async () => {
      registrationService.getChallenge.mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 429 })),
      );

      const componentFixture = TestBed.createComponent(RegisterComponent);
      await fillForm(componentFixture);
      expect(alerts.map(alert => alert.key)).toEqual(['throttled']);
      expect(getAltcha(componentFixture)).toBeUndefined();

      const retryButton = componentFixture.debugElement
        .queryAll(By.css('button[type="button"]'))
        .map(debugElement => debugElement.nativeElement as HTMLButtonElement)
        .find(button => button.textContent?.includes('Retry verification'));
      retryButton?.click();
      componentFixture.detectChanges();
      await componentFixture.whenStable();

      expect(getAltcha(componentFixture)).toBeDefined();
    });

    it('should keep the solution if the server did not get to use it', async () => {
      registrationService.register.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 429 })),
      );

      const componentFixture = TestBed.createComponent(RegisterComponent);
      await fillForm(componentFixture);
      solveChallenge(componentFixture);
      await submit(componentFixture);

      expect(alerts.map(alert => alert.key)).toEqual(['throttled']);
      expect(registrationService.getChallenge).toHaveBeenCalledTimes(1);
      expect(componentFixture.componentInstance.altcha).toBe('payload');
    });

    it('should stop getting new ones if they keep expiring', async () => {
      const componentFixture = TestBed.createComponent(RegisterComponent);
      await fillForm(componentFixture);

      for (let i = 0; i < 3; i++) {
        getAltcha(componentFixture)?.expired.emit();
        componentFixture.detectChanges();
        await componentFixture.whenStable();
      }

      expect(registrationService.getChallenge).toHaveBeenCalledTimes(3);
      expect(alerts.map(alert => alert.key)).toEqual(['altcha-expired']);
      expect(getAltcha(componentFixture)).toBeUndefined();

      await submit(componentFixture);
      expect(registrationService.register).not.toHaveBeenCalled();
      expect(alerts.map(alert => alert.key)).toEqual([
        'altcha-expired',
        'altcha-failed',
      ]);

      const retryButton = componentFixture.debugElement
        .queryAll(By.css('button[type="button"]'))
        .map(debugElement => debugElement.nativeElement as HTMLButtonElement)
        .find(button => button.textContent?.includes('Retry verification'));
      retryButton?.click();
      componentFixture.detectChanges();
      await componentFixture.whenStable();

      expect(registrationService.getChallenge).toHaveBeenCalledTimes(4);
      expect(getAltcha(componentFixture)).toBeDefined();
    });

    it('should keep getting new ones if each was solved before it expired', async () => {
      const componentFixture = TestBed.createComponent(RegisterComponent);
      await fillForm(componentFixture);

      for (let i = 0; i < 4; i++) {
        solveChallenge(componentFixture);
        getAltcha(componentFixture)?.expired.emit();
        componentFixture.detectChanges();
        await componentFixture.whenStable();
      }

      expect(registrationService.getChallenge).toHaveBeenCalledTimes(5);
      expect(alerts).toEqual([]);
      expect(getAltcha(componentFixture)).toBeDefined();
    });

    it('should offer a retry if it cannot be solved', async () => {
      const componentFixture = TestBed.createComponent(RegisterComponent);
      await fillForm(componentFixture);
      vi.spyOn(console, 'error').mockImplementation(() => undefined);

      getAltcha(componentFixture)?.failed.emit(new Error('unsolved'));
      componentFixture.detectChanges();
      await componentFixture.whenStable();

      expect(alerts.map(alert => alert.key)).toEqual(['unknown-error']);
      expect(getAltcha(componentFixture)).toBeUndefined();
      expect(componentFixture.componentInstance.challengeFailed).toBe(true);
    });
  });
});
