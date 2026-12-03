import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getFirestore,
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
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

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const equipementsRef = collection(db, "equipements");

const form = document.getElementById("equipement-form");
const list = document.getElementById("equipement-list");
const count = document.getElementById("count");
const statusMsg = document.getElementById("status-msg");

function renderEquipements(items) {
  list.innerHTML = "";
  count.textContent = items.length;

  items.forEach((eq) => {
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${eq.designation}</strong> (${eq.codeInventaire})
        <div class="item-meta">${eq.marqueModele} — Service : ${eq.serviceNom}</div>
      </div>
      <span class="badge">${eq.criticite}</span>
    `;
    list.appendChild(li);
  });
}

// Écoute en temps réel la collection "equipements" dans Firestore
const q = query(equipementsRef, orderBy("creeLe", "desc"));
onSnapshot(
  q,
  (snapshot) => {
    const items = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    renderEquipements(items);
    statusMsg.textContent = "Connecté à Firebase Firestore";
  },
  (error) => {
    console.error("Erreur Firestore :", error);
    statusMsg.textContent = "Vérifie ta configuration Firebase ou lance via Live Server.";
  }
);

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const nouvelEquipement = {
    codeInventaire: document.getElementById("code-inventaire").value.trim(),
    designation: document.getElementById("designation").value.trim(),
    marqueModele: document.getElementById("marque-modele").value.trim(),
    serviceNom: document.getElementById("service-nom").value.trim(),
    criticite: document.getElementById("criticite").value,
    statut: "OPERATIONNEL",
    creeLe: serverTimestamp()
  };

  try {
    await addDoc(equipementsRef, nouvelEquipement);
    form.reset();
  } catch (error) {
    console.error("Erreur d'ajout :", error);
    alert("Impossible d'enregistrer dans Firebase. Regarde la console (F12).");
  }
});
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then(() => console.log("Service Worker Auravia enregistré"))
      .catch((err) => console.error("Erreur Service Worker :", err));
  });
}