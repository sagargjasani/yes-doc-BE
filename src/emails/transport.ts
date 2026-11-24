import nodemailer, { type Transporter } from 'nodemailer';
import { COMPANIES, type CompanyKey, type MicrosoftOAuth, type SmtpSignIn } from '../config/companies';
import { env } from '../config/env';

/** App-only access token for Exchange Online SMTP (client credentials grant). */
const fetchMicrosoftToken = async ({ tenantId, clientId, clientSecret }: MicrosoftOAuth): Promise<{ accessToken: string; expires: number }> => {
  const response = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'https://outlook.office365.com/.default',
    }),
  });
  const body = (await response.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !body.access_token) {
    throw new Error(`Microsoft token request failed: ${body.error_description ?? response.status}`);
  }
  return { accessToken: body.access_token, expires: Date.now() + (body.expires_in ?? 3600) * 1000 };
};

const smtpAuth = ({ user, pass, microsoftOAuth }: SmtpSignIn) => {
  if (!user) return undefined;
  if (!microsoftOAuth) return { user, pass };
  return {
    type: 'OAuth2' as const,
    user,
    provisionCallback: (_user: string, _renew: boolean, callback: (err: Error | null, accessToken: string, expires: number) => void) => {
      fetchMicrosoftToken(microsoftOAuth).then(
        ({ accessToken, expires }) => callback(null, accessToken, expires),
        (error: Error) => callback(error, '', 0)
      );
    },
  };
};

const createTransport = async (company: CompanyKey): Promise<Transporter> => {
  const { displayName, mailbox } = COMPANIES[company];
  const { smtp } = mailbox;
  if (smtp) {
    return nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      requireTLS: !smtp.secure, // port 587: refuse to send credentials unless STARTTLS succeeds
      auth: smtpAuth(smtp),
    });
  }

  // Never the other Company's mailbox: that would send one Company's email from the other Company's address.
  if (env.isProduction) throw new Error(`${displayName} has no mailbox configured, so its email cannot be sent`);

  // Outside production, without SMTP: a throwaway Ethereal inbox (preview URL is logged per send).
  const account = await nodemailer.createTestAccount();
  return nodemailer.createTransport({
    host: account.smtp.host,
    port: account.smtp.port,
    secure: account.smtp.secure,
    auth: { user: account.user, pass: account.pass },
  });
};

const transports = new Map<CompanyKey, Promise<Transporter>>();

/**
 * The transport for `company`'s own mailbox, one per Company for the process, created on first use.
 * It is built from that Company's settings only, so a Company never sends through another's mailbox.
 */
export const getTransport = (company: CompanyKey): Promise<Transporter> => {
  let transport = transports.get(company);
  if (!transport) {
    transport = createTransport(company).catch((error) => {
      transports.delete(company); // let the next send retry instead of caching the failure
      throw error;
    });
    transports.set(company, transport);
  }
  return transport;
};

/** Ethereal's web preview for a sent message, or false for real SMTP. */
export const previewUrl = (info: Parameters<typeof nodemailer.getTestMessageUrl>[0]) => nodemailer.getTestMessageUrl(info);
