import path from 'path';
import fse from 'fs-extra';
import { COMPANIES, CompanyKey, GeneratedFile, GeneratedFileList } from '../config/companies';
import { AppError } from '../utils/AppError';

/** A file in a Company's manifest, with the path its template is read from. */
export interface GeneratedFileTemplate extends GeneratedFile {
  templatePath: string;
}

/**
 * The path of `template` in `company`'s template folder. Fails, naming the Company and the
 * template, when the folder has no file of exactly that name: a missing template is never taken
 * from the other Company, and a name in the wrong letter case fails on macOS as it would on Linux.
 */
const templatePath = async (company: CompanyKey, template: string): Promise<string> => {
  const { displayName, generatedFiles } = COMPANIES[company];
  const filePath = path.join(generatedFiles.folder, template);
  const names = await fse.readdir(path.dirname(filePath)).catch((): string[] => []);
  if (!names.includes(path.basename(filePath))) {
    throw new AppError(`The ${displayName} template "${template}" is missing`, 500);
  }
  return filePath;
};

/**
 * `company`'s Forms or Profiles, each with the path of its template. Every template is checked
 * before any file is generated, so a missing one leaves no partial set.
 */
export const generatedFileTemplates = (
  company: CompanyKey,
  list: GeneratedFileList
): Promise<GeneratedFileTemplate[]> =>
  Promise.all(
    COMPANIES[company].generatedFiles[list].map(async (file) => ({
      ...file,
      templatePath: await templatePath(company, file.template),
    }))
  );

/** The path of `company`'s Reference Form template. Fails, naming both, when it is missing. */
export const referenceFormTemplatePath = (company: CompanyKey): Promise<string> =>
  templatePath(company, COMPANIES[company].generatedFiles.referenceForm);
