// Placeholder that the other *Options interfaces extend; options shared by all requests go here.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface CommonOptions {}

export function toHeaders(_options: CommonOptions, csrfTokenFn: () => string) {
  const headers: Record<string, string | string[]> = {};

  const csrfToken = csrfTokenFn();
  if (csrfToken) {
    headers['X-CSRFToken'] = csrfToken;
  }

  return headers;
}
