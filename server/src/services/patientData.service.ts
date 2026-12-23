/**
 * Deletes everything stored about one patient. Used by "delete all data" and by
 * caregiver account deletion, so the two can never drift apart.
 */
import { HelpRequest } from '../models/helpRequest.model';
import { Memory } from '../models/memory.model';
import { Note } from '../models/note.model';
import type { PatientDoc } from '../models/patient.model';
import { Person } from '../models/person.model';
import { RecognitionEvent } from '../models/recognitionEvent.model';
import { ScheduledVisit } from '../models/scheduledVisit.model';
import { PairingCode, RefreshToken } from '../models/session.model';
import { SusResponse } from '../models/susResponse.model';
import { User } from '../models/user.model';
import { Visit } from '../models/visit.model';
import { deletePhotoFiles } from './photoStorage.service';

export async function deletePatientData(patient: PatientDoc): Promise<void> {
  const pid = patient._id;
  const people = await Person.find({ patientId: pid }).select('photos');
  await deletePhotoFiles(people.flatMap((p) => p.photos.map((ph) => ph.storageKey)));

  await Promise.all([
    Person.deleteMany({ patientId: pid }),
    Visit.deleteMany({ patientId: pid }),
    Memory.deleteMany({ patientId: pid }),
    Note.deleteMany({ patientId: pid }),
    ScheduledVisit.deleteMany({ patientId: pid }),
    PairingCode.deleteMany({ patientId: pid }),
    RecognitionEvent.deleteMany({ patientId: pid }),
    HelpRequest.deleteMany({ patientId: pid }),
    SusResponse.deleteMany({ patientId: pid }),
  ]);
  if (patient.patientUserId) {
    await RefreshToken.deleteMany({ userId: patient.patientUserId });
    await User.deleteOne({ _id: patient.patientUserId });
  }
  await User.updateMany({ patientIds: pid }, { $pull: { patientIds: pid } });
  await patient.deleteOne();
}
