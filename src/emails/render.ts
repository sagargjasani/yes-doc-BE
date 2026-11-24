import { createElement, type ComponentType } from 'react';
import { render } from 'react-email';
import type { CompanyKey, EmailTheme } from '../config/companies';
import { EmailBrandContext, emailBrandOf } from './components/brand';
import { emailTemplates, type EmailProps, type EmailTemplateName } from './registry';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/** Renders one email in `company`'s brand: its letterhead, contact details and sign-off, and its own addresses. */
export const renderEmail = async <T extends EmailTemplateName>(
  name: T,
  { company, props }: { company: CompanyKey; props: EmailProps<T> }
): Promise<RenderedEmail> => {
  const { component, subject } = emailTemplates[name] as unknown as {
    component: ComponentType<EmailProps<T>>;
    subject: (props: EmailProps<T>, theme: EmailTheme) => string;
  };
  const brand = emailBrandOf(company);
  const element = createElement(
    EmailBrandContext.Provider,
    { value: brand },
    createElement(component as ComponentType<object>, props as object)
  );

  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  return { subject: subject(props, brand.theme), html, text };
};
