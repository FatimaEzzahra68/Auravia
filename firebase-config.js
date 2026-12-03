import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAAXkmAPph34w-wbpXozrgDGyjkBDpqo0s",
  authDomain: "auravia-a2182.firebaseapp.com",
  projectId: "auravia-a2182",
  storageBucket: "auravia-a2182.firebasestorage.app",
  messagingSenderId: "174226529213",
  appId: "1:174226529213:web:066ac9d0d9039c4a95d0d4",
  measurementId: "G-P16ENPWSKK"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);