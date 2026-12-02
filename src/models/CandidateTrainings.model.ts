import { prop, getModelForClass, Ref, index } from '@typegoose/typegoose';
import { TimeStamps } from '@typegoose/typegoose/lib/defaultClasses';
import { CandidateProfile } from './CandidateProfile.model';

export enum TrainingType {
  PRACTICAL = 'PRACTICAL',
  ONLINE = 'ONLINE',
}

export class SingleTraining {
  @prop({ type: () => String, required: true })
  public name!: string;

  @prop({ type: () => String, enum: TrainingType, default: null })
  public type?: TrainingType | null;

  @prop({ type: () => Date, default: null })
  public date?: Date | null;

  /** When this training has to be refreshed. Entered by hand, not derived from `date`. */
  @prop({ type: () => Date, default: null })
  public renewalDate?: Date | null;
}

export const TRAINING_CONFIGS: Record<string, { name: string; requiresPractical?: boolean }> = {
  adultsWithIncapacity: { name: 'Adults With Incapacity (Scotland)' },
  advancedMedicationManagement: { name: 'Advanced Medication Management' },
  afgDysphagiaAndChokingVideo: { name: 'AFG Dysphagia & Choking Video' },
  autismAwareness: { name: 'Autism Awareness' },
  basicLifeSupport: { name: 'Basic Life Support / Basic Life Support (Online) / Basic Life Support & First Aid' },
  bedRailSafety: { name: 'Bed Rail Safety' },
  buccalMidazolam: { name: 'Buccal / Midazolam Training / Epilepsy Rescue Medication' },
  bullyingAndHarassment: { name: 'Bullying & Harassment / Harassment' },
  careCertificate: { name: 'Care Certificate' },
  catheterCare: { name: 'Catheter Care & Management' },
  catheterisation: { name: 'Catheterisation (including suprapubic and male)' },
  childProtection: { name: 'Child Protection' },
  chokingAwareness: { name: 'Choking Awareness' },
  complaintsHandling: { name: 'Complaints Handling' },
  conflictManagement: { name: 'Conflict Management' },
  continenceAndBowelCare: { name: 'Continence & Bowel Care' },
  coronavirusAwareness: { name: 'Coronavirus Awareness' },
  coshh: { name: 'COSHH' },
  cpiTraining: { name: 'CPI Training' },
  dementiaAwareness: { name: 'Dementia Awareness' },
  diabetesAwareness: { name: 'Diabetes Awareness' },
  diabetesManagement: { name: 'Diabetes Management (including blood glucose monitoring and insulin administration)' },
  digitalSystems: { name: 'Digital Systems (PCS, Med E-care, Radar, Datix)' },
  dignityAndRespect: { name: 'Dignity and Respect' },
  dignityAtWork: { name: 'Dignity at Work' },
  dutyOfCandour: { name: 'Duty of Candour' },
  dysphagiaCare: { name: 'Dysphagia Care / Dysphasia Training' },
  emergencyFirstAidAtWork: { name: 'Emergency First Aid at Work (including CPR) / First Aid' },
  endOfLifeCare: { name: 'End of Life Care' },
  epilepsyAwareness: { name: 'Epilepsy Awareness' },
  equalityAndDiversity: { name: 'Equality and Diversity' },
  fallsPrevention: { name: 'Falls Prevention' },
  fireSafety: { name: 'Fire Safety' },
  fireWarden: { name: 'Fire Safety & Fire Warden' },
  fluidsAndNutrition: { name: 'Fluids and Nutrition / Nutrition Awareness' },
  foodAllergensAwareness: { name: 'Food Allergens Awareness' },
  foodHygiene: { name: 'Food Hygiene / Food Hygiene Level 2' },
  foodHygieneLevel3: { name: 'Food Hygiene Level 3' },
  foodSafetyAndNutrition: { name: 'Food Safety and Nutrition / Food Safety and Nutrition (Level 3)' },
  gdprAndDataProtection: { name: 'GDPR & Data Protection' },
  healthAndSafety: { name: 'Health and Safety Training / Health and Safety Training (Excluding Risk Assessment)' },
  iddsiAwareness: { name: 'IDDSI Awareness (Textured and Modified Food Preparation)' },
  iddsiPractical: { name: 'IDDSI Awareness Practical Training' },
  immediateLifeSupport: { name: 'Immediate Life Support (nursing staff)' },
  infectionPreventionAndControl: { name: 'Infection Prevention and Control' },
  informationGovernance: { name: 'Information Governance' },
  invasiveTechniques: { name: 'Invasive Techniques (e.g. Buccal Midazolam, Rectal Diazepam)' },
  learningDisabilitiesAwareness: { name: 'Learning Disabilities Awareness' },
  learningDisabilityAndAutism: { name: 'Learning Disability and Autism' },
  loneWorking: { name: 'Lone Working' },
  managingChallengingBehaviours: { name: 'Managing challenging behaviours (for example; breakaway/escalation training)' },
  managingFinances: { name: 'Managing Finances' },
  mayboLevel2: { name: 'Maybo Level 2' },
  mcaDols: { name: 'MCA/DoLS / Mental Capacity Act & Deprivation of Liberty' },
  medicationAdministration: { name: 'Medication Administration / Medication Administration (with competencies checked) / Medication Administration – SSL schemes Care' },
  mentalHealthAct: { name: 'Mental Health Act' },
  mentalHealthAndMentalCapacityAct: { name: 'Mental Health inc Mental Capacity Act' },
  mentalHealthAwareness: { name: 'Mental Health Awareness' },
  movingAndHandling: { name: 'Moving and Handling (People and Objects) / Practical & Theory', requiresPractical: true },
  oliverMcGowanTier1: { name: 'Oliver McGowan Training Tier 1' },
  oliverMcGowanTier2: { name: 'Oliver McGowan Training Tier 2' },
  oralHealth: { name: 'Oral Health' },
  pegFeeding: { name: 'PEG Feeding / Enteral Feeding' },
  personalCare: { name: 'Personal Care' },
  personalSafety: { name: 'Personal Safety' },
  physicalIntervention: { name: 'Challenging Behaviour / PBS – Physical Intervention' },
  pmva: { name: 'PMVA' },
  positiveBehaviourSupport: { name: 'Positive Behaviour Support' },
  pressureUlcerPrevention: { name: 'Pressure Ulcer Prevention / Skin Integrity' },
  privacyAndDignity: { name: 'Privacy And Dignity in Health and Social Care' },
  promotingPersonCenteredCare: { name: 'Promoting Person Centered Care in Health and Social Care' },
  recordingSkills: { name: 'Recording Skills' },
  riddor: { name: 'RIDDOR' },
  safeguarding: { name: 'Safeguarding Vulnerable Adults / Safeguarding Adults and Children' },
  safeSwallowing: { name: 'Safe Swallowing' },
  sexualHarassment: { name: 'Sexual Harassment' },
  suicideAwareness: { name: 'Suicide Awareness' },
  tmva: { name: 'TMVA (Therapeutic Management of Violence & Aggression)' },
  unconsciousBias: { name: 'Unconscious Bias' },
  venepuncture: { name: 'Venepuncture' },
  whistleblowing: { name: 'Whistleblowing' },
  woundCare: { name: 'Wound Care' },
};

@index({ candidate: 1 }, { unique: true })
export class CandidateTrainings extends TimeStamps {
  @prop({ ref: () => CandidateProfile, required: true, unique: true })
  public candidate!: Ref<CandidateProfile>;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.adultsWithIncapacity.name }) })
  public adultsWithIncapacity!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.advancedMedicationManagement.name }) })
  public advancedMedicationManagement!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.afgDysphagiaAndChokingVideo.name }) })
  public afgDysphagiaAndChokingVideo!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.autismAwareness.name }) })
  public autismAwareness!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.basicLifeSupport.name }) })
  public basicLifeSupport!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.bedRailSafety.name }) })
  public bedRailSafety!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.buccalMidazolam.name }) })
  public buccalMidazolam!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.bullyingAndHarassment.name }) })
  public bullyingAndHarassment!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.careCertificate.name }) })
  public careCertificate!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.catheterCare.name }) })
  public catheterCare!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.catheterisation.name }) })
  public catheterisation!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.childProtection.name }) })
  public childProtection!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.chokingAwareness.name }) })
  public chokingAwareness!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.complaintsHandling.name }) })
  public complaintsHandling!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.conflictManagement.name }) })
  public conflictManagement!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.continenceAndBowelCare.name }) })
  public continenceAndBowelCare!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.coronavirusAwareness.name }) })
  public coronavirusAwareness!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.coshh.name }) })
  public coshh!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.cpiTraining.name }) })
  public cpiTraining!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.dementiaAwareness.name }) })
  public dementiaAwareness!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.diabetesAwareness.name }) })
  public diabetesAwareness!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.diabetesManagement.name }) })
  public diabetesManagement!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.digitalSystems.name }) })
  public digitalSystems!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.dignityAndRespect.name }) })
  public dignityAndRespect!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.dignityAtWork.name }) })
  public dignityAtWork!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.dutyOfCandour.name }) })
  public dutyOfCandour!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.dysphagiaCare.name }) })
  public dysphagiaCare!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.emergencyFirstAidAtWork.name }) })
  public emergencyFirstAidAtWork!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.endOfLifeCare.name }) })
  public endOfLifeCare!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.epilepsyAwareness.name }) })
  public epilepsyAwareness!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.equalityAndDiversity.name }) })
  public equalityAndDiversity!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.fallsPrevention.name }) })
  public fallsPrevention!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.fireSafety.name }) })
  public fireSafety!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.fireWarden.name }) })
  public fireWarden!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.fluidsAndNutrition.name }) })
  public fluidsAndNutrition!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.foodAllergensAwareness.name }) })
  public foodAllergensAwareness!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.foodHygiene.name }) })
  public foodHygiene!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.foodHygieneLevel3.name }) })
  public foodHygieneLevel3!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.foodSafetyAndNutrition.name }) })
  public foodSafetyAndNutrition!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.gdprAndDataProtection.name }) })
  public gdprAndDataProtection!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.healthAndSafety.name }) })
  public healthAndSafety!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.iddsiAwareness.name }) })
  public iddsiAwareness!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.iddsiPractical.name }) })
  public iddsiPractical!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.immediateLifeSupport.name }) })
  public immediateLifeSupport!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.infectionPreventionAndControl.name }) })
  public infectionPreventionAndControl!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.informationGovernance.name }) })
  public informationGovernance!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.invasiveTechniques.name }) })
  public invasiveTechniques!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.learningDisabilitiesAwareness.name }) })
  public learningDisabilitiesAwareness!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.learningDisabilityAndAutism.name }) })
  public learningDisabilityAndAutism!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.loneWorking.name }) })
  public loneWorking!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.managingChallengingBehaviours.name }) })
  public managingChallengingBehaviours!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.managingFinances.name }) })
  public managingFinances!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.mayboLevel2.name }) })
  public mayboLevel2!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.mcaDols.name }) })
  public mcaDols!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.medicationAdministration.name }) })
  public medicationAdministration!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.mentalHealthAct.name }) })
  public mentalHealthAct!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.mentalHealthAndMentalCapacityAct.name }) })
  public mentalHealthAndMentalCapacityAct!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.mentalHealthAwareness.name }) })
  public mentalHealthAwareness!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.movingAndHandling.name }) })
  public movingAndHandling!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.oliverMcGowanTier1.name }) })
  public oliverMcGowanTier1!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.oliverMcGowanTier2.name }) })
  public oliverMcGowanTier2!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.oralHealth.name }) })
  public oralHealth!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.pegFeeding.name }) })
  public pegFeeding!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.personalCare.name }) })
  public personalCare!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.personalSafety.name }) })
  public personalSafety!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.physicalIntervention.name }) })
  public physicalIntervention!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.pmva.name }) })
  public pmva!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.positiveBehaviourSupport.name }) })
  public positiveBehaviourSupport!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.pressureUlcerPrevention.name }) })
  public pressureUlcerPrevention!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.privacyAndDignity.name }) })
  public privacyAndDignity!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.promotingPersonCenteredCare.name }) })
  public promotingPersonCenteredCare!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.recordingSkills.name }) })
  public recordingSkills!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.riddor.name }) })
  public riddor!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.safeguarding.name }) })
  public safeguarding!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.safeSwallowing.name }) })
  public safeSwallowing!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.sexualHarassment.name }) })
  public sexualHarassment!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.suicideAwareness.name }) })
  public suicideAwareness!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.tmva.name }) })
  public tmva!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.unconsciousBias.name }) })
  public unconsciousBias!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.venepuncture.name }) })
  public venepuncture!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.whistleblowing.name }) })
  public whistleblowing!: SingleTraining;

  @prop({ type: () => SingleTraining, default: () => ({ name: TRAINING_CONFIGS.woundCare.name }) })
  public woundCare!: SingleTraining;
}

export const CandidateTrainingsModel = getModelForClass(CandidateTrainings, {
  schemaOptions: { timestamps: true },
});

export default CandidateTrainingsModel;
