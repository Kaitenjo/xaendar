// vite.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'src',
  test: {
    setupFiles: ['./test-setup.ts']
  }
});

// src/test-setup.ts
import { destroyFixtures } from '@xaendar/core/testing';
import { afterEach } from 'vitest';

afterEach(() => destroyFixtures());
