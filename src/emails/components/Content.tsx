import type { ReactNode } from 'react';
import { Button, Link, Section, Text } from 'react-email';
import { type AppPath, useAppUrl, useEmailTheme } from './brand';
import { paragraph } from './theme';

export const Paragraph = ({ children }: { children: ReactNode }) => (
  <Text style={paragraph(useEmailTheme().colors)}>{children}</Text>
);

/**
 * The one main action of an email: a page in the Company's web app, with the raw link underneath for
 * clients that break buttons.
 */
export const PrimaryButton = ({ path, children }: { path: AppPath; children: ReactNode }) => {
  const { colors } = useEmailTheme();
  const href = useAppUrl(path);
  return (
    <Section style={{ margin: '24px 0' }}>
      <Button
        href={href}
        style={{
          backgroundColor: colors.accent,
          color: colors.card,
          fontSize: '16px',
          fontWeight: 600,
          padding: '14px 28px',
          borderRadius: '6px',
          textDecoration: 'none',
          display: 'inline-block',
        }}
      >
        {children}
      </Button>
      <Text style={{ color: colors.muted, fontSize: '13px', lineHeight: '20px', margin: '16px 0 0', wordBreak: 'break-all' }}>
        Or paste this link into your browser:
        <br />
        <Link href={href} style={{ color: colors.heading }}>
          {href}
        </Link>
      </Text>
    </Section>
  );
};

/** Something the reader must notice, such as a Rejection Reason. */
export const Highlight = ({ title, children }: { title?: string; children: ReactNode }) => {
  const { colors } = useEmailTheme();
  return (
    <Section
      style={{
        backgroundColor: colors.accentLight,
        borderLeft: `4px solid ${colors.accent}`,
        borderRadius: '4px',
        padding: '12px 16px',
        margin: '0 0 12px',
      }}
    >
      {title && <Text style={{ color: colors.heading, fontSize: '15px', fontWeight: 700, margin: '0 0 4px' }}>{title}</Text>}
      <Text style={{ color: colors.text, fontSize: '15px', lineHeight: '22px', margin: 0 }}>{children}</Text>
    </Section>
  );
};
