import { ComponentFixture, TestBed } from '@angular/core/testing';
import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Challenge } from '@app/services/data/registration.service';

import { AltchaComponent } from './altcha.component';
import { LOAD_ALTCHA } from './load-altcha';

function makeChallenge(nonce: string): Challenge {
  return {
    parameters: {
      algorithm: 'PBKDF2/SHA-256',
      nonce,
      salt: '00',
      cost: 1,
      keyLength: 32,
      keyPrefix: '00',
      expiresAt: 0,
    },
    signature: 'signature',
  };
}

interface FakeWidget extends HTMLElement {
  configure: Mock<(config: { challenge: Challenge }) => Promise<void>>;
  verify: Mock<() => Promise<null>>;
  reset: Mock<() => void>;
}

describe('AltchaComponent', () => {
  let loadAltcha: Mock<() => Promise<void>>;
  let componentFixture: ComponentFixture<AltchaComponent>;
  let widget: FakeWidget;
  let solved: (string | null)[];
  let expired: number;
  let failed: unknown[];

  /** Let the promise chain in `solve()` run */
  async function settle() {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
  }

  function dispatchState(state: string, payload: string | null = null) {
    widget.dispatchEvent(
      new CustomEvent('statechange', { detail: { payload, state } }),
    );
  }

  beforeEach(async () => {
    loadAltcha = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [AltchaComponent],
      providers: [{ provide: LOAD_ALTCHA, useValue: loadAltcha }],
    }).compileComponents();

    componentFixture = TestBed.createComponent(AltchaComponent);

    // the real element gets these methods when the widget is loaded
    widget = (componentFixture.nativeElement as HTMLElement).querySelector(
      'altcha-widget',
    ) as unknown as FakeWidget;
    widget.configure = vi
      .fn<FakeWidget['configure']>()
      .mockResolvedValue(undefined);
    widget.verify = vi.fn<FakeWidget['verify']>().mockResolvedValue(null);
    widget.reset = vi.fn<FakeWidget['reset']>();

    solved = [];
    expired = 0;
    failed = [];
    const component = componentFixture.componentInstance;
    component.solved.subscribe(payload => solved.push(payload));
    component.expired.subscribe(() => (expired += 1));
    component.failed.subscribe(error => failed.push(error));
  });

  it('should solve the challenge it is given', async () => {
    const challenge = makeChallenge('01');
    componentFixture.componentRef.setInput('challenge', challenge);
    componentFixture.detectChanges();
    await settle();

    expect(loadAltcha).toHaveBeenCalledTimes(1);
    expect(widget.configure).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ challenge }),
    );
    expect(widget.verify).toHaveBeenCalledTimes(1);
    expect(failed).toEqual([]);
  });

  it('should emit the solution only while the widget is verified', () => {
    dispatchState('verifying');
    dispatchState('verified', 'payload');
    dispatchState('unverified');

    expect(solved).toEqual([null, 'payload', null]);
    expect(expired).toBe(0);
    expect(failed).toEqual([]);
  });

  it('should say when the challenge expired', () => {
    dispatchState('expired', 'payload');

    expect(solved).toEqual([null]);
    expect(expired).toBe(1);
    expect(failed).toEqual([]);
  });

  it('should fail when the widget cannot solve the challenge', () => {
    dispatchState('error');

    expect(solved).toEqual([null]);
    expect(expired).toBe(0);
    expect(failed).toEqual([expect.any(Error)]);
  });

  it('should fail when the widget cannot be loaded', async () => {
    const error = new Error('load failed');
    loadAltcha.mockRejectedValue(error);

    componentFixture.componentRef.setInput('challenge', makeChallenge('01'));
    componentFixture.detectChanges();
    await settle();

    expect(failed).toEqual([error]);
    expect(widget.configure).not.toHaveBeenCalled();
  });

  it('should not solve a challenge that was replaced meanwhile', async () => {
    let finishFirstConfigure: () => void = () => undefined;
    widget.configure.mockReturnValueOnce(
      new Promise<void>(resolve => {
        finishFirstConfigure = resolve;
      }),
    );

    componentFixture.componentRef.setInput('challenge', makeChallenge('01'));
    componentFixture.detectChanges();
    await settle();
    expect(widget.configure).toHaveBeenCalledTimes(1);

    const secondChallenge = makeChallenge('02');
    componentFixture.componentRef.setInput('challenge', secondChallenge);
    componentFixture.detectChanges();
    await settle();
    expect(widget.configure).toHaveBeenLastCalledWith(
      expect.objectContaining({ challenge: secondChallenge }),
    );
    expect(widget.verify).toHaveBeenCalledTimes(1);

    finishFirstConfigure();
    await settle();
    expect(widget.verify).toHaveBeenCalledTimes(1);
  });

  it('should stop when it is destroyed', async () => {
    let finishLoad: () => void = () => undefined;
    loadAltcha.mockReturnValue(
      new Promise<void>(resolve => {
        finishLoad = resolve;
      }),
    );

    componentFixture.componentRef.setInput('challenge', makeChallenge('01'));
    componentFixture.detectChanges();
    componentFixture.destroy();
    expect(widget.reset).toHaveBeenCalledTimes(1);

    finishLoad();
    await settle();
    expect(widget.configure).not.toHaveBeenCalled();
    expect(widget.verify).not.toHaveBeenCalled();
    expect(failed).toEqual([]);
  });

  it('should not start solving if it is destroyed while being configured', async () => {
    let finishConfigure: () => void = () => undefined;
    widget.configure.mockReturnValue(
      new Promise<void>(resolve => {
        finishConfigure = resolve;
      }),
    );

    componentFixture.componentRef.setInput('challenge', makeChallenge('01'));
    componentFixture.detectChanges();
    await settle();
    componentFixture.destroy();

    finishConfigure();
    await settle();
    expect(widget.verify).not.toHaveBeenCalled();
  });
});
