import mongoose from 'mongoose';
import dayjs from 'dayjs';
import crypto from 'crypto';
import UserModel, { Role } from '../models/User.model';
import CandidateProfileModel from '../models/CandidateProfile.model';
import { AddCandidateDto } from '../validation/candidate.dto';
import { hashPassword } from '../utils/password';
import { AppError } from '../utils/AppError';
import { sendAccountSetupEmail } from '../emails/accountEmails';
import { sendEmail } from '../emails/send';
import { ACCOUNT_SETUP_LINK_HOURS } from '../constants/linkExpiry';
import DocumentModel, { DocumentCategory } from '../models/Document.model';
import fse from "fs-extra";
import { downloadS3File, generatePresignedGetUrl, uploadS3File, getCandidateS3Key } from './s3.service';
import { formatDates } from '../utils/formatters';
import { generateDocx } from '../utils/docx';
import { generatedFileTemplates } from './generatedFiles.service';
import { CompanyKey } from '../config/companies';
import { assertCandidateContactFree } from './contactUniqueness.service';

export class CandidateService {
  /**
   * Adds a Candidate to `company`: their account and profile both belong to it, for good. Returns the
   * profile, and whether the invitation to set a password was sent: false when it was not asked for,
   * or could not be sent (the Candidate is still added; ADR 0001).
   */
  async addCandidate(data: AddCandidateDto, company: CompanyKey) {
    await assertCandidateContactFree(company, data);

    // Generate a secure random dummy password and hash it
    const dummyPassword = crypto.randomBytes(32).toString('hex');
    const hashedPassword = await hashPassword(dummyPassword);

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      // 1. Create the User
      const [newUser] = await UserModel.create([{
        firstName: data.firstName,
        middleName: data.middleName,
        lastName: data.lastName,
        email: data.email,
        mobile: data.mobile,
        password: hashedPassword,
        role: Role.CANDIDATE,
        company,
      }], { session });

      // 2. Create CandidateProfile
      const [candidateProfile] = await CandidateProfileModel.create([{
        user: newUser._id,
        company,
        firstName: newUser.firstName,
        middleName: newUser.middleName,
        lastName: newUser.lastName,
        email: newUser.email,
        mobile: newUser.mobile,
        consultant: data.consultant || null,
        appliedFor: data.appliedFor,
        location: data.location,
        applicationStatus: "INITIATED"
      }] as any, { session });

      // 3. Generate setup password token
      const resetToken = crypto.randomBytes(32).toString('hex');
      const hash = crypto.createHash('sha256').update(resetToken).digest('hex');

      newUser.resetPasswordToken = hash;
      newUser.resetPasswordExpires = dayjs().add(ACCOUNT_SETUP_LINK_HOURS, 'hour').toDate();
      await newUser.save({ session });

      await session.commitTransaction();

      // 4. Send email (outside of transaction since it's external)
      const invitationSent = data.sendRegistrationLink ? await sendAccountSetupEmail(newUser, resetToken) : false;

      return { profile: candidateProfile, invitationSent };
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  }

  async sendRegistrationLink(userId: string) {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new AppError('User not found', 404);
    }

    // Generate setup password token
    const resetToken = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(resetToken).digest('hex');

    user.resetPasswordToken = hash;
    user.resetPasswordExpires = dayjs().add(ACCOUNT_SETUP_LINK_HOURS, 'hour').toDate();
    await CandidateProfileModel.findOneAndUpdate({ user: userId }, { applicationStatus: "APPLICATION_FORM_SENT" });
    await user.save();

    await sendAccountSetupEmail(user, resetToken);
  }

  async getMe(userId: string) {
    const profile = await CandidateProfileModel.findOne({ user: userId }).populate('consultant', 'firstName lastName email');
    if (!profile) {
      throw new AppError('Candidate profile not found', 404);
    }
    return profile;
  }

  async submitApplicationForm(userId: string, applicationData: any) {
    // Basic update for now, ideally we should validate this data
    const profile = await CandidateProfileModel.findOne({ user: userId });
    if (!profile) {
      throw new AppError('Candidate profile not found', 404);
    }

    // Set fields from applicationData
    Object.assign(profile, applicationData);

    // Explicitly update status
    profile.applicationStatus = 'APPLICATION_FORM_SUBMITTED';

    await profile.save();
    return profile;
  }

  /** The application forms of `company`'s Candidates that await a decision from staff. */
  async getSubmittedApplicationForms(company: CompanyKey) {
    const profiles = await CandidateProfileModel.find({ company, applicationStatus: 'APPLICATION_FORM_SUBMITTED' })
      .populate('consultant', 'firstName lastName email')
      .select('firstName middleName lastName consultant updatedAt applicationStatus');
    return profiles;
  }

  async getApplicationFormById(id: string) {
    const profile = await CandidateProfileModel.findById(id).populate('consultant', 'firstName lastName email');
    if (!profile) {
      throw new AppError('Candidate profile not found', 404);
    }

    const signatureDoc = await DocumentModel.findOne({
      candidate: id,
      documentName: 'signature'
    });

    let signatureUrl = null;
    if (signatureDoc) {
      signatureUrl = await generatePresignedGetUrl(signatureDoc.s3Key);
    }

    return {
      ...profile.toJSON(),
      signature: signatureUrl
    };
  }

  async approveApplicationForm(id: string) {
    try {
      const profile = await CandidateProfileModel.findById(id);
      if (!profile) {
        throw new AppError('Candidate profile not found', 404);
      }

      // The Candidate's Company's Forms, whoever approves
      const forms = await generatedFileTemplates(profile.company, 'forms');

      const singatureKey = await DocumentModel.findOne({
        candidate: id,
        documentName: 'signature'
      });
      if (!singatureKey) {
        throw new AppError('Signature not found', 404);
      }

      const signatureBuffer = await downloadS3File(singatureKey.s3Key);
      const signPath = `./temps/${id}/sign.png`;

      await fse.outputFile(signPath, signatureBuffer);

      profile.applicationApproveDate = new Date();

      const profileData = formatDates({
        ...profile.toJSON(),
        signature: signPath,
      });


      for (const form of forms) {
        const docxBuffer = await generateDocx({
          templatePath: form.templatePath,
          data: profileData,
        });
        const s3Key = getCandidateS3Key(id, DocumentCategory.FORM, form.s3FileName);
        await uploadS3File(
          s3Key,
          docxBuffer,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        );
        await DocumentModel.findOneAndUpdate(
          { candidate: id, category: DocumentCategory.FORM, documentName: form.documentName },
          {
            candidate: id,
            company: profile.company,
            s3Key,
            originalName: form.originalName,
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            category: DocumentCategory.FORM,
            size: docxBuffer.length,
          },
          { upsert: true, new: true }
        );
        await fse.writeFile(`./temps/${id}/${form.s3FileName}`, docxBuffer);
      }

      fse.rmSync(`./temps/${id}`, { recursive: true, force: true });

      profile.applicationStatus = 'APPLICATION_FORM_APPROVED';
      await profile.save();

      await sendEmail('applicationApproved', {
        to: profile.email,
        company: profile.company,
        props: { firstName: profile.firstName, uploadPath: '/candidate/document-form' },
      });
      return profile;
    } catch (error) {
      console.log("Error in candidateService.approveApplicationForm :>> ", error);
      throw error;
    }
  }

  async requestApplicationFormChanges(id: string, reason: string) {
    const profile = await CandidateProfileModel.findById(id);
    if (!profile) {
      throw new AppError('Candidate profile not found', 404);
    }

    profile.applicationStatus = 'APPLICATION_FORM_SENT';
    await profile.save();

    await sendEmail('applicationChangesRequired', {
      to: profile.email,
      company: profile.company,
      props: { firstName: profile.firstName, reason, applicationPath: '/candidate/application-form' },
    });
    return profile;
  }

  /** The Candidates of `company` whose name or email matches `q`, newest first. */
  async searchCandidates(company: CompanyKey, q: string, page = 1, limit = 10) {
    const trimmedQ = q.trim();
    if (!trimmedQ || trimmedQ.length < 3) {
      return {
        candidates: [],
        pagination: {
          total: 0,
          page: Number(page),
          limit: Number(limit),
          totalPages: 0,
          hasNextPage: false,
        },
      };
    }

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.max(1, Number(limit));
    const skip = (pageNum - 1) * limitNum;

    const regex = new RegExp(trimmedQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

    const filter = {
      company,
      $or: [
        { firstName: { $regex: regex } },
        { lastName: { $regex: regex } },
        { email: { $regex: regex } },
        {
          $expr: {
            $regexMatch: {
              input: { $concat: ['$firstName', ' ', '$lastName'] },
              regex: trimmedQ,
              options: 'i',
            },
          },
        },
      ],
    };

    const total = await CandidateProfileModel.countDocuments(filter);
    const candidates = await CandidateProfileModel.find(filter)
      .populate('consultant', 'firstName lastName email')
      .select('firstName middleName lastName email mobile consultant applicationStatus location appliedFor createdAt')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum);

    const totalPages = Math.ceil(total / limitNum);

    return {
      candidates,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages,
        hasNextPage: pageNum < totalPages,
      },
    };
  }

  async getCandidateById(id: string) {
    const profile = await CandidateProfileModel.findById(id).populate('consultant', 'firstName lastName email mobile');
    if (!profile) {
      throw new AppError('Candidate profile not found', 404);
    }
    return profile;
  }

  async updateCandidateProfile(id: string, updateData: any) {
    const profile = await CandidateProfileModel.findById(id);
    if (!profile) {
      throw new AppError('Candidate profile not found', 404);
    }

    delete updateData._id;
    delete updateData.user;
    delete updateData.createdAt;
    delete updateData.updatedAt;

    await assertCandidateContactFree(profile.company, updateData, profile.user._id);

    Object.assign(profile, updateData);
    await profile.save();

    if (
      updateData.firstName ||
      updateData.lastName ||
      updateData.email ||
      updateData.mobile ||
      updateData.middleName !== undefined
    ) {
      const userUpdate: Record<string, any> = {};
      if (updateData.firstName) userUpdate.firstName = updateData.firstName;
      if (updateData.lastName) userUpdate.lastName = updateData.lastName;
      if (updateData.email) userUpdate.email = updateData.email;
      if (updateData.mobile) userUpdate.mobile = updateData.mobile;
      if (updateData.middleName !== undefined) userUpdate.middleName = updateData.middleName;

      await UserModel.findByIdAndUpdate(profile.user, userUpdate);
    }

    return CandidateProfileModel.findById(id).populate('consultant', 'firstName lastName email mobile');
  }
}

export const candidateService = new CandidateService();
