import { Injectable } from '@angular/core';

/**
 * Holds the sidebar's feed filter text. The sidebar is re-created on navigation between pages, so the text
 * lives here to survive that. It is not persisted, so it resets on a full page reload.
 */
@Injectable()
export class FeedListFilterService {
  text = '';
}
