import { COMPANIES, COMPANY_KEYS, type CompanyKey } from '../src/config/companies';
import { emailTemplates, type EmailTemplateName } from '../src/emails/registry';
import { renderEmail } from '../src/emails/render';

/** Each Company's addresses, as tests/setup/env.ts configures them. */
const ADDRESSES: Record<CompanyKey, { web: string; assets: string }> = {
  yesdoc: { web: 'https://app.yesdoc.test', assets: 'https://assets.yesdoc.test/email' },
  figo: { web: 'https://app.figo.test', assets: 'https://assets.figo.test/email' },
};

/** Any spelling of each Company's name, including inside its web or asset address. */
const NAME_PATTERN: Record<CompanyKey, RegExp> = { yesdoc: /yes\s*doc/i, figo: /figo/i };

const otherCompany = (company: CompanyKey) => COMPANY_KEYS.find((key) => key !== company)!;

const templateNames = Object.keys(emailTemplates) as EmailTemplateName[];

/** Sample props are what the preview server shows; every template must declare them. */
const sampleProps = (name: EmailTemplateName): Record<string, unknown> => {
  const props = emailTemplates[name].component.PreviewProps;
  if (!props) throw new Error(`${name} has no PreviewProps`);
  return { ...props };
};

/** The app paths a template links to: its props named `...Path`. */
const pathProps = (props: Record<string, unknown>) =>
  Object.entries(props)
    .filter(([key]) => key.endsWith('Path'))
    .map(([, value]) => value as string);

const linkTargets = (html: string) => [...html.matchAll(/<a[^>]*\shref="([^"]+)"/g)].map((m) => m[1]);

const imageSources = (html: string) => [...html.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);

describe.each(COMPANY_KEYS)('%s', (company) => {
  describe.each(templateNames)('%s email', (name) => {
    const props = sampleProps(name);
    let rendered: Awaited<ReturnType<typeof renderEmail>>;

    beforeAll(async () => {
      rendered = await renderEmail(name, { company, props: props as never });
    });

    it('has a subject, and never says Hey Doc', () => {
      expect(rendered.subject.trim()).not.toBe('');
      expect(`${rendered.subject} ${rendered.html} ${rendered.text}`).not.toMatch(/hey\s*doc/i);
    });

    // Referees file emails by Candidate, so reference subjects must name them
    if ('candidateName' in props) {
      it('names the Candidate in the subject', () => {
        expect(rendered.subject).toContain(props.candidateName as string);
      });
    }

    it("links into the Company's web address, in both the HTML and the plain text", () => {
      const paths = pathProps(props);
      expect(paths.length).toBeGreaterThanOrEqual(name === 'documentsApproved' ? 0 : 1);
      for (const path of paths) {
        expect(rendered.html).toContain(`${ADDRESSES[company].web}${path}`);
        expect(rendered.text).toContain(`${ADDRESSES[company].web}${path}`);
      }
    });

    it("points every link at the Company's own web address, website or phone", () => {
      const { website, phone } = COMPANIES[company].emailTheme;
      const isTheCompanys = (href: string) =>
        href.startsWith(`${ADDRESSES[company].web}/`) || href === `https://${website}` || href === `tel:${phone}`;
      expect(linkTargets(rendered.html).filter((href) => !isTheCompanys(href))).toEqual([]);
    });

    it('greets the reader by name', () => {
      const name = (props.firstName ?? props.refereeName) as string;
      expect(rendered.html).toContain(name);
      expect(rendered.text).toContain(name);
    });

    it("loads the letterhead artwork from the Company's email asset address", () => {
      const sources = imageSources(rendered.html);
      expect(sources.length).toBeGreaterThanOrEqual(2);
      for (const src of sources) expect(src.startsWith(`${ADDRESSES[company].assets}/`)).toBe(true);
    });

    it("shows the Company's contact details as text, and is signed off by its team", () => {
      const { name, registrationNumber, phone, website, addressLines, signOff } = COMPANIES[company].emailTheme;
      for (const detail of [name, registrationNumber, phone, website, ...addressLines, signOff]) {
        expect(rendered.text).toContain(detail);
      }
    });

    it('never mentions the other Company: not its name, contact details or addresses', () => {
      const other = otherCompany(company);
      const everything = `${rendered.subject}\n${rendered.html}\n${rendered.text}`;
      const { name, registrationNumber, phone, website, addressLines, signOff } = COMPANIES[other].emailTheme;
      for (const detail of [name, registrationNumber, phone, website, ...addressLines, signOff, ADDRESSES[other].web, ADDRESSES[other].assets]) {
        expect(everything).not.toContain(detail);
      }
      expect(everything).not.toMatch(NAME_PATTERN[other]);
    });
  });
});

describe.each(templateNames)('Yes Doc %s email', (name) => {
  it('shows the Yesdoc Healthcare contact details and sign-off, as before Companies', async () => {
    const { text } = await renderEmail(name, { company: 'yesdoc', props: sampleProps(name) as never });
    for (const detail of [
      '15035215',
      '02081294836',
      'yesdochealthcare.co.uk',
      '71-75 Shelton Street, Covent Garden',
      'London WC2H 9JQ',
      'The Yesdoc Healthcare Compliance Team',
    ]) {
      expect(text).toContain(detail);
    }
  });
});

describe('user-supplied text', () => {
  const script = '<script>alert(1)</script>';

  const expectInert = (html: string) => {
    expect(html).not.toContain(script);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  };

  it('escapes a Rejection Reason', async () => {
    const { html } = await renderEmail('documentChangesRequired', {
      company: 'yesdoc',
      props: {
        firstName: 'Amara',
        rejected: [{ label: 'Passport', rejectionReason: script }],
        uploadPath: '/candidate/document-form',
      },
    });
    expectInert(html);
  });

  it('escapes Referee and Candidate names, including in the reason box', async () => {
    const { html } = await renderEmail('referenceResubmission', {
      company: 'yesdoc',
      props: {
        refereeName: script,
        candidateName: script,
        reason: script,
        referencePath: '/reference-form/abc',
      },
    });
    expectInert(html);
  });
});
