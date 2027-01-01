import {
  CUSTOM_ELEMENTS_SCHEMA,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  ViewChild,
  ViewEncapsulation,
  inject,
} from '@angular/core';
import type { Challenge, State } from 'altcha/types';
import type { AltchaWidgetElement } from 'altcha/types/generic';

import { LOAD_ALTCHA } from './load-altcha';

/**
 * Solves a proof-of-work challenge in the background, and shows its progress.
 */
@Component({
  selector: 'app-altcha',
  templateUrl: './altcha.component.html',
  styleUrls: ['./altcha.component.scss'],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  encapsulation: ViewEncapsulation.None,
})
export class AltchaComponent implements OnChanges, OnDestroy {
  private loadAltcha = inject(LOAD_ALTCHA);

  @Input({ required: true })
  challenge!: Challenge;

  /** The solution, or `null` while there isn't a usable one */
  @Output()
  readonly solved = new EventEmitter<string | null>();

  /** The challenge can't be used anymore, and needs to be replaced */
  @Output()
  readonly expired = new EventEmitter<void>();

  /** The widget couldn't be loaded, or it couldn't solve the challenge */
  @Output()
  readonly failed = new EventEmitter<unknown>();

  @ViewChild('widget', { static: true })
  widget!: ElementRef<AltchaWidgetElement>;

  private destroyed = false;

  ngOnChanges() {
    void this.solve(this.challenge);
  }

  ngOnDestroy() {
    this.destroyed = true;
    // stops the workers. The method is missing until the widget is loaded
    this.widget.nativeElement.reset?.();
  }

  private async solve(challenge: Challenge) {
    try {
      await this.loadAltcha();
      if (this.destroyed) {
        return;
      }
      const widget = this.widget.nativeElement;
      await widget.configure({ challenge, hideFooter: true, hideLogo: true });
      if (!this.destroyed && challenge === this.challenge) {
        await widget.verify();
      }
    } catch (error: unknown) {
      if (!this.destroyed) {
        this.failed.emit(error);
      }
    }
  }

  onStateChange(event: Event) {
    const { payload, state } = (
      event as CustomEvent<{ payload: string | null; state: `${State}` }>
    ).detail;
    this.solved.emit(state === 'verified' ? payload : null);
    if (state === 'expired') {
      this.expired.emit();
    } else if (state === 'error') {
      // `verify()` doesn't reject. The widget logs the cause to the console
      this.failed.emit(new Error('The challenge could not be solved'));
    }
  }
}
