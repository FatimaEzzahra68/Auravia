import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  collection,
  addDoc,
  updateDoc,
  doc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase-config.js";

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
const preventifsRef = collection(db, "plansPreventifs");
const demandesRef = collection(db, "demandesIntervention");
const otRef = collection(db, "ordresTravail");

let equipementsCache = [];

// Navigation par onglets
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

// Éléments DOM
const eqForm = document.getElementById("equipement-form");
const eqList = document.getElementById("equipement-list");
const eqCount = document.getElementById("count");
const statusMsg = document.getElementById("status-msg");
const prevEqSelect = document.getElementById("prev-equipement");
const demandeEqSelect = document.getElementById("demande-equipement");

const prevForm = document.getElementById("preventif-form");
const prevList = document.getElementById("preventif-list");

const demandeForm = document.getElementById("demande-form");
const demandeList = document.getElementById("demande-list");
const demandeCount = document.getElementById("demande-count");

const otList = document.getElementById("ot-list");
const otCount = document.getElementById("ot-count");

function refreshEquipementSelects(items) {
  const optionsHtml =
    items.length === 0
      ? `<option value="">Aucun équipement enregistré</option>`
      : items
          .map(
            (eq) =>
              `<option value="${eq.id}">${eq.codeInventaire} — ${eq.designation} (${eq.serviceNom})</option>`
          )
          .join("");

  prevEqSelect.innerHTML = optionsHtml;
  demandeEqSelect.innerHTML = optionsHtml;
}

function renderEquipements(items) {
  eqList.innerHTML = "";
  eqCount.textContent = items.length;
  refreshEquipementSelects(items);

  items.forEach((eq) => {
    const isEnPanne = eq.statut === "EN_PANNE";
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${eq.designation}</strong> (${eq.codeInventaire})
        <div class="item-meta">${eq.marqueModele} — Service : ${eq.serviceNom} — État : ${eq.statut || "OPERATIONNEL"}</div>
      </div>
      <span class="badge ${isEnPanne ? "alerte" : "ok"}">${isEnPanne ? "EN PANNE" : eq.criticite}</span>
    `;
    eqList.appendChild(li);
  });
}

// 1. Équipements
onSnapshot(
  equipementsRef,
  (snapshot) => {
    equipementsCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderEquipements(equipementsCache);
    statusMsg.textContent = `Connecté à Firestore (${equipementsCache.length} équipement(s))`;
  },
  (err) => {
    statusMsg.textContent = "Erreur équipements : " + err.message;
  }
);

eqForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  await addDoc(equipementsRef, {
    codeInventaire: document.getElementById("code-inventaire").value.trim(),
    designation: document.getElementById("designation").value.trim(),
    marqueModele: document.getElementById("marque-modele").value.trim(),
    serviceNom: document.getElementById("service-nom").value.trim(),
    criticite: document.getElementById("criticite").value,
    statut: "OPERATIONNEL",
    dateCreation: new Date().toISOString()
  });
  eqForm.reset();
});

// 2. Plans préventifs
onSnapshot(preventifsRef, (snapshot) => {
  const plans = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  prevList.innerHTML = "";

  plans.forEach((plan) => {
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${plan.titre}</strong> — ${plan.equipementLabel || ""}
        <div class="item-meta">Périodicité : ${plan.periodicite} | Échéance : ${plan.prochaineEcheance}</div>
        <div class="actions-row">
          <button type="button" class="btn-secondary" data-gen-ot="${plan.id}">Générer OT préventif</button>
        </div>
      </div>
      <span class="badge">PRÉVENTIF</span>
    `;
    prevList.appendChild(li);
  });

  prevList.querySelectorAll("[data-gen-ot]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const plan = plans.find((p) => p.id === btn.dataset.genOt);
      if (!plan) return;
      await addDoc(otRef, {
        numeroOT: "OT-PREV-" + Date.now().toString().slice(-4),
        type: "PREVENTIF",
        statut: "EN_COURS",
        equipementId: plan.equipementId,
        equipementLabel: plan.equipementLabel,
        titre: plan.titre,
        compteRendu: "",
        dateCreation: new Date().toISOString()
      });
      alert("Ordre de travail préventif créé dans l'onglet 'Demandes & Ordres de travail' !");
    });
  });
});

prevForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const eqId = prevEqSelect.value;
  const eqLabel = prevEqSelect.options[prevEqSelect.selectedIndex]?.text || "";
  if (!eqId) return;

  await addDoc(preventifsRef, {
    equipementId: eqId,
    equipementLabel: eqLabel,
    titre: document.getElementById("prev-titre").value.trim(),
    periodicite: document.getElementById("prev-periodicite").value,
    prochaineEcheance: document.getElementById("prev-echeance").value,
    actif: true
  });
  prevForm.reset();
});

// 3. Demandes d'intervention -> création d'un OT curatif
onSnapshot(demandesRef, (snapshot) => {
  const demandes = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  demandeList.innerHTML = "";
  demandeCount.textContent = demandes.length;

  demandes.forEach((dem) => {
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${dem.equipementLabel || "Équipement"}</strong> — ${dem.descriptionPanne}
        <div class="item-meta">Demandeur : ${dem.demandeur} | Statut : ${dem.statut}</div>
        ${
          dem.statut === "NOUVELLE"
            ? `<div class="actions-row"><button type="button" class="btn-secondary" data-create-ot="${dem.id}">Créer un OT curatif</button></div>`
            : ""
        }
      </div>
      <span class="badge alerte">${dem.priorite}</span>
    `;
    demandeList.appendChild(li);
  });

  demandeList.querySelectorAll("[data-create-ot]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const dem = demandes.find((d) => d.id === btn.dataset.createOt);
      if (!dem) return;

      await addDoc(otRef, {
        numeroOT: "OT-CUR-" + Date.now().toString().slice(-4),
        type: "CURATIF",
        statut: "EN_COURS",
        equipementId: dem.equipementId,
        equipementLabel: dem.equipementLabel,
        titre: dem.descriptionPanne,
        compteRendu: "",
        dateCreation: new Date().toISOString()
      });

      await updateDoc(doc(db, "demandesIntervention", dem.id), {
        statut: "PRIS_EN_CHARGE"
      });

      if (dem.equipementId) {
        await updateDoc(doc(db, "equipements", dem.equipementId), {
          statut: "EN_PANNE"
        });
      }
    });
  });
});

demandeForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const eqId = demandeEqSelect.value;
  const eqLabel = demandeEqSelect.options[demandeEqSelect.selectedIndex]?.text || "";
  if (!eqId) return;

  await addDoc(demandesRef, {
    equipementId: eqId,
    equipementLabel: eqLabel,
    demandeur: document.getElementById("demande-demandeur").value.trim(),
    priorite: document.getElementById("demande-priorite").value,
    descriptionPanne: document.getElementById("demande-desc").value.trim(),
    statut: "NOUVELLE",
    dateCreation: new Date().toISOString()
  });
  demandeForm.reset();
});

// 4. Ordres de travail -> checklist TacheMaintenance, clôture et remise opérationnelle
onSnapshot(otRef, (snapshot) => {
  const ots = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  otList.innerHTML = "";
  otCount.textContent = ots.length;

  ots.forEach((ot) => {
    const estCloture = ot.statut === "CLOTURE";
    const taches = Array.isArray(ot.taches) ? ot.taches : [];
    const nbRealisees = taches.filter((t) => t.realisee).length;

    const tachesHtml = taches
      .map(
        (t) => `
        <div class="task-row">
          <label class="task-label">
            <input type="checkbox" data-toggle-task="${ot.id}::${t.id}" ${t.realisee ? "checked" : ""} ${estCloture ? "disabled" : ""} />
            <span class="${t.realisee ? "task-done" : ""}">${t.libelle}</span>
          </label>
          ${
            !estCloture
              ? `<button type="button" class="btn-small btn-danger-soft" data-del-task="${ot.id}::${t.id}">Suppr.</button>`
              : ""
          }
        </div>
      `
      )
      .join("");

    const li = document.createElement("li");
    li.className = "item";
    li.style.flexDirection = "column";
    li.style.alignItems = "stretch";
    li.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
        <div>
          <strong>${ot.numeroOT}</strong> (${ot.type}) — ${ot.equipementLabel || ""}
          <div class="item-meta">Objet : ${ot.titre} | Statut : ${ot.statut} | Checklist : ${nbRealisees}/${taches.length}</div>
          ${ot.compteRendu ? `<div class="item-meta">Compte rendu : ${ot.compteRendu}</div>` : ""}
        </div>
        <span class="badge ${estCloture ? "ok" : ""}">${ot.statut}</span>
      </div>

      <div class="task-box">
        <div class="item-meta"><strong>Tâches de maintenance :</strong></div>
        ${tachesHtml || `<div class="item-meta">Aucune tâche ajoutée pour l'instant.</div>`}
        ${
          !estCloture
            ? `
          <form class="task-add-form" data-add-task-form="${ot.id}">
            <input type="text" placeholder="Ex. Tester sécurité électrique / capteurs..." required />
            <button type="submit" class="btn-secondary btn-small">+ Tâche</button>
          </form>
        `
            : ""
        }
      </div>

      ${
        !estCloture
          ? `<div class="actions-row"><button type="button" class="btn-secondary" data-cloturer="${ot.id}">Clôturer l'OT</button></div>`
          : ""
      }
    `;
    otList.appendChild(li);
  });

  // Ajouter une tâche à un OT
  otList.querySelectorAll("[data-add-task-form]").forEach((tForm) => {
    tForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const otId = tForm.dataset.addTaskForm;
      const input = tForm.querySelector("input");
      const libelle = input.value.trim();
      if (!libelle) return;

      const ot = ots.find((o) => o.id === otId);
      if (!ot) return;

      const nouvellesTaches = [
        ...(Array.isArray(ot.taches) ? ot.taches : []),
        {
          id: "tache-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
          libelle,
          realisee: false
        }
      ];

      await updateDoc(doc(db, "ordresTravail", otId), { taches: nouvellesTaches });
      input.value = "";
    });
  });

  // Cocher / décocher une tâche
  otList.querySelectorAll("[data-toggle-task]").forEach((chk) => {
    chk.addEventListener("change", async () => {
      const [otId, tacheId] = chk.dataset.toggleTask.split("::");
      const ot = ots.find((o) => o.id === otId);
      if (!ot || !Array.isArray(ot.taches)) return;

      const majTaches = ot.taches.map((t) =>
        t.id === tacheId ? { ...t, realisee: chk.checked } : t
      );

      await updateDoc(doc(db, "ordresTravail", otId), { taches: majTaches });
    });
  });

  // Supprimer une tâche avant clôture
  otList.querySelectorAll("[data-del-task]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const [otId, tacheId] = btn.dataset.delTask.split("::");
      const ot = ots.find((o) => o.id === otId);
      if (!ot || !Array.isArray(ot.taches)) return;

      const majTaches = ot.taches.filter((t) => t.id !== tacheId);
      await updateDoc(doc(db, "ordresTravail", otId), { taches: majTaches });
    });
  });

  // Clôturer l'OT
  otList.querySelectorAll("[data-cloturer]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ot = ots.find((o) => o.id === btn.dataset.cloturer);
      if (!ot) return;

      const taches = Array.isArray(ot.taches) ? ot.taches : [];
      const nonFinies = taches.filter((t) => !t.realisee).length;
      if (nonFinies > 0) {
        const confirmer = confirm(
          `Il reste ${nonFinies} tâche(s) non cochée(s). Voulez-vous quand même clôturer cet OT ?`
        );
        if (!confirmer) return;
      }

      const compteRendu =
        prompt("Compte rendu de maintenance (ex. Capteur remplacé et test fonctionnel OK) :") ||
        "Intervention réalisée";

      await updateDoc(doc(db, "ordresTravail", ot.id), {
        statut: "CLOTURE",
        compteRendu,
        dateCloture: new Date().toISOString()
      });

      if (ot.equipementId) {
        await updateDoc(doc(db, "equipements", ot.equipementId), {
          statut: "OPERATIONNEL"
        });
      }
    });
  });
});
// Service Worker PWA
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch((err) => console.error("Erreur Service Worker :", err));
  });
}