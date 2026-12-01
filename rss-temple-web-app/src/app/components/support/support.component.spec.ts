import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { ClarityModule } from '@clr/angular';
import { describe, expect, it } from 'vitest';

import { ConfigService } from '@app/services';
import {
  MOCK_CONFIG_SERVICE_CONFIG,
  MockConfigService,
} from '@app/test/config.service.mock';

import { SupportComponent } from './support.component';

async function setup(config: Record<string, unknown> = {}) {
  await TestBed.configureTestingModule({
    imports: [
      // TODO should be replacable when Clarity v18\+ is released/used
      BrowserAnimationsModule,
      ClarityModule,
      SupportComponent,
    ],
    providers: [
      provideHttpClient(),
      {
        provide: MOCK_CONFIG_SERVICE_CONFIG,
        useValue: {
          apiHost: '',
          issueTrackerUrl: '',
          clientRepoUrl: '',
          serverRepoUrl: '',
          ...config,
        },
      },
      {
        provide: ConfigService,
        useClass: MockConfigService,
      },
    ],
  }).compileComponents();
}

describe('SupportComponent', () => {
  it('should create the component', async () => {
    await setup();
    const componentFixture = TestBed.createComponent(SupportComponent);
    const component = componentFixture.componentInstance;
    expect(component).toBeTruthy();
    componentFixture.detectChanges();
    await componentFixture.whenStable();
  });

  it('should list the keyboard shortcuts', async () => {
    await setup();
    const componentFixture = TestBed.createComponent(SupportComponent);
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const element = componentFixture.nativeElement as HTMLElement;
    const keys = Array.from(element.querySelectorAll('kbd')).map(e =>
      e.textContent?.trim(),
    );
    expect(keys).toEqual(['J', 'K', 'M', 'N', 'R']);
  });

  it('should hide the donation card when no badges are configured', async () => {
    await setup();
    const componentFixture = TestBed.createComponent(SupportComponent);
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const element = componentFixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.app--support-card').length).toBe(2);
    expect(element.textContent).not.toContain('Support the project');
  });

  it('should show the donation card when badges are configured', async () => {
    await setup({
      donationBadges: [
        {
          href: 'https://example.com/donate',
          imageSrc: '/badge.png',
          height: 30,
        },
      ],
    });
    const componentFixture = TestBed.createComponent(SupportComponent);
    componentFixture.detectChanges();
    await componentFixture.whenStable();

    const element = componentFixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.app--support-card').length).toBe(3);
    expect(
      element.querySelector('.app--donation-badges a')?.getAttribute('href'),
    ).toBe('https://example.com/donate');
  });
});
