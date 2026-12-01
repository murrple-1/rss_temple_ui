import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { CookieService } from 'ngx-cookie-service';
import { map } from 'rxjs/operators';
import { z } from 'zod';

import { ConfigService } from '@app/services/config.service';
import {
  CommonOptions,
  toHeaders as commonToHeaders,
} from '@app/services/data/common.interface';
import { createCSRFTokenFnWithService } from '@app/services/data/csrftoken.lib';

const ZFailedFeed = z.object({
  feedUrl: z.string(),
  // the title from the OPML file, if it had one
  title: z.string().nullable(),
});

export type FailedFeed = z.infer<typeof ZFailedFeed>;

const ZProgressInterface = z.object({
  state: z.enum(['notstarted', 'started', 'finished']),
  totalCount: z.number(),
  finishedCount: z.number(),
  // older backends do not report failures
  failedCount: z.number().default(0),
  failedFeeds: z.array(ZFailedFeed).default([]),
});

export type ProgressInterface = z.infer<typeof ZProgressInterface>;

@Injectable({
  providedIn: 'root',
})
export class ProgressService {
  private http = inject(HttpClient);
  private cookieService = inject(CookieService);

  private readonly apiHost: string;

  constructor() {
    const configService = inject(ConfigService);

    const apiHost = configService.get<string>('apiHost');
    if (typeof apiHost !== 'string') {
      throw new Error('apiHost malformed');
    }

    this.apiHost = apiHost;
  }

  checkProgress(uuid: string, options: CommonOptions = {}) {
    const headers = commonToHeaders(
      options,
      createCSRFTokenFnWithService(this.cookieService),
    );

    return this.http
      .get<unknown>(`${this.apiHost}/api/feed/subscribe/progress/${uuid}`, {
        headers,
        withCredentials: true,
      })
      .pipe(map(retObj => ZProgressInterface.parse(retObj)));
  }
}
