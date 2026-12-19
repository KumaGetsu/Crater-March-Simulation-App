import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, setLogLevel, doc, getDocFromServer, setDoc } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const isBrowserEnv = typeof window !== 'undefined';
const app = initializeApp(firebaseConfig);

// Initialize Firestore with the dedicated database ID and force long polling
// to ensure seamless connectivity in iframe / sandboxed preview environments
export const db = isBrowserEnv
  ? initializeFirestore(app, {
      experimentalForceLongPolling: true,
    }, (firebaseConfig as any).firestoreDatabaseId)
  : (null as any);

export const auth = isBrowserEnv ? getAuth(app) : ({ currentUser: null } as any);

// Suppress internal WebChannel network retry noise
if (isBrowserEnv) {
  setLogLevel('silent');
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const err = error as any;
  // Gracefully handle offline / unavailable / quota state without crashing
  if (
    err?.code === 'unavailable' || 
    err?.code === 'resource-exhausted' ||
    err?.message?.includes('unavailable') || 
    err?.message?.includes('offline') ||
    err?.message?.includes('resource-exhausted') ||
    err?.message?.includes('resource_exhausted') ||
    err?.message?.includes('quota')
  ) {
    console.warn(`Firestore operating in local/offline quota mode (${operationType} on ${path})`);
    return;
  }

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'simulations', 'connection_test'));
    return true;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('offline') || error.message.includes('unavailable'))) {
      console.warn('Firestore client operating in offline mode.');
    }
    return false;
  }
}


export interface GlobalSimulationTelemetry {
  generation: number;
  livingCount: number;
  matriarchCount: number;
  dominantTaxon: string;
  meanFitness: number;
  blizzardResistanceAvg: number;
  fireResistanceAvg: number;
  lastMortalityCause?: string;
  timestamp: number;
}

export async function syncSimulationTelemetryToCloud(
  userId: string, 
  telemetry: GlobalSimulationTelemetry
): Promise<void> {
  try {
    const docRef = doc(db, 'simulations', userId + '_telemetry');
    await setDoc(docRef, {
      ...telemetry,
      updatedAt: Date.now()
    }, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'simulations/' + userId + '_telemetry');
  }
}

export interface CloudPlayerVaultRecord {
  uid: string;
  handle: string;
  savedDinosJson: string;
  unlockedTitles?: string[];
  updatedAt: number;
}

/**
 * Quota-safe explicit cloud vault backup (only invoked on explicit extraction / save / login, never on ticks).
 */
export async function savePlayerVaultToCloud(
  uid: string,
  handle: string,
  savedDinos: any[],
  unlockedTitles: string[] = []
): Promise<boolean> {
  if (!db || !uid) return false;
  try {
    const serialized = JSON.stringify(savedDinos || []);
    if (serialized.length > 450000) {
      return false;
    }
    const vaultRef = doc(db, 'playerVaults', uid);
    await setDoc(
      vaultRef,
      {
        uid,
        handle: String(handle || '').slice(0, 80),
        savedDinosJson: serialized,
        unlockedTitles: unlockedTitles.slice(0, 32),
        updatedAt: Date.now(),
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `playerVaults/${uid}`);
    return false;
  }
}

export async function loadPlayerVaultFromCloud(uid: string): Promise<CloudPlayerVaultRecord | null> {
  if (!db || !uid) return null;
  try {
    const vaultRef = doc(db, 'playerVaults', uid);
    const snap = await getDocFromServer(vaultRef);
    if (!snap.exists()) return null;
    return snap.data() as CloudPlayerVaultRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `playerVaults/${uid}`);
    return null;
  }
}

