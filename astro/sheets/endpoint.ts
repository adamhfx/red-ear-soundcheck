// Copy to src/pages/api/soundcheck.ts in the consuming Astro project.
import type { APIRoute } from 'astro';
import { createSheetsHandler } from '@red-ear/soundcheck-astro/sheets';

export const prerender = false;

const handle = createSheetsHandler({
  origin: 'https://www.example.com',
  webAppUrl: import.meta.env.SOUNDCHECK_SHEETS_URL,
  secret: import.meta.env.SOUNDCHECK_SHEETS_SECRET,
  experiments: {
    'quote-button-v1': 'click',
    'mobile-form-v1': 'custom',
  },
});

export const POST: APIRoute = ({ request }) => handle(request);
