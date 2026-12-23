/** Account deletion, database photo storage and the Android association file. */
import request from 'supertest';
import { env } from '../src/config/env';
import { Patient } from '../src/models/patient.model';
import { PhotoBlob } from '../src/models/photoBlob.model';
import { User } from '../src/models/user.model';
import { deletePhotoFiles, readPhoto, savePhoto } from '../src/services/photoStorage.service';
import {
  PASSWORD,
  app,
  bearer,
  createPatient,
  pairPatient,
  registerAndLogin,
  useTestDb,
} from './helpers';

useTestDb();

const remove = (token: string, password: string) =>
  request(app).delete('/api/auth/account').set(bearer(token)).send({ password });

describe('DELETE /api/auth/account', () => {
  it('needs the password, and rejects a patient token', async () => {
    const carer = await registerAndLogin();
    const patient = await pairPatient(carer.token, await createPatient(carer.token));
    await remove(carer.token, 'wrong-password').expect(403);
    await remove(patient.token, PASSWORD).expect(403);
    expect(await User.exists({ _id: carer.userId })).toBeTruthy();
  });

  it('deletes the caregiver, their own patients and the patient device user', async () => {
    const carer = await registerAndLogin();
    const patientId = await createPatient(carer.token);
    const patient = await pairPatient(carer.token, patientId);
    await remove(carer.token, PASSWORD).expect(204);
    expect(await User.exists({ _id: carer.userId })).toBeNull();
    expect(await User.exists({ _id: patient.userId })).toBeNull();
    expect(await Patient.exists({ _id: patientId })).toBeNull();
  });

  it('keeps a patient who has another caregiver', async () => {
    const first = await registerAndLogin();
    const second = await registerAndLogin();
    const patientId = await createPatient(first.token);
    await Patient.updateOne({ _id: patientId }, { $addToSet: { caregiverIds: second.userId } });
    await remove(first.token, PASSWORD).expect(204);
    const kept = await Patient.findById(patientId);
    expect(kept?.caregiverIds.map(String)).toEqual([second.userId]);
  });
});

describe('PHOTO_STORAGE=database', () => {
  const before = env.PHOTO_STORAGE;
  beforeAll(() => {
    env.PHOTO_STORAGE = 'database';
  });
  afterAll(() => {
    env.PHOTO_STORAGE = before;
  });

  it('stores encrypted bytes, reads them back and deletes them', async () => {
    const data = Buffer.from('not really a photo');
    const key = await savePhoto('patient', 'person', data);
    const blob = await PhotoBlob.findOne({ key });
    expect(blob?.data).not.toContain('not really');
    expect(await readPhoto(key)).toEqual(data);
    await deletePhotoFiles([key]);
    expect(await PhotoBlob.exists({ key })).toBeNull();
  });
});

describe('assetlinks.json', () => {
  it('is empty until configured, then names the app', async () => {
    const url = '/.well-known/assetlinks.json';
    expect((await request(app).get(url).expect(200)).body).toEqual([]);
    env.ANDROID_PACKAGE_NAME = 'com.example.app';
    env.ANDROID_CERT_SHA256 = 'aa:bb, cc:dd';
    const res = await request(app).get(url).expect(200);
    expect(res.body[0].target.sha256_cert_fingerprints).toEqual(['AA:BB', 'CC:DD']);
    env.ANDROID_PACKAGE_NAME = undefined;
    env.ANDROID_CERT_SHA256 = undefined;
  });
});
