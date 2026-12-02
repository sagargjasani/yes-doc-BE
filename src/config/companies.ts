import { env } from './env';

/**
 * The Companies a Candidate can belong to. Each Candidate belongs to exactly one, fixed when staff
 * add them. The list is fixed in code: a third Company is a code change.
 *
 * This is the backend's single definition of each Company. Nothing else repeats a key, a name or a
 * brand value. Brand values are not secrets and live here in code; addresses and mailbox
 * credentials come from configuration (`src/config/env.ts`), one block of settings per Company.
 *
 * Keep this module free of database code: the email preview server bundles it.
 */
interface CompanyDefinition {
  /**
   * The name staff know the Company by. The web app keeps its own copy for the Company selector
   * and the Candidate page (`src/constants/companies.ts`); keep the two in step.
   */
  displayName: string;
  /** The web address the Company's Candidates and Referees use. Every link in the Company's emails opens it. */
  webUrl: string;
  /**
   * The hostname the Company's web address calls this API on, under the Company's own domain so
   * the session cookie is first-party. A request on it is on the Company's site (see siteCompanyOf).
   */
  apiHostname: string;
  /** Public base URL of the Company's email artwork. Every image in the Company's emails loads from it. */
  emailAssetBaseUrl: string;
  emailTheme: EmailTheme;
  mailbox: Mailbox;
  generatedFiles: GeneratedFilesManifest;
}

/**
 * A Company's manifest: the Word templates it generates its Candidates' files from. Each Company
 * has its own folder and its own lists, which may differ in length and content from the other's.
 */
export interface GeneratedFilesManifest {
  /** The Company's template folder, relative to the backend's working directory. */
  folder: string;
  /** The Forms generated when a Candidate's application is approved. */
  forms: readonly GeneratedFile[];
  /** The Profiles generated for compliance. */
  profiles: readonly GeneratedFile[];
  /** The template an approved Reference Form is generated from, in the folder. */
  referenceForm: string;
}

/** The lists of files in a manifest. */
export type GeneratedFileList = 'forms' | 'profiles';

export interface GeneratedFile {
  /**
   * The template's path in the Company's folder, with exactly the letter case of the file on disk:
   * the Linux host does not ignore case as macOS does.
   */
  template: string;
  /** The key of the stored Document. */
  documentName: string;
  /** The name staff and Candidates see, and download the file as. */
  originalName: string;
  /** The file name in the Document's storage key. */
  s3FileName: string;
}

/** The mailbox a Company's emails are sent through, and who they say they are from. */
export interface Mailbox {
  /** Sender name and address, e.g. `"Yesdoc Healthcare" <compliance@yesdochealthcare.co.uk>`. */
  from: string;
  /** Where replies go: the Company's own inbox. */
  replyTo: string;
  /** How to sign in to send, or null when the Company has no mailbox configured. */
  smtp: SmtpSignIn | null;
}

export interface SmtpSignIn {
  host: string;
  port: number;
  secure: boolean;
  /** The mailbox to sign in as. Empty for a server that needs no sign-in. */
  user: string;
  pass: string;
  /** Microsoft 365 app credentials. When set, `user` signs in with an app token instead of `pass`. */
  microsoftOAuth: MicrosoftOAuth | null;
}

export interface MicrosoftOAuth {
  tenantId: string;
  clientId: string;
  clientSecret: string;
}

/** A Company's SMTP sign-in from its settings: none without a host, and OAuth only when all three app values are set. */
const smtpSignIn = ({
  tenantId,
  clientId,
  clientSecret,
  ...server
}: Omit<SmtpSignIn, 'microsoftOAuth'> & MicrosoftOAuth): SmtpSignIn | null => {
  if (!server.host) return null;
  const microsoftOAuth = tenantId && clientId && clientSecret ? { tenantId, clientId, clientSecret } : null;
  return { ...server, microsoftOAuth };
};

/** How a Company's emails look: its letterhead, contact details and sign-off. */
export interface EmailTheme {
  /** The outward-facing name: what the Company's Candidates, their Referees and other outside people see. */
  name: string;
  registrationNumber: string;
  phone: string;
  /** The Company's public website as a bare host name, shown in the footer and linked over https. */
  website: string;
  addressLines: readonly string[];
  signOff: string;
  colors: {
    /** Headings, the Company name in the footer, and secondary links. */
    heading: string;
    /** The main button, and the edge of a highlighted box. */
    accent: string;
    /** The background of a highlighted box. */
    accentLight: string;
    text: string;
    muted: string;
    border: string;
    page: string;
    card: string;
  };
  /** Letterhead artwork, as paths under the Company's email asset base URL. */
  images: { header: string; footer: string };
}

export const COMPANIES = {
  yesdoc: {
    displayName: 'Yes Doc',
    webUrl: env.FRONTEND_URL,
    apiHostname: env.API_HOSTNAME,
    emailAssetBaseUrl: env.EMAIL_ASSET_BASE_URL,
    emailTheme: {
      name: 'Yesdoc Healthcare',
      registrationNumber: '15035215',
      phone: '02081294836',
      website: 'yesdochealthcare.co.uk',
      addressLines: ['71-75 Shelton Street, Covent Garden', 'London WC2H 9JQ'],
      signOff: 'The Yesdoc Healthcare Compliance Team',
      // Sampled from the Yesdoc Healthcare letterhead
      colors: {
        heading: '#454557',
        accent: '#D9666A',
        accentLight: '#FDF1EF',
        text: '#2D2D3A',
        muted: '#6B6B7B',
        border: '#E6E6EC',
        page: '#F3F3F6',
        card: '#FFFFFF',
      },
      // At the root, not in a folder of their own: emails already in inboxes load them from there.
      images: { header: 'header.png', footer: 'footer.png' },
    },
    // Yes Doc keeps the unprefixed settings it had before there were two Companies.
    mailbox: {
      from: env.EMAIL_FROM,
      replyTo: env.EMAIL_REPLY_TO,
      smtp: smtpSignIn({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
        tenantId: env.SMTP_OAUTH_TENANT_ID,
        clientId: env.SMTP_OAUTH_CLIENT_ID,
        clientSecret: env.SMTP_OAUTH_CLIENT_SECRET,
      }),
    },
    generatedFiles: {
      folder: './src/assets/templates/yesdoc',
      forms: [
        {
          template: 'applicationForms/Application-Form.docx',
          documentName: 'ApplicationForm',
          originalName: 'Application Form.docx',
          s3FileName: 'Application Form.docx',
        },
        {
          template: 'applicationForms/Agency-Handbook.docx',
          documentName: 'AgencyHandbook',
          originalName: 'Agency Handbook.docx',
          s3FileName: 'Agency Handbook.docx',
        },
        {
          template: 'applicationForms/Clinical-and-Medication-Scenerios-Assesment.docx',
          documentName: 'ClinicalAndMedicationSceneriosAssesment',
          originalName: 'Clinical And Medication Scenerios Assesment.docx',
          s3FileName: 'Clinical And Medication Scenerios Assesment.docx',
        },
        {
          template: 'applicationForms/Fitness-to-Work.docx',
          documentName: 'FitnessToWork',
          originalName: 'Fitness to Work.docx',
          s3FileName: 'Fitness to Work.docx',
        },
        {
          template: 'applicationForms/GDPR-Agreement.docx',
          documentName: 'GDPRAgreement',
          originalName: 'GDPR Agreement.docx',
          s3FileName: 'GDPR Agreement.docx',
        },
        {
          template: 'applicationForms/Job-Description.docx',
          documentName: 'JobDescription',
          originalName: 'Job Description.docx',
          s3FileName: 'Job Description.docx',
        },
        {
          template: 'applicationForms/Key-Information-Document.docx',
          documentName: 'KeyInformationDocument',
          originalName: 'Key Information Document.docx',
          s3FileName: 'Key Information Document.docx',
        },
        {
          template: 'applicationForms/Night-Worker-Health-Assessment.docx',
          documentName: 'NightWorkerHealthAssessment',
          originalName: 'Night Worker Health Assessment.docx',
          s3FileName: 'Night Worker Health Assessment.docx',
        },
        {
          template: 'applicationForms/Terms-of-Engagement.docx',
          documentName: 'TermsOfEngagement',
          originalName: 'Terms of Engagement.docx',
          s3FileName: 'Terms of Engagement.docx',
        },
      ],
      // Every Profile template shares one data contract: fullName, fullAddress, dateOfBirth,
      // dbsNumber, dbsDate, dbsEmployerName, dbsIssuingBody, isDbsConviction, isDbsDisqualifies,
      // dbsPrintName, dbsLevel, visaType, visaExpiryDate, pvgNumber, pvgLevel, ssscNumber, ssscDate,
      // nmcPin, nmcPinExpiryDate, maxWeeklyHours, hepBStatus, hasCareHomeExperience, hasDementiaExperience, hasRightToWork,
      // hasDrivingLicence, englishProficiency, appliedFor, experiences[],
      // trainings.<key>.{name,date,renewalDate}, images.<key> and signature.
      profiles: [
        {
          template: 'profiles/Clarity-Staff-Profile_-_Care_UK_Care_Profile_Template_updated_May_2026.docx',
          documentName: 'ClarityStaffProfile',
          originalName: 'Clarity Staff Profile.docx',
          s3FileName: 'Clarity Staff Profile.docx',
        },
        {
          template: 'profiles/Eden_Future_Clarity_Staff_Profile_2025.docx',
          documentName: 'EdenFutureClarityStaffProfile',
          originalName: 'Eden Future Clarity Staff Profile.docx',
          s3FileName: 'Eden Future Clarity Staff Profile.docx',
        },
        {
          template: 'profiles/MID056_BestLives_Staff_Profile_V2_Oct_2025.docx',
          documentName: 'BestLivesStaffProfile',
          originalName: 'BestLives Staff Profile.docx',
          s3FileName: 'BestLives Staff Profile.docx',
        },
        {
          template: 'profiles/Swanton_Clarity_Staff_Profile.docx',
          documentName: 'SwantonClarityStaffProfile',
          originalName: 'Swanton Clarity Staff Profile.docx',
          s3FileName: 'Swanton Clarity Staff Profile.docx',
        },
      ],
      referenceForm: 'referenceForm/Reference-Form.docx',
    },
  },
  figo: {
    displayName: 'Figo',
    webUrl: env.FIGO_FRONTEND_URL,
    apiHostname: env.FIGO_API_HOSTNAME,
    emailAssetBaseUrl: env.FIGO_EMAIL_ASSET_BASE_URL,
    // From Figo Care's letterhead, the page behind every template in src/assets/templates/figo/.
    emailTheme: {
      name: 'Figo Care',
      registrationNumber: '17029041',
      phone: '02081294661',
      // With www, as the letterhead prints it: the bare domain only redirects there.
      website: 'www.figocare.co.uk',
      addressLines: ['128 City Road', 'London EC1V 2NX'],
      signOff: 'The Figo Care Compliance Team',
      colors: {
        // The letterhead's dark green
        heading: '#264D30',
        // The letterhead's light green (#5DA043), darkened until white button text passes WCAG AA (4.5:1)
        accent: '#468433',
        accentLight: '#EEF5EB',
        text: '#2D2D3A',
        muted: '#6B6B7B',
        border: '#E6E6EC',
        page: '#F3F3F6',
        card: '#FFFFFF',
      },
      // Cut from the letterhead: its top strip, and the triangles from its bottom-left corner.
      images: { header: 'figo/header.png', footer: 'figo/footer.png' },
    },
    mailbox: {
      from: env.FIGO_EMAIL_FROM,
      replyTo: env.FIGO_EMAIL_REPLY_TO,
      smtp: smtpSignIn({
        host: env.FIGO_SMTP_HOST,
        port: env.FIGO_SMTP_PORT,
        secure: env.FIGO_SMTP_SECURE,
        user: env.FIGO_SMTP_USER,
        pass: env.FIGO_SMTP_PASS,
        tenantId: env.FIGO_SMTP_OAUTH_TENANT_ID,
        clientId: env.FIGO_SMTP_OAUTH_CLIENT_ID,
        clientSecret: env.FIGO_SMTP_OAUTH_CLIENT_SECRET,
      }),
    },
    // The Forms are Figo's own templates, one entry per file in its applicationForms folder. The
    // five policies have no tags: each Candidate gets a copy as it stands.
    // PLACEHOLDER: the Profile and Reference Form templates are still copies of Yes Doc's files.
    // Changing Figo's manifest or templates never affects Yes Doc.
    generatedFiles: {
      folder: './src/assets/templates/figo',
      forms: [
        {
          template: 'applicationForms/Application-Form.docx',
          documentName: 'ApplicationForm',
          originalName: 'Application Form.docx',
          s3FileName: 'Application Form.docx',
        },
        {
          template: 'applicationForms/GDPR-Agreement.docx',
          documentName: 'GDPRAgreement',
          originalName: 'GDPR Agreement.docx',
          s3FileName: 'GDPR Agreement.docx',
        },
        {
          template: 'applicationForms/GDPR-Policy.docx',
          documentName: 'GDPRPolicy',
          originalName: 'GDPR Policy.docx',
          s3FileName: 'GDPR Policy.docx',
        },
        {
          template: 'applicationForms/Key-Information-Document.docx',
          documentName: 'KeyInformationDocument',
          originalName: 'Key Information Document.docx',
          s3FileName: 'Key Information Document.docx',
        },
        {
          template: 'applicationForms/Modern-Slavery-Policy.docx',
          documentName: 'ModernSlaveryPolicy',
          originalName: 'Modern Slavery Policy.docx',
          s3FileName: 'Modern Slavery Policy.docx',
        },
        {
          template: 'applicationForms/Night-Worker-Health-Assessment.docx',
          documentName: 'NightWorkerHealthAssessment',
          originalName: 'Night Worker Health Assessment.docx',
          s3FileName: 'Night Worker Health Assessment.docx',
        },
        {
          template: 'applicationForms/Recruitment-and-Onboarding-Policy.docx',
          documentName: 'RecruitmentAndOnboardingPolicy',
          originalName: 'Recruitment and Onboarding Policy.docx',
          s3FileName: 'Recruitment and Onboarding Policy.docx',
        },
        {
          template: 'applicationForms/Respectful-Behaviours-Declaration.docx',
          documentName: 'RespectfulBehavioursDeclaration',
          originalName: 'Respectful Behaviours Declaration.docx',
          s3FileName: 'Respectful Behaviours Declaration.docx',
        },
        {
          template: 'applicationForms/Safeguarding-Policy.docx',
          documentName: 'SafeguardingPolicy',
          originalName: 'Safeguarding Policy.docx',
          s3FileName: 'Safeguarding Policy.docx',
        },
        {
          template: 'applicationForms/Terms-of-Engagement.docx',
          documentName: 'TermsOfEngagement',
          originalName: 'Terms of Engagement.docx',
          s3FileName: 'Terms of Engagement.docx',
        },
        {
          template: 'applicationForms/Whistleblowing-Policy.docx',
          documentName: 'WhistleblowingPolicy',
          originalName: 'Whistleblowing Policy.docx',
          s3FileName: 'Whistleblowing Policy.docx',
        },
      ],
      // Every Profile template shares Yes Doc's data contract (see Yes Doc's profiles above).
      // Clarity Care UK and MID056 Best Lives are copies of Yes Doc's templates; the rest are Figo's own.
      profiles: [
        {
          template: 'profiles/Clarity-Staff-Profile_-_Care_UK_Care_Profile_Template_updated_May_2026.docx',
          documentName: 'ClarityStaffProfile',
          originalName: 'Clarity Staff Profile.docx',
          s3FileName: 'Clarity Staff Profile.docx',
        },
        {
          template: 'profiles/Eden_Future_Clarity_Staff_Profile_2025.docx',
          documentName: 'EdenFutureClarityStaffProfile',
          originalName: 'Eden Future Clarity Staff Profile.docx',
          s3FileName: 'Eden Future Clarity Staff Profile.docx',
        },
        {
          template: 'profiles/MID056_BestLives_Staff_Profile_V2_Oct_2025.docx',
          documentName: 'BestLivesStaffProfile',
          originalName: 'BestLives Staff Profile.docx',
          s3FileName: 'BestLives Staff Profile.docx',
        },
        {
          template: 'profiles/Swanton_Clarity_Staff_Profile.docx',
          documentName: 'SwantonClarityStaffProfile',
          originalName: 'Swanton Clarity Staff Profile.docx',
          s3FileName: 'Swanton Clarity Staff Profile.docx',
        },
        {
          template: 'profiles/AFG-Agency-Worker-Compliance–Checklist-17.11.26.docx',
          documentName: 'AfgComplianceChecklist',
          originalName: 'AFG Compliance Checklist.docx',
          s3FileName: 'AFG Compliance Checklist.docx',
        },
        {
          template: 'profiles/BOC-Scotland-Clarity-Staff-Profile-August-2026.docx',
          documentName: 'BocScotlandClarityStaffProfile',
          originalName: 'BOC Scotland Clarity Staff Profile.docx',
          s3FileName: 'BOC Scotland Clarity Staff Profile.docx',
        },
        {
          template: 'profiles/Berkley-Care-Group-Staff-Profile.docx',
          documentName: 'BerkleyCareGroupStaffProfile',
          originalName: 'Berkley Care Group Staff Profile.docx',
          s3FileName: 'Berkley Care Group Staff Profile.docx',
        },
        {
          template: 'profiles/Best-Lives-Clarity-Staff-Profile-October-2026.docx',
          documentName: 'BestLivesClarityStaffProfile',
          originalName: 'Best Lives Clarity Staff Profile.docx',
          s3FileName: 'Best Lives Clarity Staff Profile.docx',
        },
        {
          template: 'profiles/Brainkind-Staff-Profile-Form-2026.docx',
          documentName: 'BrainkindStaffProfile',
          originalName: 'Brainkind Staff Profile.docx',
          s3FileName: 'Brainkind Staff Profile.docx',
        },
        {
          template: 'profiles/Branded-Sanctuary-Agency-Staff-Profile-with-COVID-19--post-March-15-2022.docx',
          documentName: 'SanctuaryStaffProfile',
          originalName: 'Sanctuary Staff Profile.docx',
          s3FileName: 'Sanctuary Staff Profile.docx',
        },
        {
          template: 'profiles/Bupa-Care-Catering-Profile.docx',
          documentName: 'BupaCateringProfile',
          originalName: 'Bupa Catering Profile.docx',
          s3FileName: 'Bupa Catering Profile.docx',
        },
        {
          template: 'profiles/Bupa-Care-Profile.docx',
          documentName: 'BupaCareProfile',
          originalName: 'Bupa Care Profile.docx',
          s3FileName: 'Bupa Care Profile.docx',
        },
        {
          template: 'profiles/DBS-or-PVG-Compliance declaration.docx',
          documentName: 'DbsPvgComplianceDeclaration',
          originalName: 'DBS or PVG Compliance Declaration.docx',
          s3FileName: 'DBS or PVG Compliance Declaration.docx',
        },
        {
          template: 'profiles/UR-Supported-Living-Profile-Form-2026.docx',
          documentName: 'UrSupportedLivingProfile',
          originalName: 'UR Supported Living Profile.docx',
          s3FileName: 'UR Supported Living Profile.docx',
        },
      ],
      referenceForm: 'referenceForm/Reference-Form.docx',
    },
  },
} as const satisfies Record<string, CompanyDefinition>;

/** A Company's key: what is stored on records and sent in the `X-Company` header. */
export type CompanyKey = keyof typeof COMPANIES;

export const COMPANY_KEYS = Object.keys(COMPANIES) as CompanyKey[];

export const isCompanyKey = (value: unknown): value is CompanyKey =>
  typeof value === 'string' && Object.hasOwn(COMPANIES, value);

// Hostnames are case-insensitive.
const COMPANY_BY_API_HOSTNAME = new Map(COMPANY_KEYS.map((key) => [COMPANIES[key].apiHostname.toLowerCase(), key]));
if (COMPANY_BY_API_HOSTNAME.size !== COMPANY_KEYS.length) {
  // A shared hostname would put one Company's visitors on the other's site.
  const hostnames = COMPANY_KEYS.map((key) => `${key}: ${COMPANIES[key].apiHostname}`).join(', ');
  throw new Error(`Each Company needs its own API hostname, but they share one (${hostnames})`);
}

/** Every Company's web address, as a browser origin: the pages allowed to call this API with cookies. */
export const WEB_ORIGINS = COMPANY_KEYS.map((key) => new URL(COMPANIES[key].webUrl).origin);

/** The Company whose API hostname `hostname` is, or undefined when it is no Company's. */
export const companyServedOn = (hostname: string): CompanyKey | undefined =>
  COMPANY_BY_API_HOSTNAME.get(hostname.toLowerCase());

/** The Company of every Candidate added before Companies existed: Yes Doc was the only one. */
export const ORIGINAL_COMPANY: CompanyKey = 'yesdoc';

/**
 * The Company of everything sent to staff, such as their invitation and password reset. Staff
 * accounts belong to no Company and may log in on any Company's web address; their emails and
 * password links use Yes Doc's.
 */
export const STAFF_COMPANY: CompanyKey = 'yesdoc';
