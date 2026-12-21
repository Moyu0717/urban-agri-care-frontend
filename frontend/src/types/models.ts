export type GuidanceMode = 'quick' | 'advanced';
export type Guidance = { id: string; diagnosisId: string; label: string; mode: GuidanceMode; markdown: string; source: string; retrievedAt: string; isMock: boolean; tasks?: string[] };
export type DiagnosisStatus = 'Healthy' | 'Unhealthy' | 'Uncertain';
export type SeverityLevel = 'mild' | 'moderate' | 'severe';
/** Share of the leaf that looks diseased (backend colour analysis of the photo). Absent for healthy leaves. */
export type Severity = { level: SeverityLevel; affectedPercent: number };
/** What the user says the leaf really has. `share` = they agreed to send it for model retraining. */
export type Correction = { label: string; condition: string; status: DiagnosisStatus; share: boolean; createdAt: string; sentAt?: string };
/** One of the model's guesses: a treatments.json label and its confidence (0..1). */
export type Candidate = { label: string; confidence: number };
/** Where in the photo the model looked hardest (thirds of the photo). */
export type FocusArea = 'top-left' | 'top' | 'top-right' | 'left' | 'center' | 'right' | 'bottom-left' | 'bottom' | 'bottom-right';
/** Plain facts from the backend about why the model answered (Grad-CAM grid + leaf colour masks); the app words them. */
export type Explanation = { focusArea: FocusArea; focusSpread: 'focused' | 'medium' | 'wide'; onLeafPercent?: number; onSymptomsPercent?: number; symptomColour?: 'yellow' | 'brown' | 'dark' };
export type Diagnosis = { id: string; label: string; crop: string; condition: string; status: DiagnosisStatus; confidence?: number; createdAt: string; isMock: boolean; plantId?: string; photoUri?: string; correction?: Correction; /** Grad-CAM picture from the backend: the photo with the spots the model looked at coloured in (data URL). */ heatmap?: string; severity?: Severity; /** The model's other guesses, best first (not the label itself). */ alternatives?: Candidate[]; explanation?: Explanation; /** The AI was not sure enough to answer, so the user picked this from its second-opinion guesses. */ userChoice?: boolean };
export type Plant = { id: string; name: string; crop: string; createdAt: string };
export type CareTask = { id: string; text: string; done: boolean; completedAt?: string };
/** Daily routine in minutes since midnight. workDays uses JS day numbers (0 = Sunday). */
export type Routine = { wake: number; leave: number; back: number; sleep: number; workDays: number[] };
export type ScheduleSlot = { id: string; date: string; time: number; task: string; reason: string; kind: 'water' | 'treat' | 'prune' | 'inspect' | 'general'; done?: boolean; doneAt?: string; important?: boolean };
export type CareSchedule = { createdAt: string; source: string; slots: ScheduleSlot[]; remind?: boolean; notificationIds?: string[] };
export type CarePlan = { id: string; plantId: string; diagnosisId: string; guidanceId: string; source: string; markdown: string; tasks: CareTask[]; createdAt: string; checkInAt?: string; reminderId?: string; schedule?: CareSchedule };
export type JournalEntry = { id: string; plantId: string; kind: 'note' | 'photo' | 'task' | 'observation'; text: string; createdAt: string; photoUri?: string; diagnosisId?: string; taskId?: string; /** Compare: the before and after photos the observation was made from. */ photos?: string[]; /** Compare: the other plant whose photo was used, kept so the label survives if that scan is deleted. */ otherPlantId?: string };
/** The user agreed to the Terms (needed before any photo is shared for retraining). */
export type Consent = { version: string; acceptedAt: string };
export type LocalData = { schemaVersion: 1; plants: Plant[]; diagnoses: Diagnosis[]; guidance: Guidance[]; plans: CarePlan[]; journal: JournalEntry[]; routine?: Routine; /** The user's own times saved over a preset (Office, Early…), by preset label. */ presetOverrides?: Record<string, Routine>; consent?: Consent };
export const emptyData = (): LocalData => ({ schemaVersion: 1, plants: [], diagnoses: [], guidance: [], plans: [], journal: [] });
