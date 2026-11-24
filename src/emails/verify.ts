// Checks one Company's mailbox settings in .env by signing in, and optionally sends a test email:
//   pnpm email:verify                      (Yes Doc, sign in only)
//   pnpm email:verify figo                 (Figo, sign in only)
//   pnpm email:verify figo you@example.com (Figo, sign in and send)
//   pnpm email:verify you@example.com      (Yes Doc, sign in and send)
import { COMPANIES, COMPANY_KEYS, isCompanyKey, type CompanyKey } from '../config/companies';
import { getTransport } from './transport';

/** `[company] [recipient]`. Without a Company it is Yes Doc, so the one-argument form still works. */
const parseArgs = ([first, second]: string[]): { company: CompanyKey; to?: string } => {
  if (isCompanyKey(first)) return { company: first, to: second };
  if (first === undefined || first.includes('@')) return { company: 'yesdoc', to: first };
  // A mistyped Company must not quietly check Yes Doc's mailbox instead.
  throw new Error(`"${first}" is not a Company. Use one of: ${COMPANY_KEYS.join(', ')}`);
};

const main = async () => {
  const { company, to } = parseArgs(process.argv.slice(2));
  const { displayName, emailTheme, mailbox } = COMPANIES[company];
  if (!mailbox.smtp) {
    throw new Error(`${displayName} has no SMTP host, so its mail would go to Ethereal. Set its SMTP settings first (see .env.example).`);
  }

  const transport = await getTransport(company);
  await transport.verify();
  console.log(`Signed in to ${displayName}'s mailbox on ${mailbox.smtp.host} as ${mailbox.smtp.user}`);

  if (to) {
    const info = await transport.sendMail({
      from: mailbox.from,
      replyTo: mailbox.replyTo,
      to,
      subject: `${emailTheme.name} test email`,
      text: 'If you can read this, outbound email is working.',
    });
    console.log(`Sent test email from ${mailbox.from} to ${to}: ${info.messageId}`);
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
