// VetAssist için Firebase alt kümesi → web/vendor/firebase-vet.js (window.VetFirebase).
// Yeniden üretmek: cd desktop && npm run vendor:firebase
export { initializeApp, deleteApp } from 'firebase/app';
export {
  getAuth, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, signOut, connectAuthEmulator
} from 'firebase/auth';
export {
  initializeFirestore, persistentLocalCache, memoryLocalCache, connectFirestoreEmulator,
  collection, doc, getDocs, getDocsFromServer, onSnapshot, writeBatch, increment, deleteField, serverTimestamp, terminate, waitForPendingWrites
} from 'firebase/firestore';
