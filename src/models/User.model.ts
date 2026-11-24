import { prop, getModelForClass } from '@typegoose/typegoose';
import { TimeStamps } from '@typegoose/typegoose/lib/defaultClasses';
import { formatName } from '../utils/formatters';
import { COMPANY_KEYS, CompanyKey } from '../config/companies';

export enum Role {
  ADMIN = 'admin',
  CONSULTANT = 'consultant',
  COMPLIANCE = 'compliance',
  CANDIDATE = 'candidate',
}

export class User extends TimeStamps {
  @prop({ type: () => String, required: true, trim: true, set: formatName })
  public firstName!: string;

  @prop({ type: () => String, trim: true, set: formatName })
  public middleName?: string;

  @prop({ type: () => String, required: true, trim: true, set: formatName })
  public lastName!: string;

  @prop({ type: () => String, required: true, unique: true, trim: true, lowercase: true })
  public email!: string;

  @prop({ type: () => String, required: true, unique: true, trim: true })
  public mobile!: string;

  @prop({ type: () => String, required: true, select: false }) // Do not return password by default
  public password!: string;

  @prop({ type: () => String, select: false })
  public resetPasswordToken?: string;

  @prop({ type: () => Date, select: false })
  public resetPasswordExpires?: Date;

  @prop({ required: true, enum: Role, type: String })
  public role!: Role;

  @prop({ type: () => Boolean, default: true })
  public isActive!: boolean;

  // A Candidate's Company, stamped when staff add them. Staff accounts have none, and neither do
  // Candidates added before Companies existed: required only on the add Candidate path for now.
  // Immutable: once the account exists, no save or update changes it, including from none to one.
  @prop({ type: () => String, enum: COMPANY_KEYS, immutable: true })
  public company?: CompanyKey;
}

const UserModel = getModelForClass(User, { schemaOptions: { timestamps: true } });
export default UserModel;
