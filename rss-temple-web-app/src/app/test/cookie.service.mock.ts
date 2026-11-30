import { Injectable, InjectionToken, inject } from '@angular/core';
import { CookieOptions, CookieService, SameSite } from 'ngx-cookie-service';

export const MOCK_COOKIE_SERVICE_CONFIG = new InjectionToken<
  Record<string, string>
>('MOCK_COOKIE_SERVICE_CONFIG', {
  providedIn: 'root',
  factory: () => ({}),
});

@Injectable()
export class MockCookieService extends CookieService {
  mockConfig = inject(MOCK_COOKIE_SERVICE_CONFIG);

  check(name: string) {
    return this.mockConfig[name] !== undefined;
  }

  delete(
    name: string,
    _path?: string | undefined,
    _domain?: string | undefined,
    _secure?: boolean | undefined,
    _sameSite?: SameSite | undefined,
  ): void {
    delete this.mockConfig[name];
  }

  get(name: string): string {
    const v = this.mockConfig[name];
    if (v === undefined) {
      return '';
    } else {
      return v;
    }
  }

  getAll(): { [key: string]: string } {
    return this.mockConfig;
  }

  set(
    name: string,
    value: string,
    _expires?: number | Date | undefined,
    _path?: string | undefined,
    _domain?: string | undefined,
    _secure?: boolean | undefined,
    _sameSite?: SameSite | undefined,
    _partitioned?: boolean | undefined,
  ): void;
  set(name: string, value: string, options?: CookieOptions | undefined): void;
  set(
    name: unknown,
    value: unknown,
    _expires?: unknown,
    _path?: unknown,
    _domain?: unknown,
    _secure?: unknown,
    _sameSite?: unknown,
    _partitioned?: unknown,
  ): void {
    let name_: string;
    if (typeof name !== 'string') {
      name_ = String(name);
    } else {
      name_ = name;
    }

    let value_: string;
    if (typeof value !== 'string') {
      value_ = String(value);
    } else {
      value_ = value;
    }
    this.mockConfig[name_] = value_;
  }

  deleteAll(
    _path?: string | undefined,
    _domain?: string | undefined,
    _secure?: boolean | undefined,
    _sameSite?: SameSite | undefined,
  ): void {
    this.mockConfig = {};
  }
}
