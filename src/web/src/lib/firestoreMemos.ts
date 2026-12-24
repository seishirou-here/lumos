import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';

import { isAgyTag } from '@shared/shareTarget';
import type { AgyStatus, MemoItem } from '@shared/types';

import { db } from './firebase';
import { extractTags } from './utils';

const MEMOS_COLLECTION = 'memos';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function requireDb() {
  if (!db) {
    throw new Error('Cloud Firestore belum dikonfigurasi.');
  }
  return db;
}

function isAgyStatus(value: unknown): value is AgyStatus {
  return value === 'pending' || value === 'done' || value === 'dismissed';
}

function toMemoItem(id: string, data: DocumentData, hasPendingWrites: boolean): MemoItem {
  return {
    id,
    content: typeof data.content === 'string' ? data.content : '',
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
    status: hasPendingWrites ? 'pending' : 'synced',
    tags: Array.isArray(data.tags)
      ? data.tags.filter((t): t is string => typeof t === 'string')
      : undefined,
    completed: Boolean(data.completed),
    pinned: Boolean(data.pinned),
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
    completedAt: typeof data.completedAt === 'number' ? data.completedAt : undefined,
    archived: Boolean(data.archived),
    deletedAt: typeof data.deletedAt === 'number' ? data.deletedAt : undefined,
    agyStatus: isAgyStatus(data.agyStatus) ? data.agyStatus : undefined,
    agyNote: typeof data.agyNote === 'string' ? data.agyNote : undefined,
    agyUpdatedAt: typeof data.agyUpdatedAt === 'number' ? data.agyUpdatedAt : undefined,
  };
}

/**
 * Subscribe to Cloud Firestore `memos` in real time (with local offline cache).
 * Automatically prunes soft-deleted memos older than 30 days when online.
 */
export function subscribeMemos(
  onData: (memos: MemoItem[], hasPendingWrites: boolean) => void,
  onError: (error: Error) => void,
): () => void {
  const firestore = requireDb();
  const memosQuery = query(
    collection(firestore, MEMOS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(300),
  );

  return onSnapshot(
    memosQuery,
    { includeMetadataChanges: true },
    (snapshot) => {
      const now = Date.now();
      const memos: MemoItem[] = [];
      const expiredIds: string[] = [];

      for (const docSnap of snapshot.docs) {
        const memo = toMemoItem(docSnap.id, docSnap.data(), docSnap.metadata.hasPendingWrites);
        if (typeof memo.deletedAt === 'number' && now - memo.deletedAt > THIRTY_DAYS_MS) {
          expiredIds.push(memo.id);
          continue;
        }
        memos.push(memo);
      }

      onData(memos, snapshot.metadata.hasPendingWrites);

      if (expiredIds.length > 0 && navigator.onLine) {
        for (const expiredId of expiredIds) {
          void deleteDoc(doc(firestore, MEMOS_COLLECTION, expiredId)).catch(() => {});
        }
      }
    },
    (error) => {
      onError(error);
    },
  );
}

/** Create a new memo in Firestore (succeeds offline via persistent local cache). */
export async function createFirestoreMemo(memo: MemoItem): Promise<void> {
  const firestore = requireDb();
  const payload: Record<string, unknown> = {
    content: memo.content,
    createdAt: memo.createdAt,
    completed: Boolean(memo.completed),
    archived: Boolean(memo.archived),
  };

  if (memo.tags && memo.tags.length > 0) payload.tags = memo.tags;
  if (memo.pinned) payload.pinned = true;
  if (typeof memo.completedAt === 'number') payload.completedAt = memo.completedAt;
  if (typeof memo.deletedAt === 'number') payload.deletedAt = memo.deletedAt;
  if (memo.agyStatus) payload.agyStatus = memo.agyStatus;
  if (memo.agyNote) payload.agyNote = memo.agyNote;
  if (typeof memo.agyUpdatedAt === 'number') payload.agyUpdatedAt = memo.agyUpdatedAt;

  await setDoc(doc(firestore, MEMOS_COLLECTION, memo.id), payload);
}

export async function updateFirestoreMemoContent(
  id: string,
  nextContent: string,
  existing: MemoItem,
): Promise<void> {
  const trimmed = nextContent.trim();
  if (!trimmed) throw new Error('Isi memo tidak boleh kosong.');

  const firestore = requireDb();
  const now = Date.now();
  const nextTags = extractTags(trimmed);
  const hasAgy = nextTags.some(isAgyTag);

  const updates: Record<string, unknown> = {
    content: trimmed,
    updatedAt: now,
    tags: nextTags.length > 0 ? nextTags : deleteField(),
  };

  if (hasAgy && !existing.agyStatus) {
    updates.agyStatus = 'pending';
    updates.agyUpdatedAt = now;
  } else if (!hasAgy && existing.agyStatus === 'pending') {
    updates.agyStatus = deleteField();
    updates.agyUpdatedAt = deleteField();
  }

  await updateDoc(doc(firestore, MEMOS_COLLECTION, id), updates);
}

export async function toggleFirestoreMemoComplete(id: string, completed: boolean): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, MEMOS_COLLECTION, id), {
    completed,
    completedAt: completed ? Date.now() : deleteField(),
  });
}

export async function setFirestoreMemoArchived(id: string, archived: boolean): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, MEMOS_COLLECTION, id), { archived });
}

export async function softDeleteFirestoreMemo(id: string): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, MEMOS_COLLECTION, id), {
    deletedAt: Date.now(),
  });
}

export async function restoreFirestoreMemo(id: string): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, MEMOS_COLLECTION, id), {
    deletedAt: deleteField(),
  });
}

export async function permanentDeleteFirestoreMemo(id: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, MEMOS_COLLECTION, id));
}

export async function toggleFirestoreMemoPin(id: string, pinned: boolean): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, MEMOS_COLLECTION, id), {
    pinned: pinned ? true : deleteField(),
  });
}

export async function emptyFirestoreTrash(trashIds: string[]): Promise<void> {
  if (trashIds.length === 0) return;
  const firestore = requireDb();
  const CHUNK_SIZE = 400;
  for (let i = 0; i < trashIds.length; i += CHUNK_SIZE) {
    const batch = writeBatch(firestore);
    for (const id of trashIds.slice(i, i + CHUNK_SIZE)) {
      batch.delete(doc(firestore, MEMOS_COLLECTION, id));
    }
    await batch.commit();
  }
}
