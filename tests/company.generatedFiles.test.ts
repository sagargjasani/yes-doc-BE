import os from 'node:os';
import path from 'node:path';
import fse from 'fs-extra';
import PizZip from 'pizzip';
import { COMPANIES, COMPANY_KEYS, type CompanyKey, type GeneratedFile, type GeneratedFilesManifest } from '../src/config/companies';
import { uploadS3File } from '../src/services/s3.service';
import { candidateIn, staffIn } from './helpers/auth';
import { serveImagesFromS3, upload } from './helpers/documents';
import { REFEREE, refereeSigns, sendReferenceRequest, submitReferenceForm } from './helpers/references';
import { otherCompanyThan } from './helpers/companies';

/** Every template in a Company's manifest, by its path in the Company's folder. */
const templatesOf = ({ forms, profiles, referenceForm }: GeneratedFilesManifest) =>
  [...forms, ...profiles].map((file) => file.template).concat(referenceForm);

describe("each Company's manifest", () => {
  it.each(COMPANY_KEYS)("names only templates that are in %s's folder with exactly that name", (company) => {
    const { folder } = COMPANIES[company].generatedFiles;
    const templates = templatesOf(COMPANIES[company].generatedFiles);

    // A directory listing, not an existence check: macOS ignores letter case, the Linux host does not
    const missing = templates.filter(
      (template) => !fse.readdirSync(path.join(folder, path.dirname(template))).includes(path.basename(template))
    );

    expect(templates.length).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it('gives each Company a template folder of its own', () => {
    const folders = COMPANY_KEYS.map((company) => path.resolve(COMPANIES[company].generatedFiles.folder));

    expect(new Set(folders).size).toBe(COMPANY_KEYS.length);
  });
});

/** The text written at the top of every template in a Company's marked folder. */
const marker = (company: CompanyKey) => `Template of ${company}`;

const documentText = (docx: Buffer) =>
  new PizZip(docx).file('word/document.xml')!.asText().replace(/<[^>]+>/g, '');

/** Writes a paragraph reading `text` at the top of the template `file`. */
const writeAtTop = async (file: string, text: string) => {
  const zip = new PizZip(await fse.readFile(file));
  const xml = zip.file('word/document.xml')!.asText();
  zip.file('word/document.xml', xml.replace('<w:body>', `<w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p>`));
  await fse.writeFile(file, zip.generate({ type: 'nodebuffer' }));
};

/** Copies a Company's template folder to `folder`, writing the Company's marker at the top of every template. */
const copyMarked = async (company: CompanyKey, folder: string) => {
  const manifest = COMPANIES[company].generatedFiles;
  await fse.copy(manifest.folder, folder);
  for (const template of templatesOf(manifest)) await writeAtTop(path.join(folder, template), marker(company));
};

/** The files generated in `category` and uploaded to S3, by file name, as text. */
const uploaded = (category: 'Form' | 'Profile') =>
  Object.fromEntries(
    jest
      .mocked(uploadS3File)
      .mock.calls.filter(([key]) => key.includes(`/${category}/`))
      .map(([key, file]) => [path.basename(key), documentText(file as Buffer)])
  );

/** Staff with `selected` selected approve the application of a Candidate in `company`, who has signed it. */
const approveApplication = async (company: CompanyKey, selected: CompanyKey) => {
  const candidate = await candidateIn(company, { applicationStatus: 'APPLICATION_FORM_SUBMITTED' });
  await upload(candidate.agent, 'signature', { category: 'Form', mimeType: 'image/png', filename: 'signature.png' });
  serveImagesFromS3();
  return (await staffIn(selected)).put(`/api/candidates/application-form/${candidate.id}/approve`);
};

/** Staff with `selected` selected generate the Profiles of a Candidate in `company`. */
const generateProfiles = async (company: CompanyKey, selected: CompanyKey) => {
  const candidate = await candidateIn(company);
  return (await staffIn(selected)).post(`/api/candidates/${candidate.id}/compliance`);
};

/** Staff with `selected` selected approve a signed Reference Form about a Candidate in `company`. */
const approveReferenceForm = async (company: CompanyKey, selected: CompanyKey) => {
  const candidate = await candidateIn(company, REFEREE);
  const staff = await staffIn(selected);
  const { formId, token, referee } = await sendReferenceRequest(staff, candidate.id);
  await refereeSigns(referee, token);
  await submitReferenceForm(referee, token);
  serveImagesFromS3();
  return staff.post(`/api/reference-forms/${formId}/approve`);
};

// Each Company reads a marked copy of its own folder, so a generated file shows whose template it
// came from.
describe('generated files', () => {
  let markedRoot: string;
  const restores: Array<() => void> = [];
  const undoAfterTest: Array<() => unknown> = [];

  beforeAll(async () => {
    markedRoot = await fse.mkdtemp(path.join(os.tmpdir(), 'hey-doc-templates-'));
    for (const company of COMPANY_KEYS) {
      const folder = path.join(markedRoot, company);
      await copyMarked(company, folder);
      const manifest: GeneratedFilesManifest = COMPANIES[company].generatedFiles;
      restores.push(jest.replaceProperty(manifest, 'folder', folder).restore);
    }
  });

  afterEach(async () => {
    for (const undo of undoAfterTest.splice(0)) await undo();
  });

  afterAll(async () => {
    restores.splice(0).forEach((restore) => restore());
    await fse.remove(markedRoot);
  });

  /** Deletes one of a Company's templates from its marked folder until the test ends. */
  const deleteTemplate = async (company: CompanyKey, template: string) => {
    const file = path.join(COMPANIES[company].generatedFiles.folder, template);
    const content = await fse.readFile(file);
    await fse.remove(file);
    undoAfterTest.push(() => fse.writeFile(file, content));
  };

  /** Changes one entry of a Company's manifest until the test ends. */
  const changeManifest = <K extends keyof GeneratedFilesManifest>(company: CompanyKey, key: K, value: GeneratedFilesManifest[K]) => {
    const manifest: GeneratedFilesManifest = COMPANIES[company].generatedFiles;
    undoAfterTest.push(jest.replaceProperty(manifest, key, value).restore);
  };

  // Staff have the other Company selected, so a file from the Candidate's Company's template took
  // the Company from the Candidate, never from the Selected Company.
  describe.each(COMPANY_KEYS.map((company) => [company, otherCompanyThan(company)]))(
    'for a %s Candidate, while staff have %s selected',
    (company, selected) => {
      it("approving the application generates every Form in the Candidate's Company's manifest, from its folder", async () => {
        const res = await approveApplication(company, selected);

        expect(res.status).toBe(200);
        const forms = uploaded('Form');
        expect(Object.keys(forms)).toHaveLength(COMPANIES[company].generatedFiles.forms.length);
        for (const text of Object.values(forms)) {
          expect(text).toContain(marker(company));
          expect(text).not.toContain(marker(selected));
        }
      });

      it("generating Profiles generates every Profile in the Candidate's Company's manifest, from its folder", async () => {
        const res = await generateProfiles(company, selected);

        expect(res.status).toBe(200);
        const profiles = uploaded('Profile');
        expect(Object.keys(profiles)).toHaveLength(COMPANIES[company].generatedFiles.profiles.length);
        for (const text of Object.values(profiles)) {
          expect(text).toContain(marker(company));
          expect(text).not.toContain(marker(selected));
        }
      });

      it("approving a Reference Form generates it from the Candidate's Company's template", async () => {
        const res = await approveReferenceForm(company, selected);

        expect(res.status).toBe(200);
        const { 'Reference Form 1.docx': referenceForm } = uploaded('Form');
        expect(referenceForm).toContain(marker(company));
        expect(referenceForm).not.toContain(marker(selected));
      });

      // The other Company's folder still has the template, so a fallback to it would upload a file.
      it.each([
        ['approving the application', approveApplication, (manifest: GeneratedFilesManifest) => manifest.forms.at(-1)!.template],
        ['generating Profiles', generateProfiles, (manifest: GeneratedFilesManifest) => manifest.profiles.at(-1)!.template],
        ['approving a Reference Form', approveReferenceForm, (manifest: GeneratedFilesManifest) => manifest.referenceForm],
      ])('%s fails, naming the Company and the template, when the template is missing', async (_, generate, templateOf) => {
        const template = templateOf(COMPANIES[company].generatedFiles);
        await deleteTemplate(company, template);

        const res = await generate(company, selected);

        expect(res.status).toBe(500);
        expect(res.body.message).toContain(COMPANIES[company].displayName);
        expect(res.body.message).toContain(template);
        expect(uploadS3File).not.toHaveBeenCalled();
      });
    }
  );

  // A file of the Company's own replaces a whole list, giving one of another length and content.
  describe.each(COMPANY_KEYS.map((company) => [company, otherCompanyThan(company)]))(
    "a manifest change of %s's own leaves %s's generated files as they were",
    (company, other) => {
      const ownFile = (template: string): GeneratedFile => ({
        template,
        documentName: 'WelcomeLetter',
        originalName: 'Welcome Letter.docx',
        s3FileName: 'Welcome Letter.docx',
      });

      it('for Forms', async () => {
        changeManifest(company, 'forms', [ownFile(COMPANIES[company].generatedFiles.forms[0].template)]);

        await approveApplication(company, company);
        expect(Object.keys(uploaded('Form'))).toEqual(['Welcome Letter.docx']);
        jest.mocked(uploadS3File).mockClear();

        await approveApplication(other, other);
        expect(Object.keys(uploaded('Form'))).toHaveLength(COMPANIES[other].generatedFiles.forms.length);
        expect(uploaded('Form')).not.toHaveProperty(['Welcome Letter.docx']);
      });

      it('for Profiles', async () => {
        changeManifest(company, 'profiles', [ownFile(COMPANIES[company].generatedFiles.profiles[0].template)]);

        const own = await generateProfiles(company, company);
        expect(own.body.data.files.map((file: { fileName: string }) => file.fileName)).toEqual(['Welcome Letter.docx']);

        const others = await generateProfiles(other, other);
        expect(others.body.data.total).toBe(COMPANIES[other].generatedFiles.profiles.length);
        expect(others.body.data.files.map((file: { fileName: string }) => file.fileName)).not.toContain('Welcome Letter.docx');
      });

      it('for the Reference Form', async () => {
        const { folder, referenceForm } = COMPANIES[company].generatedFiles;
        const ownTemplate = 'referenceForm/Own-Reference-Form.docx';
        await fse.copy(path.join(folder, referenceForm), path.join(folder, ownTemplate));
        await writeAtTop(path.join(folder, ownTemplate), 'Own Reference Form');
        undoAfterTest.push(() => fse.remove(path.join(folder, ownTemplate)));
        changeManifest(company, 'referenceForm', ownTemplate);

        await approveReferenceForm(company, company);
        expect(uploaded('Form')['Reference Form 1.docx']).toContain('Own Reference Form');
        jest.mocked(uploadS3File).mockClear();

        await approveReferenceForm(other, other);
        expect(uploaded('Form')['Reference Form 1.docx']).not.toContain('Own Reference Form');
      });
    }
  );

  it("keeps the storage keys of a Yes Doc Candidate's generated files", async () => {
    await approveApplication('yesdoc', 'yesdoc');
    await generateProfiles('yesdoc', 'yesdoc');
    await approveReferenceForm('yesdoc', 'yesdoc');

    // After candidates/<candidateId>/
    const keys = jest.mocked(uploadS3File).mock.calls.map(([key]) => key.split('/').slice(2).join('/'));
    expect(keys).toEqual([
      'Form/Application Form.docx',
      'Form/Agency Handbook.docx',
      'Form/Clinical And Medication Scenerios Assesment.docx',
      'Form/Fitness to Work.docx',
      'Form/GDPR Agreement.docx',
      'Form/Job Description.docx',
      'Form/Key Information Document.docx',
      'Form/Night Worker Health Assessment.docx',
      'Form/Terms of Engagement.docx',
      'Profile/Clarity Staff Profile.docx',
      'Profile/Eden Future Clarity Staff Profile.docx',
      'Profile/BestLives Staff Profile.docx',
      'Profile/Swanton Clarity Staff Profile.docx',
      'Form/Reference Form 1.docx',
    ]);
  });
});
