import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { generatePresignedPostUrl, generatePresignedGetUrl, getCandidateS3Key, deleteS3File } from '../services/s3.service';
import DocumentModel from '../models/Document.model';
import CandidateProfileModel from '../models/CandidateProfile.model';
import { candidateDocumentService, isRequiredDocumentUpload } from '../services/candidateDocument.service';
import { AppError } from '../utils/AppError';
import { getStaffDocument } from '../constants/allDocumentsList';
import { DocumentCategory } from '../models/Document.model';

/**
 * Staff adding a new file of category Document may only add a Staff Document (DBS, Right to Work).
 * Replacing an existing file (documentId given) is not limited.
 */
const staffDocumentFor = (category: string, documentName: string, documentId?: string) => {
  if (category !== DocumentCategory.DOCUMENT || documentId) return null;
  const staffDocument = getStaffDocument(documentName);
  if (!staffDocument) {
    throw new AppError('Staff can only upload a DBS or Right to Work document here', 400);
  }
  return staffDocument;
};

export const getPresignedUploadUrl = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { filename, contentType, category, size, documentName, candidateId, documentId } = req.body;

    if (!filename || !contentType || !category || !size || !documentName) {
      return next(new AppError('Please provide filename, contentType, category, size, and documentName', 400));
    }

    let candidateProfile;
    let s3Key: string | undefined;
    if (req.user && isRequiredDocumentUpload(req.user.role, category)) {
      // Candidate Documents: the server decides the stored name and key
      const target = await candidateDocumentService.prepareUpload(req.user._id.toString(), documentName, contentType);
      candidateProfile = target.profile;
      s3Key = target.s3Key;
    } else if (candidateId) {
      candidateProfile = await CandidateProfileModel.findById(candidateId);
    } else if (documentId) {
      const existingDoc = await DocumentModel.findById(documentId);
      if (existingDoc) {
        candidateProfile = await CandidateProfileModel.findById(existingDoc.candidate);
      }
    } else {
      candidateProfile = await CandidateProfileModel.findOne({ user: req.user?._id });
    }

    if (!candidateProfile) {
      return next(new AppError('Candidate profile not found', 404));
    }

    // Default sizes based on implementation plan: 5MB for compressed images, 10MB for others
    let maxSize = 10 * 1024 * 1024; // 10MB
    if (contentType.startsWith('image/')) {
      maxSize = 5 * 1024 * 1024; // 5MB
    }

    if (size > maxSize) {
      return next(new AppError(`File size exceeds limit of ${maxSize / (1024 * 1024)}MB`, 400));
    }

    const extension = filename.split('.').pop();
    // Staff Documents are stored under their label, like Candidate Documents (e.g. "Right to Work.pdf")
    const staffDocument = s3Key ? null : staffDocumentFor(category, documentName, documentId);
    s3Key ??= getCandidateS3Key(
      candidateProfile._id.toString(),
      category,
      staffDocument ? staffDocument.label : documentName,
      extension
    );

    const { url, fields } = await generatePresignedPostUrl(s3Key, contentType, maxSize);

    res.status(200).json({
      status: 'success',
      data: {
        url,
        fields,
        s3Key,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const confirmUpload = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { s3Key, originalName, mimeType, category, size, documentName, candidateId, documentId } = req.body;

    if (req.user && isRequiredDocumentUpload(req.user.role, category)) {
      const document = await candidateDocumentService.confirmUpload(req.user._id.toString(), {
        s3Key,
        mimeType,
        size,
        documentName,
      });
      res.status(201).json({ status: 'success', data: { document } });
      return;
    }

    let candidateProfile;
    if (candidateId) {
      candidateProfile = await CandidateProfileModel.findById(candidateId);
    } else if (documentId) {
      const existingDoc = await DocumentModel.findById(documentId);
      if (existingDoc) {
        candidateProfile = await CandidateProfileModel.findById(existingDoc.candidate);
      }
    } else {
      candidateProfile = await CandidateProfileModel.findOne({ user: req.user?._id });
    }

    if (!candidateProfile) {
      return next(new AppError('Candidate profile not found', 404));
    }

    // A Staff Document is shown under its label, whatever the uploaded file was called
    const staffDocument = staffDocumentFor(category, documentName, documentId);
    const shownName = staffDocument ? `${staffDocument.label}.${String(s3Key).split('.').pop()}` : originalName;

    let document;
    if (documentId) {
      const existingDoc = await DocumentModel.findById(documentId);
      if (existingDoc && existingDoc.s3Key && existingDoc.s3Key !== s3Key) {
        // Delete previous S3 file if the s3Key changed
        await deleteS3File(existingDoc.s3Key);
      }

      document = await DocumentModel.findByIdAndUpdate(
        documentId,
        {
          candidate: candidateProfile._id,
          s3Key,
          originalName,
          mimeType,
          category,
          size,
          documentName,
        },
        { new: true }
      );
    }

    if (!document) {
      // Find existing by candidate, category, and documentName
      const existingDoc = await DocumentModel.findOne({
        candidate: candidateProfile._id,
        category,
        documentName,
      });

      if (existingDoc && existingDoc.s3Key && existingDoc.s3Key !== s3Key) {
        await deleteS3File(existingDoc.s3Key);
      }

      document = await DocumentModel.findOneAndUpdate(
        { candidate: candidateProfile._id, category, documentName },
        {
          company: candidateProfile.company,
          s3Key,
          originalName: shownName,
          mimeType,
          category,
          size,
          documentName,
        },
        { new: true, upsert: true }
      );
    }

    res.status(201).json({
      status: 'success',
      data: { document },
    });
  } catch (error) {
    next(error);
  }
};

export const getDocumentDownloadUrl = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const document = await DocumentModel.findById(id);
    if (!document) {
      return next(new AppError('Document not found', 404));
    }

    // Optional: ensure the user has access to this document (either they own it or they are admin)
    // For now, if they are the candidate, ensure they own it.
    if (req.user?.role === 'candidate') {
      const candidateProfile = await CandidateProfileModel.findOne({ user: req.user._id });
      if (document.candidate.toString() !== candidateProfile?._id.toString()) {
        return next(new AppError('Not authorized to access this document', 403));
      }
    }

    const downloadUrl = await generatePresignedGetUrl(document.s3Key);

    res.status(200).json({
      status: 'success',
      data: { url: downloadUrl },
    });
  } catch (error) {
    next(error);
  }
};

export const getCandidateDocuments = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { candidateId } = req.params;

    const documents = await DocumentModel.find({ candidate: candidateId }).sort({ createdAt: -1 });

    res.status(200).json({
      status: 'success',
      data: documents,
    });
  } catch (error) {
    next(error);
  }
};
