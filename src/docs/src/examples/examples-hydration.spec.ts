import type { CustomElement } from '@xaendar/core';
import { destroyFixtures, installFakeElementInternals } from '@xaendar/core/testing';
import { hydrateFixture } from '@xaendar/ssr/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { QueryTimingComponent } from './components/queries/query-timing/query-timing.xd.component';
import { TracedDemoComponent } from './directives/conditional/traced/traced-demo.xd.component';
import { SanitizedCommentComponent } from './directives/inner-html/sanitized-comment/sanitized-comment.xd.component';
import { AdminPanelComponent } from './directives/structural/allowed-user/admin-panel.xd.component';
import { TemperatureComponent } from './essentials/signals/temperature/temperature.xd.component';
import { EffectBatchingComponent } from './signals/effects/batching/batching.xd.component';
import { UntrackedReadComponent } from './signals/untracked/untracked-read/untracked-read.xd.component';

// happy-dom has no ElementInternals, where <ex-button> keeps its role
installFakeElementInternals();

describe('the examples whose template shows what their effects write', () => {
  afterEach(() => destroyFixtures());

  // The list appears once the page is hydrated: what is written before would replace a block of the server
  it.each<new () => CustomElement>([
    QueryTimingComponent,
    TracedDemoComponent,
    SanitizedCommentComponent,
    AdminPanelComponent,
    TemperatureComponent,
    EffectBatchingComponent,
    UntrackedReadComponent
  ])('hydrates %o without rendering a block again', async component => {
    const { report, whenStable } = await hydrateFixture(component, undefined, { mismatches: 'report' });
    await whenStable();
    expect(report.mismatches.filter(({ kind }) => kind === 'warning')).toEqual([]);
  });
});
