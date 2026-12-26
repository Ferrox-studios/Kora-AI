import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { type ChatMessage, type ChatThread, LIMITS } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
  const raw = `${prefix}_${rand}`;
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  if (val && typeof val === 'object' && 'seconds' in val) {
    const s = (val as { seconds?: number }).seconds ?? 0;
    return s * 1000;
  }
  return Date.now();
}

function clamp(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

export async function ensureUserProfile(user: {
  uid: string;
  displayName: string | null;
  photoURL: string | null;
}): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeName = clamp((user.displayName || 'User').trim() || 'User', LIMITS.DISPLAY_NAME_MAX);
  const safePhoto = clamp((user.photoURL || '').trim(), LIMITS.PHOTO_URL_MAX);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: safeName,
        photoURL: safePhoto,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: safeName,
        photoURL: safePhoto,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listUserChats(userId: string): Promise<ChatThread[]> {
  const path = `users/${userId}/chats`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', userId),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || userId),
          title: String(data.title || 'New chat'),
          lastMessagePreview: String(data.lastMessagePreview || ''),
          messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createChatThread(
  userId: string,
  chatId: string,
  title: string,
  lastMessagePreview: string,
  messageCount = 0
): Promise<void> {
  const path = `users/${userId}/chats/${chatId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'chats', chatId), {
      id: chatId,
      ownerId: userId,
      title: clamp(title.trim() || 'New chat', LIMITS.TITLE_MAX),
      lastMessagePreview: clamp(lastMessagePreview.trim(), LIMITS.PREVIEW_MAX),
      messageCount: Math.max(0, Math.min(10000, Math.floor(messageCount))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateChatTitle(
  userId: string,
  chatId: string,
  title: string
): Promise<void> {
  const path = `users/${userId}/chats/${chatId}`;
  const cleanTitle = clamp(title.trim() || 'Untitled chat', LIMITS.TITLE_MAX);
  try {
    await updateDoc(doc(db, 'users', userId, 'chats', chatId), {
      title: cleanTitle,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateChatActivity(
  userId: string,
  chatId: string,
  lastMessagePreview: string,
  messageCount: number,
  title?: string
): Promise<void> {
  const path = `users/${userId}/chats/${chatId}`;
  const payload: Record<string, unknown> = {
    lastMessagePreview: clamp(lastMessagePreview.trim(), LIMITS.PREVIEW_MAX),
    messageCount: Math.max(0, Math.min(10000, Math.floor(messageCount))),
    updatedAt: serverTimestamp(),
  };
  if (title !== undefined) {
    payload.title = clamp(title.trim() || 'Untitled chat', LIMITS.TITLE_MAX);
  }
  try {
    await updateDoc(doc(db, 'users', userId, 'chats', chatId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteChatThread(userId: string, chatId: string): Promise<void> {
  const messagesPath = `users/${userId}/chats/${chatId}/messages`;
  const chatPath = `users/${userId}/chats/${chatId}`;
  try {
    const q = query(
      collection(db, messagesPath),
      where('ownerId', '==', userId),
      where('chatId', '==', chatId),
      limit(200)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', userId, 'chats', chatId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, chatPath);
  }
}

export async function listChatMessages(userId: string, chatId: string): Promise<ChatMessage[]> {
  const path = `users/${userId}/chats/${chatId}/messages`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', userId),
      where('chatId', '==', chatId),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const isLegacyImage = data.kind === 'image';
        return {
          id: String(data.id || d.id),
          chatId: String(data.chatId || chatId),
          ownerId: String(data.ownerId || userId),
          role: data.role === 'user' ? ('user' as const) : ('assistant' as const),
          kind: isLegacyImage ? ('image' as const) : ('text' as const),
          content: String(
            data.content || (isLegacyImage ? 'Previous artwork message (image generation has been retired).' : '')
          ),
          createdAt: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => a.createdAt - b.createdAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveChatMessage(
  userId: string,
  chatId: string,
  msg: ChatMessage
): Promise<void> {
  const path = `users/${userId}/chats/${chatId}/messages/${msg.id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'chats', chatId, 'messages', msg.id), {
      id: msg.id,
      chatId,
      ownerId: userId,
      role: msg.role,
      kind: 'text',
      content: clamp(msg.content, LIMITS.CONTENT_MAX),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateChatMessage(
  userId: string,
  chatId: string,
  messageId: string,
  content: string
): Promise<void> {
  const path = `users/${userId}/chats/${chatId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'chats', chatId, 'messages', messageId), {
      content: clamp(content, LIMITS.CONTENT_MAX),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
