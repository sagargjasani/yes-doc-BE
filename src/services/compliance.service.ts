import path from 'path';
import fse from 'fs-extra';
import dayjs from 'dayjs';
import CandidateProfileModel, { CandidateProfile } from '../models/CandidateProfile.model';
import { getVisaTypeLabel } from '../constants/allDocumentsList';
import {
  CandidateTrainings,
  TRAINING_CONFIGS,
  TrainingType,
} from '../models/CandidateTrainings.model';
import DocumentModel, { DocumentCategory } from '../models/Document.model';
import { CompanyKey } from '../config/companies';
import { generatedFileTemplates, GeneratedFileTemplate } from './generatedFiles.service';
import { candidateTrainingService } from './candidateTraining.service';
import PizZip from 'pizzip';
import { imageSize } from 'image-size';
import { generateDocx } from '../utils/docx';
import { renderPdfFirstPage } from '../utils/pdfToPng';
import { downloadS3File, getCandidateS3Key, uploadS3File } from './s3.service';
import { AppError } from '../utils/AppError';
import logger from '../utils/logger';

export const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PDF_MIME_TYPE = 'application/pdf';

/** Largest size (px) of an evidence image; fits the narrowest evidence column (Clarity, ~227px inside its margins). */
const EVIDENCE_IMAGE_BOX = { width: 220, height: 300 };

/**
 * The Candidate's own signature: the Document they sign the application form with, printed by
 * the same `{%signature}` tag the application forms use.
 */
const SIGNATURE_KEY = 'signature';
/** Size (px) of the signature, the same as the application forms print it. */
const SIGNATURE_IMAGE_SIZE: [number, number] = [55, 32];

/**
 * Image buffers by tag key: a Required Document key for the `{%images.<key>}` tags, and
 * `signature` for the `{%signature}` tag.
 */
export type EvidenceImages = Map<string, Buffer>;

/** A single work experience entry as consumed by `{#experiences}` blocks. */
export interface ComplianceExperienceData {
  organization: string;
  positionHeld: string;
  location: string;
  /** Kept raw so the `formatDate:"MMM YYYY"` filter can format it. */
  startDate: Date | string | null;
  endDate: Date | string | null;
}

/** A single mandatory training row as consumed by `trainings.<key>` tags. */
export interface ComplianceTrainingData {
  name: string;
  type: TrainingType | null;
  /** Kept raw so the `formatDate` filter can format it. */
  date: Date | string | null;
  /** Kept raw, like `date`. Printed by `{trainings.<key>.renewalDate | formatDate}`. */
  renewalDate: Date | string | null;
}

/**
 * The single object handed to docxtemplater. Built from the candidate profile
 * plus the candidate trainings record.
 */
export interface ComplianceRenderData {
  fullName: string;
  fullAddress: string;
  dateOfBirth: string;
  dbsNumber: string;
  dbsDate: string;
  dbsEmployerName: string;
  dbsIssuingBody: string;
  /** true, false, or null when nobody has answered: the declaration ticks neither box for null. */
  isDbsConviction: boolean | null;
  isDbsDisqualifies: boolean | null;
  dbsPrintName: string;
  /** A `DbsLevel` value, or '' when nobody has answered. Templates compare it, e.g. `dbsLevel === 'BASIC'`. */
  dbsLevel: string;
  /** The visa type's label, e.g. "Student". */
  visaType: string;
  visaExpiryDate: string;
  pvgNumber: string;
  pvgLevel: string;
  ssscNumber: string;
  ssscDate: string;
  nmcPin: string;
  nmcPinExpiryDate: string;
  /** Empty when hours are unrestricted, so templates can print Yes / No from it. */
  maxWeeklyHours: string;
  hepBStatus: string;
  /** true, false, or null when nobody has answered: templates print nothing for null. */
  hasCareHomeExperience: boolean | null;
  hasDementiaExperience: boolean | null;
  /** "Yes", "No" or '' when the application form left it unanswered. */
  hasRightToWork: string;
  hasDrivingLicence: string;
  /** "High", "Moderate", "Low" or ''. */
  englishProficiency: string;
  appliedFor: string;
  experiences: ComplianceExperienceData[];
  trainings: Record<string, ComplianceTrainingData>;
  [key: string]: unknown;
}

export interface GeneratedComplianceForm {
  documentId: string;
  documentName: string;
  fileName: string;
  s3Key: string;
  size: number;
  tempPath: string;
}

export interface GeneratedComplianceForms {
  candidateId: string;
  generatedAt: string;
  tempDirectory: string;
  total: number;
  files: GeneratedComplianceForm[];
}

type AddressParts = Pick<
  CandidateProfile,
  'addressLine1' | 'addressLine2' | 'townOrCity' | 'county' | 'postcode'
>;

const buildFullName = (candidate: CandidateProfile): string =>
  [candidate.firstName, candidate.middleName, candidate.lastName]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(' ');

const buildFullAddress = (candidate: AddressParts): string =>
  [
    candidate.addressLine1,
    candidate.addressLine2,
    candidate.townOrCity,
    candidate.county,
    candidate.postcode,
  ]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(', ');

const buildExperiences = (
  experiences: CandidateProfile['experiences']
): ComplianceExperienceData[] =>
  (experiences || []).map((experience) => ({
    organization: experience.organization || '',
    positionHeld: experience.positionHeld || '',
    location: experience.location || '',
    startDate: experience.startDate ?? null,
    endDate: experience.endDate ?? null,
  }));

const buildTrainings = (
  trainings: CandidateTrainings
): Record<string, ComplianceTrainingData> => {
  const entries = trainings as unknown as Record<
    string,
    { name?: string; type?: TrainingType | null; date?: Date | null; renewalDate?: Date | null } | undefined
  >;

  return Object.entries(TRAINING_CONFIGS).reduce<Record<string, ComplianceTrainingData>>(
    (acc, [key, config]) => {
      const entry = entries[key];
      acc[key] = {
        name: entry?.name || config.name,
        type: entry?.type ?? null,
        date: entry?.date ?? null,
        renewalDate: entry?.renewalDate ?? null,
      };
      return acc;
    },
    {}
  );
};

/** The application form stores yes/no answers as 'YES' / 'NO'. Profiles print "Yes" / "No". */
const yesNoLabel = (answer?: string): string => {
  const value = (answer || '').trim().toUpperCase();
  return value === 'YES' ? 'Yes' : value === 'NO' ? 'No' : '';
};

/**
 * Merges the candidate profile and its trainings into the single render object
 * expected by every staff profile template.
 */
export const buildComplianceRenderData = (
  profile: CandidateProfile,
  trainings: CandidateTrainings
): ComplianceRenderData => ({
  fullName: buildFullName(profile),
  fullAddress: buildFullAddress(profile),
  // The templates print {dateOfBirth} unfiltered, so it is pre-formatted here.
  dateOfBirth: profile.dateOfBirth ? dayjs(profile.dateOfBirth).format('DD/MM/YYYY') : '',
  dbsNumber: profile.dbsNumber || '',
  // Printed unfiltered as {dbsDate}, like {dateOfBirth}.
  dbsDate: profile.dbsDate ? dayjs(profile.dbsDate).format('DD/MM/YYYY') : '',
  dbsEmployerName: profile.dbsEmployerName || '',
  dbsIssuingBody: profile.dbsIssuingBody || '',
  isDbsConviction: profile.isDbsConviction ?? null,
  isDbsDisqualifies: profile.isDbsDisqualifies ?? null,
  dbsPrintName: profile.dbsPrintName || '',
  dbsLevel: profile.dbsLevel || '',
  visaType: getVisaTypeLabel(profile.visaType) || '',
  visaExpiryDate: profile.visaExpiryDate ? dayjs(profile.visaExpiryDate).format('DD/MM/YYYY') : '',
  pvgNumber: profile.pvgNumber || '',
  pvgLevel: profile.pvgLevel || '',
  ssscNumber: profile.ssscNumber || '',
  ssscDate: profile.ssscDate ? dayjs(profile.ssscDate).format('DD/MM/YYYY') : '',
  nmcPin: profile.nmcPin || '',
  nmcPinExpiryDate: profile.nmcPinExpiryDate ? dayjs(profile.nmcPinExpiryDate).format('DD/MM/YYYY') : '',
  maxWeeklyHours: profile.maxWeeklyHours != null ? String(profile.maxWeeklyHours) : '',
  hepBStatus: profile.hepBStatus || '',
  hasCareHomeExperience: profile.hasCareHomeExperience ?? null,
  hasDementiaExperience: profile.hasDementiaExperience ?? null,
  hasRightToWork: yesNoLabel(profile.hasRightToWork),
  hasDrivingLicence: yesNoLabel(profile.hasDrivingLicence),
  englishProficiency: profile.englishProficiency || '',
  appliedFor: profile.appliedFor || '',
  email: profile.email || '',
  mobile: profile.mobile || '',
  niNumber: profile.niNumber || '',
  postcode: profile.postcode || '',
  // Kept with raw dates so the `formatDate:"MMM YYYY"` filter still applies.
  experiences: buildExperiences(profile.experiences),
  trainings: buildTrainings(trainings),
});

/** Required Document keys used by `{%images.<key>}` tags across a Company's Profile templates. */
const scanEvidenceImageKeys = async (company: CompanyKey): Promise<string[]> => {
  const keys = new Set<string>();
  for (const { templatePath } of await generatedFileTemplates(company, 'profiles')) {
    const zip = new PizZip(await fse.readFile(templatePath));
    const text = zip.file('word/document.xml')!.asText().replace(/<[^>]+>/g, '');
    for (const [, key] of text.matchAll(/\{%images\.(\w+)\}/g)) keys.add(key);
    if (text.includes(`{%${SIGNATURE_KEY}}`)) keys.add(SIGNATURE_KEY);
  }
  return [...keys];
};

// The templates only change with a deploy, so each Company's are scanned once per process. A
// failed scan is not kept, so it is retried on the next generation.
const evidenceImageKeys = new Map<CompanyKey, Promise<string[]>>();
const getEvidenceImageKeys = (company: CompanyKey) => {
  if (!evidenceImageKeys.has(company)) {
    const scan = scanEvidenceImageKeys(company);
    scan.catch(() => evidenceImageKeys.delete(company));
    evidenceImageKeys.set(company, scan);
  }
  return evidenceImageKeys.get(company)!;
};

/**
 * Downloads the Candidate Documents the Company's Profile templates show as evidence and turns
 * each into an embeddable image: PNG/JPG as-is, PDFs as a render of their first page. Also loads
 * the Candidate's signature when a template prints it.
 * Any failure aborts generation, so a Profile never silently lacks evidence.
 */
export const buildEvidenceImages = async (candidateId: string, company: CompanyKey): Promise<EvidenceImages> => {
  const keys = await getEvidenceImageKeys(company);
  const documents = await DocumentModel.find({
    candidate: candidateId,
    category: DocumentCategory.DOCUMENT,
    documentName: { $in: keys.filter((key) => key !== SIGNATURE_KEY) },
  });

  const images: EvidenceImages = new Map();
  if (keys.includes(SIGNATURE_KEY)) {
    // Looked up the way the application forms do. A Candidate who has not signed yet gets an
    // empty signature space, like a Required Document that has not been uploaded.
    const signature = await DocumentModel.findOne({ candidate: candidateId, documentName: SIGNATURE_KEY });
    if (signature) {
      try {
        images.set(SIGNATURE_KEY, await downloadS3File(signature.s3Key));
      } catch (error) {
        logger.error(`Failed to prepare the signature image for candidate ${candidateId}`, error);
        throw new AppError('Failed to prepare the signature image', 500);
      }
    }
  }
  for (const document of documents) {
    try {
      const file = await downloadS3File(document.s3Key);
      if (document.mimeType !== PDF_MIME_TYPE) {
        images.set(document.documentName, file);
        continue;
      }

      const { png, pageCount } = await renderPdfFirstPage(file);
      if (pageCount > 1) {
        logger.warn(
          `${document.documentName} for candidate ${candidateId} has ${pageCount} pages; only the first is shown`
        );
      }
      images.set(document.documentName, png);
    } catch (error) {
      logger.error(`Failed to prepare ${document.documentName} image for candidate ${candidateId}`, error);
      throw new AppError(`Failed to prepare the ${document.documentName} image`, 500);
    }
  }
  return images;
};

/** Scales an image down to fit the evidence column, keeping its aspect ratio. */
const fitEvidenceImage = (image: Buffer): [number, number] => {
  const { width = EVIDENCE_IMAGE_BOX.width, height = EVIDENCE_IMAGE_BOX.height } = imageSize(image);
  const scale = Math.min(1, EVIDENCE_IMAGE_BOX.width / width, EVIDENCE_IMAGE_BOX.height / height);
  return [Math.round(width * scale), Math.round(height * scale)];
};

const renderTemplate = async (
  form: GeneratedFileTemplate,
  renderData: ComplianceRenderData,
  evidenceImages: EvidenceImages
): Promise<Buffer> => {
  try {
    return await generateDocx({
      templatePath: form.templatePath,
      data: renderData,
      // The image module treats any object tag value as already resolved, so tags carry
      // the Required Document key and the buffer is looked up here.
      imageOptions: {
        getImage: (key) => evidenceImages.get(key)!,
        getSize: (image, key) => (key === SIGNATURE_KEY ? SIGNATURE_IMAGE_SIZE : fitEvidenceImage(image)),
      },
      // Training dates are legitimately null until completed, which would otherwise
      // flood the logs with "missing tag" warnings on every generation.
      nullGetter: () => '',
    });
  } catch (error) {
    logger.error(`Failed to generate compliance form "${form.originalName}"`, error);
    throw new AppError(`Failed to generate ${form.originalName}`, 500);
  }
};

/**
 * Generates every Profile in the Candidate's Company's manifest, whoever asks:
 * renders each template, writes it to ./temps/<candidateId>/, uploads it to S3
 * and upserts the matching Document record.
 */
export const generateComplianceForms = async (
  candidateId: string
): Promise<GeneratedComplianceForms> => {
  const profile = await CandidateProfileModel.findById(candidateId);
  if (!profile) {
    throw new AppError('Candidate profile not found', 404);
  }

  const profiles = await generatedFileTemplates(profile.company, 'profiles');
  const trainings = await candidateTrainingService.getCandidateTrainings(candidateId);
  // Built before anything is uploaded, so a failure here leaves no partial set of Profiles.
  const evidenceImages = await buildEvidenceImages(candidateId, profile.company);
  const renderData = {
    ...buildComplianceRenderData(profile, trainings),
    images: Object.fromEntries(
      [...evidenceImages.keys()].filter((key) => key !== SIGNATURE_KEY).map((key) => [key, key])
    ),
    // Set only when the Candidate has signed, so {%signature} is otherwise left empty.
    ...(evidenceImages.has(SIGNATURE_KEY) ? { [SIGNATURE_KEY]: SIGNATURE_KEY } : {}),
    todayDate: dayjs().format('DD/MM/YYYY'),
  };

  // Relative to the backend working directory, i.e. backend/temps/<candidateId>/
  const tempDirectory = path.join('./temps', candidateId);
  await fse.ensureDir(tempDirectory);

  const files: GeneratedComplianceForm[] = [];

  for (const form of profiles) {
    const docxBuffer = await renderTemplate(form, renderData, evidenceImages);

    const tempPath = path.join(tempDirectory, form.s3FileName);
    await fse.writeFile(tempPath, docxBuffer);

    const s3Key = getCandidateS3Key(
      candidateId,
      DocumentCategory.PROFILE,
      form.s3FileName.replace(/\.docx$/i, ''),
      'docx'
    );
    await uploadS3File(s3Key, docxBuffer, DOCX_MIME_TYPE);

    const document = await DocumentModel.findOneAndUpdate(
      {
        candidate: candidateId,
        category: DocumentCategory.PROFILE,
        documentName: form.documentName,
      },
      {
        candidate: candidateId,
        company: profile.company,
        s3Key,
        originalName: form.originalName,
        mimeType: DOCX_MIME_TYPE,
        category: DocumentCategory.PROFILE,
        documentName: form.documentName,
        size: docxBuffer.length,
      },
      { new: true, upsert: true }
    );

    files.push({
      documentId: document._id.toString(),
      documentName: form.documentName,
      fileName: form.originalName,
      s3Key,
      size: docxBuffer.length,
      tempPath,
    });
  }

  logger.info(
    `Generated ${files.length} compliance form(s) for candidate ${candidateId} in ${tempDirectory}`
  );

  return {
    candidateId,
    generatedAt: dayjs().toISOString(),
    // Absolute path so the UI can show where the files were written.
    tempDirectory: path.resolve(tempDirectory),
    total: files.length,
    files: files.map((file) => ({ ...file, tempPath: path.resolve(file.tempPath) })),
  };
};
