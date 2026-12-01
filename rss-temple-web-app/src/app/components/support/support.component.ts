import { Component, inject } from '@angular/core';
import {
  ClrAccordionModule,
  ClrConditionalModule,
  ClrDatagridModule,
  ClrIconModule,
} from '@clr/angular';
import { z } from 'zod';

import osLicenses from '@app/os-licenses.json';
import { ConfigService } from '@app/services';

interface LicenseEntry {
  name: string;
  license: string;
  repository: string | null;
}

const licenses: LicenseEntry[] = Object.entries(osLicenses)
  .filter(
    ([projectName, _details]) => !projectName.includes('rss-temple-web-app'),
  )
  .map(
    ([projectName, details]: [
      string,
      {
        licenses: string;
        repository?: string;
      },
    ]) => ({
      name: projectName.replace(/@[\d.\-A-Za-z]+$/, ''),
      license: details.licenses,
      repository: details.repository ?? null,
    }),
  );

interface Hotkey {
  key: string;
  action: string;
}

const hotkeys: Hotkey[] = [
  { key: 'J', action: 'Next article' },
  { key: 'K', action: 'Previous article' },
  { key: 'M', action: 'Toggle read / unread' },
  { key: 'N', action: 'Open article in a new tab' },
  { key: 'R', action: 'Reload the feed' },
];

const ZDonationBadge = z.object({
  href: z.url(),
  imageSrc: z.string(),
  height: z.number(),
});

interface DonationBadge {
  href: string;
  imageSrc: string;
  height: number;
}

@Component({
  templateUrl: './support.component.html',
  styleUrls: ['./support.component.scss'],
  imports: [
    ClrAccordionModule,
    ClrDatagridModule,
    ClrConditionalModule,
    ClrIconModule,
  ],
})
export class SupportComponent {
  readonly issueTrackerUrl: string;
  readonly clientRepoUrl: string;
  readonly serverRepoUrl: string;
  readonly donationBadges: DonationBadge[];
  readonly tosUrl: string | null;
  readonly privacyPolicyUrl: string | null;

  readonly licenses = licenses;
  readonly hotkeys = hotkeys;

  constructor() {
    const configService = inject(ConfigService);

    const [
      issueTrackerUrl,
      clientRepoUrl,
      serverRepoUrl,
      donationBadges_,
      tosUrl,
      privacyPolicyUrl,
    ] = configService.getMany<string>(
      'issueTrackerUrl',
      'clientRepoUrl',
      'serverRepoUrl',
      'donationBadges',
      'tosUrl',
      'privacyPolicyUrl',
    );
    if (typeof issueTrackerUrl !== 'string') {
      throw new Error('issueTrackerUrl malformed');
    }
    if (typeof clientRepoUrl !== 'string') {
      throw new Error('clientRepoUrl malformed');
    }
    if (typeof serverRepoUrl !== 'string') {
      throw new Error('serverRepoUrl malformed');
    }

    this.issueTrackerUrl = issueTrackerUrl;
    this.clientRepoUrl = clientRepoUrl;
    this.serverRepoUrl = serverRepoUrl;

    const donationBadgesSafeParse = z
      .array(ZDonationBadge)
      .safeParse(donationBadges_);

    if (donationBadgesSafeParse.success) {
      this.donationBadges = donationBadgesSafeParse.data.map(dl => ({
        href: dl.href,
        imageSrc: dl.imageSrc,
        height: dl.height,
      }));
    } else {
      this.donationBadges = [];
    }

    this.tosUrl = tosUrl ?? null;
    this.privacyPolicyUrl = privacyPolicyUrl ?? null;
  }
}
