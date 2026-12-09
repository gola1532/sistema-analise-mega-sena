import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type {
  DatabaseAuditReport,
  FavoriteGame,
  ImportLogEntry,
  MegaSenaDraw,
  UserProfile,
} from '../types/megasena';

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
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function ensureUserProfile(user: {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: data.uid,
        email: data.email,
        displayName: data.displayName,
        role: data.role,
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
      };
    }

    const safeEmail = (user.email || 'usuario@megasena360.local').slice(0, 254);
    const safeName = (user.displayName || safeEmail.split('@')[0] || 'Analista').slice(0, 120);
    const role: 'client' | 'admin' =
      user.emailVerified && safeEmail === 'omegasorteloterias@gmail.com' ? 'admin' : 'client';

    if (user.emailVerified) {
      await setDoc(ref, {
        uid: user.uid,
        email: safeEmail,
        displayName: safeName,
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return {
      uid: user.uid,
      email: safeEmail,
      displayName: safeName,
      role,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

const CHUNK_SIZE = 500;

export async function loadUserDraws(uid: string): Promise<MegaSenaDraw[]> {
  const colPath = `users/${uid}/drawChunks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'drawChunks'),
      where('ownerId', '==', uid),
      orderBy('chunkIndex', 'asc'),
      limit(50)
    );
    const snap = await getDocs(q);
    const allDraws: MegaSenaDraw[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (Array.isArray(data.draws)) {
        for (const item of data.draws) {
          allDraws.push({
            concurso: Number(item.concurso),
            data: String(item.data),
            dezenas: Array.isArray(item.dezenas) ? item.dezenas.map(Number) : [],
            fonte: String(item.fonte || 'Banco Validado'),
            status: 'validado',
            canonicalKey: String(item.canonicalKey || ''),
          });
        }
      }
    });
    allDraws.sort((a, b) => a.concurso - b.concurso);
    return allDraws;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveUserDraws(uid: string, draws: MegaSenaDraw[]): Promise<void> {
  const colPath = `users/${uid}/drawChunks`;
  try {
    const sorted = [...draws].sort((a, b) => a.concurso - b.concurso);
    const existingSnap = await getDocs(
      query(collection(db, 'users', uid, 'drawChunks'), where('ownerId', '==', uid), limit(50))
    );
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));

    const totalChunks = Math.max(1, Math.ceil(sorted.length / CHUNK_SIZE));
    const batch = writeBatch(db);
    const activeIds = new Set<string>();

    for (let i = 0; i < totalChunks; i++) {
      const slice = sorted.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE).map((d) => ({
        concurso: d.concurso,
        data: d.data,
        dezenas: d.dezenas,
        fonte: d.fonte.slice(0, 120),
        status: d.status,
        canonicalKey: d.canonicalKey,
      }));
      const chunkId = `chunk_${String(i).padStart(4, '0')}`;
      activeIds.add(chunkId);
      const ref = doc(db, 'users', uid, 'drawChunks', chunkId);
      batch.set(ref, {
        ownerId: uid,
        chunkIndex: i,
        minConcurso: slice.length > 0 ? slice[0].concurso : 0,
        maxConcurso: slice.length > 0 ? slice[slice.length - 1].concurso : 0,
        count: slice.length,
        draws: slice,
        updatedAt: serverTimestamp(),
      });
    }

    for (const oldId of existingIds) {
      if (!activeIds.has(oldId)) {
        batch.delete(doc(db, 'users', uid, 'drawChunks', oldId));
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
  }
}

export async function loadUserFavorites(uid: string): Promise<FavoriteGame[]> {
  const colPath = `users/${uid}/favorites`;
  try {
    const q = query(
      collection(db, 'users', uid, 'favorites'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        label: data.label,
        dezenas: data.dezenas,
        mode: data.mode,
        notes: data.notes,
        createdAt: timestampToIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function addUserFavorite(
  uid: string,
  fav: { label: string; dezenas: number[]; mode: FavoriteGame['mode']; notes?: string }
): Promise<FavoriteGame> {
  const favId = `fav_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `users/${uid}/favorites/${favId}`;
  try {
    const cleanLabel = fav.label.trim().slice(0, 120) || 'Jogo Favorito';
    const cleanNotes = (fav.notes || '').trim().slice(0, 400);
    await setDoc(doc(db, 'users', uid, 'favorites', favId), {
      ownerId: uid,
      label: cleanLabel,
      dezenas: fav.dezenas,
      mode: fav.mode,
      notes: cleanNotes,
      createdAt: serverTimestamp(),
    });
    return {
      id: favId,
      ownerId: uid,
      label: cleanLabel,
      dezenas: fav.dezenas,
      mode: fav.mode,
      notes: cleanNotes,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserFavoriteMeta(uid: string, favId: string, label: string, notes: string): Promise<void> {
  const path = `users/${uid}/favorites/${favId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'favorites', favId), {
      label: label.trim().slice(0, 120) || 'Jogo Favorito',
      notes: notes.trim().slice(0, 400),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserFavorite(uid: string, favId: string): Promise<void> {
  const path = `users/${uid}/favorites/${favId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'favorites', favId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadImportLogs(uid: string): Promise<ImportLogEntry[]> {
  const colPath = `users/${uid}/importLogs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'importLogs'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        source: data.source,
        totalProcessed: data.totalProcessed,
        addedCount: data.addedCount,
        duplicateCount: data.duplicateCount,
        invalidCount: data.invalidCount,
        divergentCount: data.divergentCount,
        message: data.message,
        createdAt: timestampToIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function recordImportLog(
  uid: string,
  entry: Omit<ImportLogEntry, 'id' | 'ownerId' | 'createdAt'>
): Promise<ImportLogEntry> {
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/importLogs/${logId}`;
  try {
    const payload = {
      ownerId: uid,
      source: entry.source.slice(0, 120),
      totalProcessed: entry.totalProcessed,
      addedCount: entry.addedCount,
      duplicateCount: entry.duplicateCount,
      invalidCount: entry.invalidCount,
      divergentCount: entry.divergentCount,
      message: entry.message.slice(0, 500),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'importLogs', logId), payload);
    return {
      id: logId,
      ownerId: uid,
      source: payload.source,
      totalProcessed: payload.totalProcessed,
      addedCount: payload.addedCount,
      duplicateCount: payload.duplicateCount,
      invalidCount: payload.invalidCount,
      divergentCount: payload.divergentCount,
      message: payload.message,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveAuditReport(uid: string, report: DatabaseAuditReport): Promise<void> {
  const path = `users/${uid}/auditState/latest`;
  try {
    const summary = (report.issues[0] || `Auditoria concluída: ${report.validDraws} concursos válidos.`).slice(0, 500);
    await setDoc(doc(db, 'users', uid, 'auditState', 'latest'), {
      ownerId: uid,
      totalDraws: report.totalDraws,
      validDraws: report.validDraws,
      errorCount: report.errorCount,
      duplicateCount: report.duplicateCount,
      divergentCount: report.divergentCount,
      status: report.status,
      summary,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearUserAllData(uid: string): Promise<void> {
  const subcollections = ['drawChunks', 'favorites', 'importLogs', 'auditState'] as const;
  for (const sub of subcollections) {
    const colPath = `users/${uid}/${sub}`;
    try {
      const q = query(collection(db, 'users', uid, sub), where('ownerId', '==', uid), limit(200));
      const snap = await getDocs(q);
      if (snap.empty) continue;
      const batch = writeBatch(db);
      snap.docs.forEach((docSnap) => {
        batch.delete(docSnap.ref);
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colPath);
    }
  }
}

