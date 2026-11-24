import type { ComponentType } from 'react';
import type { CompanyKey } from '../config/companies';
import { EmailBrandContext, emailBrandOf } from './components/brand';
import { emailTemplates, type EmailTemplateName } from './registry';

// The preview server serves templates/static at /static, so the artwork loads without this server running.
const PREVIEW_ASSET_BASE_URL = '/static';

/**
 * One template in one Company's brand, with its sample props, for the React Email preview server
 * (pnpm email:dev). Every file in templates/yesdoc/ and templates/figo/ default-exports one, so
 * the preview lists each template once per Company.
 */
export const previewEmail = (company: CompanyKey, name: EmailTemplateName) => {
  const Email = emailTemplates[name].component as ComponentType<object> & { PreviewProps?: object };
  const brand = { ...emailBrandOf(company), assetBaseUrl: PREVIEW_ASSET_BASE_URL };
  const Preview = () => (
    <EmailBrandContext.Provider value={brand}>
      <Email {...Email.PreviewProps} />
    </EmailBrandContext.Provider>
  );
  return Preview;
};
