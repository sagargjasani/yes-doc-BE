import { cleanEnv, str, port, num, bool, host } from 'envalid';
import dotenv from 'dotenv';

dotenv.config();

export const env = cleanEnv(process.env, {
  NODE_ENV: str({ choices: ['development', 'test', 'production'], default: 'development' }),
  PORT: port({ default: 5000 }),
  MONGO_URI: str({ default: 'mongodb://localhost:27017/enterprise-backend' }),
  SESSION_SECRET: str({ default: 'supersecret_change_me_in_production' }),
  // Each Company's web address (see src/config/companies.ts). FRONTEND_URL is Yes Doc's, which staff use too.
  FRONTEND_URL: str({ devDefault: 'http://localhost:5173' }),
  FIGO_FRONTEND_URL: str({ devDefault: 'http://figo.localhost:5173' }),
  // The hostname each Company's web app calls this API on, under that Company's own domain. A
  // request's Company before login comes from it. API_HOSTNAME is Yes Doc's, which staff use too.
  API_HOSTNAME: host({ devDefault: 'localhost' }),
  FIGO_API_HOSTNAME: host({ devDefault: 'figo.localhost' }),

  // Each Company's outbound mailbox (see src/config/companies.ts). The unprefixed settings are Yes
  // Doc's; the FIGO_ ones are Figo's. A Company with no SMTP host has no mailbox: its mail goes to an
  // Ethereal test inbox outside production (nothing is delivered), and is not sent in production.
  SMTP_HOST: str({ default: '' }),
  SMTP_PORT: port({ default: 587 }),
  SMTP_SECURE: bool({ default: false }),
  SMTP_USER: str({ default: '' }),
  SMTP_PASS: str({ default: '' }),
  // Microsoft 365 OAuth2 (client credentials). When set, SMTP_USER signs in with an app token instead of SMTP_PASS.
  SMTP_OAUTH_TENANT_ID: str({ default: '' }),
  SMTP_OAUTH_CLIENT_ID: str({ default: '' }),
  SMTP_OAUTH_CLIENT_SECRET: str({ default: '' }),
  EMAIL_FROM: str({ default: '"Yesdoc Healthcare" <compliance@yesdochealthcare.co.uk>' }),
  EMAIL_REPLY_TO: str({ default: 'compliance@yesdochealthcare.co.uk' }),
  FIGO_SMTP_HOST: str({ default: '' }),
  FIGO_SMTP_PORT: port({ default: 587 }),
  FIGO_SMTP_SECURE: bool({ default: false }),
  FIGO_SMTP_USER: str({ default: '' }),
  FIGO_SMTP_PASS: str({ default: '' }),
  FIGO_SMTP_OAUTH_TENANT_ID: str({ default: '' }),
  FIGO_SMTP_OAUTH_CLIENT_ID: str({ default: '' }),
  FIGO_SMTP_OAUTH_CLIENT_SECRET: str({ default: '' }),
  // Figo's sender is required in production, like its web address, even before it has a mailbox.
  FIGO_EMAIL_FROM: str({ devDefault: '"Figo Care" <compliance@figo.localhost>' }),
  FIGO_EMAIL_REPLY_TO: str({ devDefault: 'compliance@figo.localhost' }),
  // Public base URL of each Company's email artwork: this server's /email-assets on that Company's
  // API hostname in production. A CDN must mirror src/emails/templates/static, where Figo's artwork
  // is in figo/. EMAIL_ASSET_BASE_URL is Yes Doc's.
  EMAIL_ASSET_BASE_URL: str({ devDefault: `http://localhost:${process.env.PORT ?? 5000}/email-assets` }),
  FIGO_EMAIL_ASSET_BASE_URL: str({ devDefault: `http://figo.localhost:${process.env.PORT ?? 5000}/email-assets` }),
});
