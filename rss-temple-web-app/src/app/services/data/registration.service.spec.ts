import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ConfigService } from '@app/services';
import {
  MOCK_CONFIG_SERVICE_CONFIG,
  MockConfigService,
} from '@app/test/config.service.mock';

import { RegistrationService } from './registration.service';

describe('RegistrationService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: MOCK_CONFIG_SERVICE_CONFIG,
          useValue: {
            apiHost: '',
          },
        },
        {
          provide: ConfigService,
          useClass: MockConfigService,
        },
      ],
    });
  });

  afterEach(() => {
    const httpTesting = TestBed.inject(HttpTestingController);
    httpTesting.verify();
  });

  it('should register', async () => {
    const httpTesting = TestBed.inject(HttpTestingController);
    const registrationService = TestBed.inject(RegistrationService);

    const registerPromise = firstValueFrom(
      registrationService.register('test@test.com', 'password', 'altcha'),
      { defaultValue: undefined },
    );

    const req = httpTesting.expectOne({
      url: '/api/registration',
      method: 'POST',
    });
    expect(req.request.body).toEqual(
      expect.objectContaining({
        email: expect.any(String),
        password: expect.any(String),
        altcha: 'altcha',
      }),
    );
    req.flush(null);

    await expect(registerPromise).resolves.not.toThrow();
  });

  it('should get a challenge, with everything that was signed', async () => {
    const httpTesting = TestBed.inject(HttpTestingController);
    const registrationService = TestBed.inject(RegistrationService);
    const challenge = {
      parameters: {
        algorithm: 'PBKDF2/SHA-256',
        nonce: '00',
        salt: '00',
        cost: 5000,
        keyLength: 32,
        keyPrefix: '00',
        expiresAt: 1,
        unknownParameter: 'kept',
      },
      signature: '00',
    };

    const challengePromise = firstValueFrom(registrationService.getChallenge());
    httpTesting.expectOne('/api/registration/challenge').flush({ challenge });

    await expect(challengePromise).resolves.toEqual(challenge);
  });

  it('should handle a server that requires no challenge', async () => {
    const httpTesting = TestBed.inject(HttpTestingController);
    const registrationService = TestBed.inject(RegistrationService);

    const challengePromise = firstValueFrom(registrationService.getChallenge());
    httpTesting
      .expectOne('/api/registration/challenge')
      .flush({ challenge: null });

    await expect(challengePromise).resolves.toBeNull();
  });
});
