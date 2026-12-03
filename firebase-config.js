import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBaI0ASaMa_8Y_bwJkXlhwz-gHqjjNptsY",
  authDomain: "auravia-eb60e.firebaseapp.com",
  projectId: "auravia-eb60e",
  storageBucket: "auravia-eb60e.firebasestorage.app",
  messagingSenderId: "815502055849",
  appId: "1:815502055849:web:28015f76223827e80a8cb8",
  measurementId: "G-V38WMEKKSC"
};

export const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});