import fs from 'node:fs';
import path from 'node:path';
import { createElement, type ComponentType } from 'react';
import { render } from 'react-email';
import { COMPANY_KEYS } from '../src/config/companies';
import { emailTemplates, type EmailTemplateName } from '../src/emails/registry';
import { renderEmail } from '../src/emails/render';

// The React Email preview server (pnpm email:dev) shows every file with a default export under
// src/emails/templates, and serves src/emails/templates/static at /static.
const TEMPLATES_DIR = path.join(__dirname, '../src/emails/templates');

const templateNames = Object.keys(emailTemplates) as EmailTemplateName[];

/** candidateInvite is previewed from CandidateInvite.tsx. */
const entryFileName = (name: EmailTemplateName) => `${name[0].toUpperCase()}${name.slice(1)}.tsx`;

const ASSET_BASE_URL = { yesdoc: 'https://assets.yesdoc.test/email', figo: 'https://assets.figo.test/email' };

describe.each(COMPANY_KEYS)('the %s email preview', (company) => {
  it('has one entry per template', () => {
    expect(fs.readdirSync(path.join(TEMPLATES_DIR, company)).sort()).toEqual(templateNames.map(entryFileName).sort());
  });

  it.each(templateNames)('shows %s exactly as the Company sends it, with images from the preview server', async (name) => {
    const { default: Preview } = (await import(path.join(TEMPLATES_DIR, company, entryFileName(name)))) as {
      default: ComponentType;
    };
    const props = emailTemplates[name].component.PreviewProps;

    const previewed = await render(createElement(Preview));
    const sent = await renderEmail(name, { company, props: props as never });

    expect(previewed).toBe(sent.html.replaceAll(ASSET_BASE_URL[company], '/static'));
  });
});
