import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs/operators';
import { z } from 'zod';

import { ConfigService } from '@app/services/config.service';

const ZChallengeResponse = z.object({
  challenge: z
    .object({
      // loose, because the solution must send back everything that was signed
      parameters: z.looseObject({
        algorithm: z.string(),
        nonce: z.string(),
        salt: z.string(),
        cost: z.number(),
        keyLength: z.number(),
        keyPrefix: z.string(),
        expiresAt: z.number(),
      }),
      signature: z.string(),
    })
    .nullable(),
});

export type Challenge = NonNullable<
  z.infer<typeof ZChallengeResponse>['challenge']
>;

@Injectable({
  providedIn: 'root',
})
export class RegistrationService {
  private http = inject(HttpClient);

  private readonly apiHost: string;

  constructor() {
    const configService = inject(ConfigService);

    const apiHost = configService.get<string>('apiHost');
    if (typeof apiHost !== 'string') {
      throw new Error('apiHost malformed');
    }

    this.apiHost = apiHost;
  }

  /** Emits `null` if the server doesn't require a challenge */
  getChallenge() {
    return this.http
      .get<unknown>(`${this.apiHost}/api/registration/challenge`)
      .pipe(map(retObj => ZChallengeResponse.parse(retObj).challenge));
  }

  register(email: string, password: string, altcha: string | null) {
    return this.http.post<void>(`${this.apiHost}/api/registration`, {
      email,
      password,
      ...(altcha !== null ? { altcha } : {}),
    });
  }

  verifyEmail(key: string) {
    return this.http.post<void>(
      `${this.apiHost}/api/registration/verifyemail`,
      {
        key,
      },
    );
  }

  resendEmailVerification(email: string) {
    return this.http.post<void>(
      `${this.apiHost}/api/registration/resendemail`,
      {
        email,
      },
    );
  }
}
