import type { EmailTheme } from '../../config/companies';

// Shared by every Company. Each Company's colours, contact details and artwork are in its EmailTheme.

export const fontFamily = "'Helvetica Neue', Helvetica, Arial, sans-serif";

export const paragraph = (colors: EmailTheme['colors']) => ({
  color: colors.text,
  fontSize: '16px',
  lineHeight: '24px',
  margin: '0 0 16px',
});
