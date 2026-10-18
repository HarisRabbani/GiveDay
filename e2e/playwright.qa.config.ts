// Exploratory QA sweep config — separate from the committed suite so `npm test` is unchanged.
import base from './playwright.config';
import { defineConfig } from '@playwright/test';

export default defineConfig({ ...base, testDir: './tests-qa', timeout: 300_000 });
