// The global setup mocks sendEmail for every other suite; this one tests the real thing. Only
// nodemailer is faked, so each test sees which mailbox an email went through and who it came from.
jest.unmock('../src/emails/send');

const mockNodemailer = {
  createTransport: jest.fn<{ sendMail: (message: object) => Promise<unknown> }, [SMTPTransport.Options]>(),
  createTestAccount: jest.fn(),
  getTestMessageUrl: jest.fn(),
};
jest.mock('nodemailer', () => ({ __esModule: true, default: mockNodemailer }));

import type SMTPConnection from 'nodemailer/lib/smtp-connection';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import type { sendEmail as SendEmail } from '../src/emails/send';
import type Logger from '../src/utils/logger';

/** Every message handed to a mailbox, with the SMTP server it went through (`via`) and who signed in (`as`). */
const sendMail = jest.fn();

beforeEach(() => {
  sendMail.mockResolvedValue({ messageId: 'm1' });
  mockNodemailer.createTransport.mockImplementation((options) => ({
    sendMail: (message: object) => sendMail({ ...message, via: options.host, as: options.auth?.user }),
  }));
  mockNodemailer.createTestAccount.mockResolvedValue({
    user: 'tester@ethereal.test',
    pass: 'ethereal-password',
    smtp: { host: 'smtp.ethereal.test', port: 587, secure: false },
  });
  mockNodemailer.getTestMessageUrl.mockReturnValue(false);
});

afterEach(() => jest.restoreAllMocks());

// Each Company's mailbox, in the settings an operator sets. Yes Doc's are today's unprefixed names.
// The senders are set for every test in tests/setup/env.ts.
const MAILBOXES = {
  yesdoc: { SMTP_HOST: 'smtp.yesdoc.test', SMTP_USER: 'compliance@yesdoc.test', SMTP_PASS: 'yesdoc-password' },
  figo: { FIGO_SMTP_HOST: 'smtp.figo.test', FIGO_SMTP_USER: 'compliance@figo.test', FIGO_SMTP_PASS: 'figo-password' },
};

// react-email loads react-dom/server once, with a dynamic import that a fresh start does not
// repeat. Every start must render with the React that react-dom/server already uses.
const react = jest.requireActual('react');

/**
 * Starts the email module as the server would with `settings` in its environment, and returns its
 * sendEmail and logger. Settings are read once at start-up, so each test starts its own copy.
 */
const startWith = (settings: Record<string, string>) => {
  const previous = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]));
  Object.assign(process.env, settings);
  try {
    let started!: { sendEmail: typeof SendEmail; logger: typeof Logger };
    jest.isolateModules(() => {
      jest.doMock('react', () => react);
      started = { sendEmail: require('../src/emails/send').sendEmail, logger: require('../src/utils/logger').default };
    });
    return started;
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

describe('sendEmail', () => {
  it.each([
    ['yesdoc', 'smtp.yesdoc.test', 'compliance@yesdoc.test', '"Yesdoc Healthcare" <compliance@yesdoc.test>', 'replies@yesdoc.test'],
    ['figo', 'smtp.figo.test', 'compliance@figo.test', '"Figo" <compliance@figo.test>', 'replies@figo.test'],
  ] as const)(
    "sends a %s email through that Company's own mailbox, from its sender, with its reply-to",
    async (company, via, as, from, replyTo) => {
      const { sendEmail } = startWith({ ...MAILBOXES.yesdoc, ...MAILBOXES.figo });

      const sent = await sendEmail('documentsApproved', { to: 'amara@example.com', company, props: { firstName: 'Amara' } });

      expect(sent).toBe(true);
      expect(sendMail).toHaveBeenCalledTimes(1);
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          via,
          as,
          from,
          replyTo,
          to: 'amara@example.com',
          subject: 'Your documents have been approved',
          html: expect.stringContaining('Amara'),
          text: expect.stringContaining('Amara'),
        })
      );
    }
  );

  // Each Company with no mailbox, while the other Company has one it could wrongly fall back to.
  const withoutMailbox = [
    ['yesdoc', '"Yesdoc Healthcare" <compliance@yesdoc.test>', MAILBOXES.figo],
    ['figo', '"Figo" <compliance@figo.test>', MAILBOXES.yesdoc],
  ] as const;

  it.each(withoutMailbox)(
    "outside production, sends a %s email with no mailbox configured to the test inbox, never through the other Company's mailbox",
    async (company, from, otherMailbox) => {
      const { sendEmail } = startWith(otherMailbox);

      const sent = await sendEmail('documentsApproved', { to: 'amara@example.com', company, props: { firstName: 'Amara' } });

      expect(sent).toBe(true);
      expect(sendMail).toHaveBeenCalledTimes(1);
      expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ via: 'smtp.ethereal.test', from, to: 'amara@example.com' }));
    }
  );

  it.each(withoutMailbox)(
    "in production, does not send a %s email with no mailbox configured, not even through the other Company's mailbox, and logs why",
    async (company, _from, otherMailbox) => {
      const { sendEmail, logger } = startWith({ NODE_ENV: 'production', ...otherMailbox });
      const logError = jest.spyOn(logger, 'error').mockImplementation(() => logger);

      const sent = await sendEmail('documentsApproved', { to: 'amara@example.com', company, props: { firstName: 'Amara' } });

      // ADR 0001: the action that triggered the email still succeeds.
      expect(sent).toBe(false);
      expect(sendMail).not.toHaveBeenCalled();
      expect(logError).toHaveBeenCalledWith(
        expect.stringContaining('documentsApproved'),
        expect.objectContaining({
          template: 'documentsApproved',
          to: 'amara@example.com',
          company,
          error: expect.objectContaining({ message: expect.stringMatching(/no mailbox/) }),
        })
      );
    }
  );

  it('in production, reports a password reset with no mailbox configured to the caller, because the email is the whole action', async () => {
    const { sendEmail, logger } = startWith({ NODE_ENV: 'production', ...MAILBOXES.yesdoc });
    const logError = jest.spyOn(logger, 'error').mockImplementation(() => logger);

    await expect(
      sendEmail('passwordReset', { to: 'amara@example.com', company: 'figo', props: { firstName: 'Amara', resetPath: '/reset-password/abc' } })
    ).rejects.toThrow(/no mailbox/);

    expect(sendMail).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining('passwordReset'),
      expect.objectContaining({ template: 'passwordReset', to: 'amara@example.com', company: 'figo' })
    );
  });

  it.each([
    ['yesdoc', 'yesdoc-tenant', 'yesdoc-client'],
    ['figo', 'figo-tenant', 'figo-client'],
  ] as const)("signs in to the %s mailbox on Microsoft 365 with that Company's own app credentials", async (company, tenant, clientId) => {
    const { sendEmail } = startWith({
      ...MAILBOXES.yesdoc,
      SMTP_OAUTH_TENANT_ID: 'yesdoc-tenant',
      SMTP_OAUTH_CLIENT_ID: 'yesdoc-client',
      SMTP_OAUTH_CLIENT_SECRET: 'yesdoc-secret',
      ...MAILBOXES.figo,
      FIGO_SMTP_OAUTH_TENANT_ID: 'figo-tenant',
      FIGO_SMTP_OAUTH_CLIENT_ID: 'figo-client',
      FIGO_SMTP_OAUTH_CLIENT_SECRET: 'figo-secret',
    });
    const tokenRequest = jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({ access_token: 'app-token', expires_in: 3600 }));

    await sendEmail('documentsApproved', { to: 'amara@example.com', company, props: { firstName: 'Amara' } });

    // nodemailer asks for a token when it signs in; the fake transport never does, so ask as it would.
    const [[{ auth }]] = mockNodemailer.createTransport.mock.calls;
    const { user, provisionCallback } = auth as SMTPConnection.AuthenticationTypeOAuth2;
    const token = await new Promise((resolve, reject) =>
      provisionCallback!(user!, false, (error, accessToken) => (error ? reject(error) : resolve(accessToken)))
    );
    expect(token).toBe('app-token');
    const [url, { body }] = tokenRequest.mock.calls[0] as [string, { body: URLSearchParams }];
    expect(url).toBe(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`);
    expect(body.get('client_id')).toBe(clientId);
  });

  it.each([
    ['yesdoc', 'Yesdoc Healthcare', 'https://app.yesdoc.test/reset-password/abc'],
    ['figo', 'Figo Care', 'https://app.figo.test/reset-password/abc'],
  ] as const)("renders a %s email in that Company's brand, linking to its web address", async (company, name, resetUrl) => {
    const { sendEmail } = startWith({ ...MAILBOXES.yesdoc, ...MAILBOXES.figo });

    await sendEmail('passwordReset', { to: 'amara@example.com', company, props: { firstName: 'Amara', resetPath: '/reset-password/abc' } });

    const { subject, html, text } = sendMail.mock.calls[0][0];
    expect(subject).toBe(`Reset your ${name} password`);
    expect(text).toContain(resetUrl);
    expect(html).toContain(resetUrl);
  });

  it('logs a failed send with the template, recipient and Company, and reports it was not sent, so the saved action still succeeds', async () => {
    const { sendEmail, logger } = startWith(MAILBOXES.figo);
    sendMail.mockRejectedValue(new Error('SMTP down'));
    const logError = jest.spyOn(logger, 'error').mockImplementation(() => logger);

    await expect(
      sendEmail('documentsApproved', { to: 'amara@example.com', company: 'figo', props: { firstName: 'Amara' } })
    ).resolves.toBe(false);

    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining('documentsApproved'),
      expect.objectContaining({ template: 'documentsApproved', to: 'amara@example.com', company: 'figo', error: expect.any(Error) })
    );
  });

  it('throws when a password reset email fails, because the email is the whole action', async () => {
    const { sendEmail, logger } = startWith(MAILBOXES.yesdoc);
    sendMail.mockRejectedValue(new Error('SMTP down'));
    jest.spyOn(logger, 'error').mockImplementation(() => logger);

    await expect(
      sendEmail('passwordReset', {
        to: 'amara@example.com',
        company: 'yesdoc',
        props: { firstName: 'Amara', resetPath: '/reset-password/abc' },
      })
    ).rejects.toThrow();
  });
});
