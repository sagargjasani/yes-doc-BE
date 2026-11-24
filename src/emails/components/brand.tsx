import { createContext, useContext } from 'react';
import { COMPANIES, type CompanyKey, type EmailTheme } from '../../config/companies';

/** What makes an email one Company's: how it looks, and where its links and images point. */
export interface EmailBrand {
  theme: EmailTheme;
  /** The web address every link opens. */
  webUrl: string;
  /** The base URL every image loads from. */
  assetBaseUrl: string;
}

export const emailBrandOf = (company: CompanyKey): EmailBrand => {
  const { emailTheme, webUrl, emailAssetBaseUrl } = COMPANIES[company];
  return { theme: emailTheme, webUrl, assetBaseUrl: emailAssetBaseUrl };
};

// No default brand, so an email rendered without one fails instead of silently being some Company's.
export const EmailBrandContext = createContext<EmailBrand | null>(null);

const useEmailBrand = () => {
  const brand = useContext(EmailBrandContext);
  if (!brand) throw new Error('An email was rendered without a Company: render it with renderEmail');
  return brand;
};

export const useEmailTheme = () => useEmailBrand().theme;

const joinUrl = (base: string, path: string) => `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;

/** Absolute URL of one of the Company's email images. */
export const useAssetUrl = (file: string) => joinUrl(useEmailBrand().assetBaseUrl, file);

/** A path in the web app, such as `/candidate/document-form`. Rendering puts the Company's web address in front. */
export type AppPath = `/${string}`;

/** Absolute URL of a page in the Company's web app. */
export const useAppUrl = (path: AppPath) => joinUrl(useEmailBrand().webUrl, path);
