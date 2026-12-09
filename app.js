import {
  collection,
  addDoc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserSessionPersistence
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { db, auth } from "./firebase-config.js";

const ROLE_LABELS = {
  SOIGNANT: "Médecin / Soignant / Personnel",
  TECHNICIEN: "Technicien biomédical",
  ING_BIOMED: "Ingénieur biomédical"
};

const ROLE_LEVEL = {
  SOIGNANT: 1,
  TECHNICIEN: 2,
  ING_BIOMED: 3
};

const DEMO_PROFILES = {
  SOIGNANT: {
    uid: "demo-soignant",
    nom: "Dr. Salma Bennani",
    role: "SOIGNANT",
    service: "Réanimation Polyvalente",
    specialite: "",
    email: "soignant.demo@auravia.ma",
    isDemo: true
  },
  TECHNICIEN: {
    uid: "demo-technicien",
    nom: "Karim El Mansouri",
    role: "TECHNICIEN",
    service: "",
    specialite: "Réanimation & Imagerie",
    email: "technicien.demo@auravia.ma",
    isDemo: true
  },
  ING_BIOMED: {
    uid: "demo-ing-biomed",
    nom: "Ing. Fatima Ezzahra",
    role: "ING_BIOMED",
    service: "",
    specialite: "",
    email: "ingenieur.demo@auravia.ma",
    isDemo: true
  }
};

const equipementsRef = collection(db, "equipements");
const preventifsRef = collection(db, "plansPreventifs");
const demandesRef = collection(db, "demandesIntervention");
const otRef = collection(db, "ordresTravail");
const techniciensRef = collection(db, "techniciens");
const servicesAdminRef = collection(db, "servicesHospitaliers");
const utilisateursRef = collection(db, "utilisateurs");

let equipementsCache = [];
let plansCache = [];
let demandesCache = [];
let otsCache = [];
let techniciensCache = [];
let servicesAdminCache = [];
let utilisateursCache = [];

let equipementSelectionneId = null;
let editionFicheOuverte = false;
let filtreStatut = "TOUS";
let filtreService = "TOUS";

let currentUserProfile = null;

// Persistance de session navigateur (sessionStorage via Firebase Auth)
setPersistence(auth, browserSessionPersistence).catch((err) => {
  console.error("Erreur persistance Auth :", err);
});

function hasMinRole(minRole) {
  if (!currentUserProfile) return false;
  return (ROLE_LEVEL[currentUserProfile.role] || 0) >= (ROLE_LEVEL[minRole] || 0);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDateFr(isoString) {
  if (!isoString) return "Non renseignée";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleString("fr-FR");
}

function formatMoney(amount) {
  const val = Number(amount) || 0;
  return `${val.toLocaleString("fr-FR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  })} MAD`;
}

function computeOtCosts(ot) {
  const pieces = Array.isArray(ot.pieces) ? ot.pieces : [];
  const coutPieces = pieces.reduce(
    (sum, p) => sum + (Number(p.quantite) || 0) * (Number(p.coutUnitaire) || 0),
    0
  );
  const coutMainOeuvre = Number(ot.coutMainOeuvre) || 0;
  return {
    pieces,
    coutPieces,
    coutMainOeuvre,
    coutTotal: coutPieces + coutMainOeuvre
  };
}

function formatAuthError(err) {
  const code = err?.code || "";
  if (code === "auth/email-already-in-use") {
    return "Cette adresse email est déjà utilisée. Passez sur « Connexion ».";
  }
  if (code === "auth/invalid-email") {
    return "Adresse email invalide.";
  }
  if (code === "auth/weak-password") {
    return "Le mot de passe doit contenir au moins 6 caractères.";
  }
  if (
    code === "auth/invalid-credential" ||
    code === "auth/user-not-found" ||
    code === "auth/wrong-password"
  ) {
    return "Email ou mot de passe incorrect.";
  }
  return err?.message || "Erreur d'authentification.";
}

// Éléments DOM — Authentification & Portails
const loginScreen = document.getElementById("login-screen");
const appTopbar = document.getElementById("app-topbar");
const appMain = document.getElementById("app-main");

const showLoginTabBtn = document.getElementById("show-login-tab");
const showRegisterTabBtn = document.getElementById("show-register-tab");
const loginPane = document.getElementById("login-pane");
const registerPane = document.getElementById("register-pane");
const authErrorMsg = document.getElementById("auth-error-msg");

const loginForm = document.getElementById("login-form");
const loginEmail = document.getElementById("login-email");
const loginPassword = document.getElementById("login-password");

const btnDemoSoignant = document.getElementById("btn-demo-soignant");
const btnDemoTech = document.getElementById("btn-demo-tech");
const btnDemoIng = document.getElementById("btn-demo-ing");

const registerForm = document.getElementById("register-form");
const regNom = document.getElementById("reg-nom");
const regRole = document.getElementById("reg-role");
const regServiceField = document.getElementById("reg-service-field");
const regService = document.getElementById("reg-service");
const regBiomedFields = document.getElementById("reg-biomed-fields");
const regSpecialite = document.getElementById("reg-specialite");
const regEmail = document.getElementById("reg-email");
const regPassword = document.getElementById("reg-password");

const sessionBar = document.getElementById("session-bar");
const sessionUserLabel = document.getElementById("session-user-label");
const sessionRoleBadge = document.getElementById("session-role-badge");
const btnLogout = document.getElementById("btn-logout");

const mainNav = document.getElementById("main-nav");
const portalSoignant = document.getElementById("portal-soignant");
const appWorkspace = document.getElementById("app-workspace");

const soignantForm = document.getElementById("soignant-demande-form");
const soignantEqSelect = document.getElementById("soignant-equipement");
const soignantDemandeur = document.getElementById("soignant-demandeur");
const soignantPriorite = document.getElementById("soignant-priorite");
const soignantDesc = document.getElementById("soignant-desc");
const soignantFeedback = document.getElementById("soignant-feedback");

function showAuthError(msg) {
  if (!authErrorMsg) return;
  if (!msg) {
    authErrorMsg.style.display = "none";
    authErrorMsg.textContent = "";
  } else {
    authErrorMsg.style.display = "block";
    authErrorMsg.textContent = msg;
  }
}

function updateRegisterRoleFields() {
  const role = regRole.value;
  const isSoignant = role === "SOIGNANT";
  const isTechnicien = role === "TECHNICIEN";

  if (regBiomedFields) {
    if (isTechnicien) {
      regBiomedFields.style.setProperty("display", "block", "important");
    } else {
      regBiomedFields.style.setProperty("display", "none", "important");
    }
  }

  if (regServiceField) {
    if (isSoignant) {
      regServiceField.style.removeProperty("display");
    } else {
      regServiceField.style.setProperty("display", "none", "important");
    }
  }

  if (regService) {
    regService.required = isSoignant;
    if (!isSoignant) regService.value = "";
  }

  if (regSpecialite) {
    regSpecialite.required = isTechnicien;
    if (!isTechnicien) regSpecialite.value = "";
  }
}

// Bascule Connexion / Inscription
showLoginTabBtn.addEventListener("click", () => {
  showLoginTabBtn.classList.add("active");
  showRegisterTabBtn.classList.remove("active");
  loginPane.style.display = "block";
  registerPane.style.display = "none";
  showAuthError("");
});

showRegisterTabBtn.addEventListener("click", () => {
  showLoginTabBtn.classList.remove("active");
  showRegisterTabBtn.classList.add("active");
  loginPane.style.display = "none";
  registerPane.style.display = "block";
  showAuthError("");
  updateRegisterRoleFields();
});

regRole.addEventListener("change", updateRegisterRoleFields);
updateRegisterRoleFields();

// Boutons de simulation rapide pour démonstration
async function activateDemoRole(roleKey) {
  const profile = DEMO_PROFILES[roleKey];
  if (!profile) return;
  showAuthError("");
  if (auth.currentUser) {
    await signOut(auth).catch(() => {});
  }
  currentUserProfile = { ...profile };
  applySessionUI();
}

if (btnDemoSoignant) {
  btnDemoSoignant.addEventListener("click", () => activateDemoRole("SOIGNANT"));
}
if (btnDemoTech) {
  btnDemoTech.addEventListener("click", () => activateDemoRole("TECHNICIEN"));
}
if (btnDemoIng) {
  btnDemoIng.addEventListener("click", () => activateDemoRole("ING_BIOMED"));
}

function applySessionUI() {
  if (!currentUserProfile) {
    loginScreen.style.display = "flex";
    if (appTopbar) appTopbar.style.display = "none";
    if (appMain) appMain.style.display = "none";
    portalSoignant.style.display = "none";
    appWorkspace.style.display = "none";
    sessionBar.style.display = "none";
    mainNav.style.display = "none";
    return;
  }

  loginScreen.style.display = "none";
  if (appTopbar) appTopbar.style.display = "block";
  if (appMain) appMain.style.display = "grid";
  showAuthError("");
  sessionBar.style.display = "flex";

  const detailSession =
    currentUserProfile.role === "SOIGNANT"
      ? currentUserProfile.service || ""
      : currentUserProfile.role === "TECHNICIEN"
        ? currentUserProfile.specialite || ""
        : "";
  const demoTag = currentUserProfile.isDemo ? ` <span class="demo-pill">MODE DÉMO</span>` : "";
  sessionUserLabel.innerHTML = `${escapeHtml(currentUserProfile.nom)}${detailSession ? " — " + escapeHtml(detailSession) : ""}${demoTag}`;
  sessionRoleBadge.textContent = ROLE_LABELS[currentUserProfile.role] || currentUserProfile.role;

  if (currentUserProfile.role === "SOIGNANT") {
    portalSoignant.style.display = "block";
    appWorkspace.style.display = "none";
    mainNav.style.display = "none";
    if (soignantDemandeur) {
      soignantDemandeur.value = currentUserProfile.service
        ? `${currentUserProfile.nom} — ${currentUserProfile.service}`
        : currentUserProfile.nom;
    }
    refreshEquipementSelects(equipementsCache);
    return;
  }

  // TECHNICIEN ou ING_BIOMED
  portalSoignant.style.display = "none";
  appWorkspace.style.display = "grid";
  mainNav.style.display = "flex";

  document.querySelectorAll("#main-nav .tab-btn").forEach((btn) => {
    const reqRole = btn.dataset.roleMin || "TECHNICIEN";
    btn.style.display = hasMinRole(reqRole) ? "" : "none";
  });

  const activeTabBtn = document.querySelector("#main-nav .tab-btn.active");
  if (!activeTabBtn || activeTabBtn.style.display === "none") {
    const fallbackBtn = document.querySelector('#main-nav .tab-btn[data-tab="parc"]');
    if (fallbackBtn) fallbackBtn.click();
  }

  renderEquipements(equipementsCache);
  renderFinanceSection();
  renderTechniciens();
  renderServicesAdmin();
  renderUtilisateursAdmin();
}

// Connexion par Email + Mot de passe
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  showAuthError("");
  try {
    await signInWithEmailAndPassword(
      auth,
      loginEmail.value.trim(),
      loginPassword.value
    );
    loginForm.reset();
  } catch (err) {
    showAuthError(formatAuthError(err));
  }
});

// Inscription nouvel utilisateur
registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  showAuthError("");

  const nom = regNom.value.trim();
  const role = regRole.value;
  const isSoignant = role === "SOIGNANT";
  const isTechnicien = role === "TECHNICIEN";
  const service = isSoignant ? regService.value.trim() : "";
  const specialite = isTechnicien ? regSpecialite.value.trim() : "";
  const email = regEmail.value.trim().toLowerCase();
  const password = regPassword.value;

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const uid = cred.user.uid;

    const profil = {
      uid,
      nom,
      role,
      service,
      specialite,
      email,
      dateCreation: new Date().toISOString()
    };

    await setDoc(doc(db, "utilisateurs", uid), profil);

    if (role === "TECHNICIEN") {
      await setDoc(doc(db, "techniciens", uid), {
        uid,
        nom,
        specialite: specialite || "Maintenance biomédicale",
        email
      });
    }

    currentUserProfile = profil;
    registerForm.reset();
    updateRegisterRoleFields();
    applySessionUI();
  } catch (err) {
    showAuthError(formatAuthError(err));
  }
});

// Écoute de l'état de session Firebase Auth
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    if (currentUserProfile?.isDemo) {
      applySessionUI();
      return;
    }
    currentUserProfile = null;
    equipementSelectionneId = null;
    editionFicheOuverte = false;
    applySessionUI();
    return;
  }

  try {
    const snap = await getDoc(doc(db, "utilisateurs", user.uid));
    if (snap.exists()) {
      currentUserProfile = { id: snap.id, ...snap.data() };
    } else {
      currentUserProfile = {
        uid: user.uid,
        nom: user.email || "Utilisateur",
        role: "SOIGNANT",
        service: "",
        specialite: "",
        email: user.email || ""
      };
    }
  } catch (err) {
    console.error("Erreur chargement profil utilisateur :", err);
    currentUserProfile = {
      uid: user.uid,
      nom: user.email || "Utilisateur",
      role: "SOIGNANT",
      service: "",
      specialite: "",
      email: user.email || ""
    };
  }

  applySessionUI();
});

btnLogout.addEventListener("click", async () => {
  const wasDemo = Boolean(currentUserProfile?.isDemo);
  currentUserProfile = null;
  equipementSelectionneId = null;
  editionFicheOuverte = false;
  if (!wasDemo) {
    await signOut(auth).catch(() => {});
  }
  applySessionUI();
});

// Navigation par onglets
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const reqRole = btn.dataset.roleMin || "TECHNICIEN";
    if (!hasMinRole(reqRole)) return;
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

// Éléments DOM — Parc, OT, Finance & Admin
const eqForm = document.getElementById("equipement-form");
const eqList = document.getElementById("equipement-list");
const eqCount = document.getElementById("count");
const statusMsg = document.getElementById("status-msg");
const ficheCard = document.getElementById("fiche-equipement-card");
const prevEqSelect = document.getElementById("prev-equipement");
const demandeEqSelect = document.getElementById("demande-equipement");
const filterServiceSelect = document.getElementById("filter-service");
const servicesDatalist = document.getElementById("services-datalist");

const kpiTotal = document.getElementById("kpi-total");
const kpiOk = document.getElementById("kpi-ok");
const kpiPanne = document.getElementById("kpi-panne");
const kpiOtOuverts = document.getElementById("kpi-ot-ouverts");

const prevForm = document.getElementById("preventif-form");
const prevList = document.getElementById("preventif-list");

const demandeForm = document.getElementById("demande-form");
const demandeList = document.getElementById("demande-list");
const demandeCount = document.getElementById("demande-count");

const otList = document.getElementById("ot-list");
const otCount = document.getElementById("ot-count");

// Éléments DOM — Section Coûts & Suivi économique
const finKpiTotal = document.getElementById("fin-kpi-total");
const finKpiCuratif = document.getElementById("fin-kpi-curatif");
const finKpiPreventif = document.getElementById("fin-kpi-preventif");
const finKpiParc = document.getElementById("fin-kpi-parc");
const finOtSelect = document.getElementById("fin-ot-select");
const finMoOtSelect = document.getElementById("fin-mo-ot-select");
const finPieceForm = document.getElementById("finance-piece-form");
const finMoForm = document.getElementById("finance-mo-form");
const finOtList = document.getElementById("finance-ot-list");
const finEqList = document.getElementById("finance-eq-list");

const techForm = document.getElementById("technicien-form");
const techList = document.getElementById("technicien-list");
const techCount = document.getElementById("tech-count");

const serviceAdminForm = document.getElementById("service-admin-form");
const serviceAdminList = document.getElementById("service-admin-list");
const serviceAdminCount = document.getElementById("service-admin-count");

const usersAdminList = document.getElementById("users-admin-list");
const usersAdminCount = document.getElementById("users-admin-count");

// Rapport d'intervention (avec coûts intégrés)
function buildReportText(ot, eq) {
  const taches = Array.isArray(ot.taches) ? ot.taches : [];
  const lignesTaches =
    taches.length === 0
      ? ["  - Aucune tâche enregistrée"]
      : taches.map((t) => `  - [${t.realisee ? "X" : " "}] ${t.libelle}`);

  const { pieces, coutPieces, coutMainOeuvre, coutTotal } = computeOtCosts(ot);
  const lignesPieces =
    pieces.length === 0
      ? ["  - Aucune pièce facturée"]
      : pieces.map(
          (p) =>
            `  - ${p.designation} (x${p.quantite}) : ${formatMoney((Number(p.quantite) || 0) * (Number(p.coutUnitaire) || 0))}`
        );

  return [
    "==========================================",
    "AURAVIA — RAPPORT D'INTERVENTION BIOMÉDICALE",
    "==========================================",
    `Numéro OT       : ${ot.numeroOT || "—"}`,
    `Type            : ${ot.type || "—"}`,
    `Statut OT       : ${ot.statut || "—"}`,
    `Date création   : ${formatDateFr(ot.dateCreation)}`,
    `Date clôture    : ${ot.dateCloture ? formatDateFr(ot.dateCloture) : "En cours"}`,
    `Technicien      : ${ot.technicien || "Non assigné"}`,
    "",
    "--- ÉQUIPEMENT CONCERNÉ ---",
    `Désignation     : ${eq?.designation || ot.equipementLabel || "—"}`,
    `Code inventaire : ${eq?.codeInventaire || "—"}`,
    `Marque / Modèle : ${eq?.marqueModele || "—"}`,
    `N° de série     : ${eq?.numeroSerie || "Non renseigné"}`,
    `Service         : ${eq?.serviceNom || "—"}`,
    `Criticité       : ${eq?.criticite || "—"}`,
    `État actuel     : ${eq?.statut || "OPERATIONNEL"}`,
    "",
    "--- OBJET / DESCRIPTION ---",
    ot.titre || "—",
    "",
    "--- CHECKLIST DE MAINTENANCE ---",
    ...lignesTaches,
    "",
    "--- COÛTS DE L'INTERVENTION ---",
    ...lignesPieces,
    `Sous-total pièces : ${formatMoney(coutPieces)}`,
    `Main-d'œuvre      : ${formatMoney(coutMainOeuvre)}`,
    `COÛT TOTAL OT     : ${formatMoney(coutTotal)}`,
    "",
    "--- COMPTE RENDU D'INTERVENTION ---",
    ot.compteRendu || "Aucun compte rendu saisi pour le moment.",
    "=========================================="
  ].join("\n");
}

function openReportModal(otId) {
  if (!hasMinRole("TECHNICIEN")) return;
  const ot = otsCache.find((o) => o.id === otId);
  if (!ot) return;

  const eq = equipementsCache.find((e) => e.id === ot.equipementId) || null;
  const taches = Array.isArray(ot.taches) ? ot.taches : [];
  const nbRealisees = taches.filter((t) => t.realisee).length;
  const { pieces, coutPieces, coutMainOeuvre, coutTotal } = computeOtCosts(ot);

  const existante = document.getElementById("report-modal-backdrop");
  if (existante) existante.remove();

  const backdrop = document.createElement("div");
  backdrop.id = "report-modal-backdrop";
  backdrop.className = "report-modal-backdrop";

  backdrop.innerHTML = `
    <div class="report-modal" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <div class="report-header">
        <div>
          <h2 id="report-title">Rapport d'intervention — ${escapeHtml(ot.numeroOT)}</h2>
          <div class="item-meta">Type : <strong>${escapeHtml(ot.type)}</strong> | Statut : <strong>${escapeHtml(ot.statut)}</strong></div>
        </div>
        <span class="badge ${ot.statut === "CLOTURE" ? "ok" : ""}">${escapeHtml(ot.statut)}</span>
      </div>

      <div class="report-meta-grid">
        <div class="report-box"><strong>Équipement</strong><br>${escapeHtml(eq?.designation || ot.equipementLabel || "—")}</div>
        <div class="report-box"><strong>Code inventaire</strong><br>${escapeHtml(eq?.codeInventaire || "—")}</div>
        <div class="report-box"><strong>Service &amp; Criticité</strong><br>${escapeHtml(eq?.serviceNom || "—")} (${escapeHtml(eq?.criticite || "—")})</div>
        <div class="report-box"><strong>N° de série</strong><br>${escapeHtml(eq?.numeroSerie || "Non renseigné")}</div>
        <div class="report-box"><strong>Technicien</strong><br>${escapeHtml(ot.technicien || "Non assigné")}</div>
        <div class="report-box"><strong>Coût total OT</strong><br><strong>${escapeHtml(formatMoney(coutTotal))}</strong></div>
      </div>

      <div class="report-section">
        <h3>Objet de l'intervention</h3>
        <div class="report-box">${escapeHtml(ot.titre)}</div>
      </div>

      <div class="report-section">
        <h3>Checklist de maintenance (${nbRealisees}/${taches.length})</h3>
        ${
          taches.length === 0
            ? `<div class="item-meta">Aucune tâche enregistrée sur cet ordre de travail.</div>`
            : `<ul class="report-task-list">${taches
                .map(
                  (t) =>
                    `<li class="report-task-item"><strong>${t.realisee ? "[✓]" : "[ ]"}</strong> ${escapeHtml(t.libelle)} — <em>${t.realisee ? "Réalisée" : "Non réalisée"}</em></li>`
                )
                .join("")}</ul>`
        }
      </div>

      <div class="report-section">
        <h3>Détail financier</h3>
        <div class="report-box">
          Pièces détachées (${pieces.length}) : <strong>${escapeHtml(formatMoney(coutPieces))}</strong><br>
          Main-d'œuvre / prestation : <strong>${escapeHtml(formatMoney(coutMainOeuvre))}</strong><br>
          Total intervention : <strong>${escapeHtml(formatMoney(coutTotal))}</strong>
        </div>
      </div>

      <div class="report-section">
        <h3>Compte rendu technique</h3>
        <div class="report-box">${escapeHtml(ot.compteRendu || "Aucun compte rendu saisi pour le moment.")}</div>
      </div>

      <div class="actions-row report-no-print" style="margin-top: 18px;">
        <button type="button" class="btn-secondary btn-small" id="btn-print-report">Imprimer / Enregistrer en PDF</button>
        <button type="button" class="btn-secondary btn-small" id="btn-download-txt">Télécharger (.txt)</button>
        <button type="button" class="btn-small btn-danger-soft" id="btn-close-report">Fermer</button>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);

  document.getElementById("btn-close-report").addEventListener("click", () => {
    backdrop.remove();
  });

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) backdrop.remove();
  });

  document.getElementById("btn-print-report").addEventListener("click", () => {
    window.print();
  });

  document.getElementById("btn-download-txt").addEventListener("click", () => {
    const contenu = buildReportText(ot, eq);
    const blob = new Blob([contenu], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Rapport-${ot.numeroOT || "OT"}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });
}

// Filtres
document.querySelectorAll("[data-filter-statut]").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll("[data-filter-statut]").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    filtreStatut = pill.dataset.filterStatut;
    renderEquipements(equipementsCache);
  });
});

if (filterServiceSelect) {
  filterServiceSelect.addEventListener("change", () => {
    filtreService = filterServiceSelect.value;
    renderEquipements(equipementsCache);
  });
}

function updateServiceFilterOptions(items) {
  const servicesFromEq = items.map((eq) => eq.serviceNom).filter(Boolean);
  const servicesFromAdmin = servicesAdminCache.map((s) => s.nom).filter(Boolean);
  const services = [...new Set([...servicesFromAdmin, ...servicesFromEq])];

  if (servicesDatalist) {
    servicesDatalist.innerHTML = services
      .map((srv) => `<option value="${escapeHtml(srv)}"></option>`)
      .join("");
  }

  if (!filterServiceSelect) return;
  const valeurActuelle = services.includes(filtreService) ? filtreService : "TOUS";
  filtreService = valeurActuelle;

  filterServiceSelect.innerHTML =
    `<option value="TOUS">Tous les services</option>` +
    services
      .map((srv) => `<option value="${escapeHtml(srv)}">${escapeHtml(srv)}</option>`)
      .join("");

  filterServiceSelect.value = valeurActuelle;
}

function updateDashboardKpis() {
  const total = equipementsCache.length;
  const enPanne = equipementsCache.filter((eq) => eq.statut === "EN_PANNE").length;
  const operationnels = total - enPanne;
  const otEnCours = otsCache.filter((ot) => ot.statut !== "CLOTURE").length;

  if (kpiTotal) kpiTotal.textContent = total;
  if (kpiOk) kpiOk.textContent = operationnels;
  if (kpiPanne) kpiPanne.textContent = enPanne;
  if (kpiOtOuverts) kpiOtOuverts.textContent = otEnCours;
}

function logSnapshotError(nom, err) {
  console.error(`Erreur Firestore (${nom}) :`, err);
  if (statusMsg) {
    statusMsg.textContent = `Erreur ${nom} : ${err.message}`;
  }
}

function refreshEquipementSelects(items) {
  const optionsHtml =
    items.length === 0
      ? `<option value="">Aucun équipement enregistré</option>`
      : items
          .map(
            (eq) =>
              `<option value="${escapeHtml(eq.id)}">${escapeHtml(eq.codeInventaire)} — ${escapeHtml(eq.designation)} (${escapeHtml(eq.serviceNom)})</option>`
          )
          .join("");

  if (prevEqSelect) prevEqSelect.innerHTML = optionsHtml;
  if (demandeEqSelect) demandeEqSelect.innerHTML = optionsHtml;
  if (soignantEqSelect) soignantEqSelect.innerHTML = optionsHtml;
}

function renderFicheEquipement() {
  if (!ficheCard || !hasMinRole("TECHNICIEN")) {
    if (ficheCard) ficheCard.style.display = "none";
    return;
  }

  if (!equipementSelectionneId) {
    ficheCard.style.display = "none";
    return;
  }

  const eq = equipementsCache.find((e) => e.id === equipementSelectionneId);
  if (!eq) {
    ficheCard.style.display = "none";
    return;
  }

  const plansEq = plansCache.filter((p) => p.equipementId === eq.id);
  const demandesEq = demandesCache.filter((d) => d.equipementId === eq.id);
  const otsEq = otsCache.filter((o) => o.equipementId === eq.id);
  const coutCumuleEq = otsEq.reduce((sum, o) => sum + computeOtCosts(o).coutTotal, 0);
  const isEnPanne = eq.statut === "EN_PANNE";

  ficheCard.style.display = "block";
  ficheCard.innerHTML = `
    <div class="detail-header">
      <div>
        <h2>Fiche équipement — ${escapeHtml(eq.designation)}</h2>
        <div class="item-meta">Code inventaire : <strong>${escapeHtml(eq.codeInventaire)}</strong></div>
      </div>
      <span class="badge ${isEnPanne ? "alerte" : "ok"}">${escapeHtml(isEnPanne ? "EN PANNE" : eq.statut || "OPERATIONNEL")}</span>
    </div>

    <div class="detail-grid">
      <div class="detail-box"><strong>Marque / Modèle</strong><br>${escapeHtml(eq.marqueModele)}</div>
      <div class="detail-box"><strong>N° de série</strong><br>${escapeHtml(eq.numeroSerie || "Non renseigné")}</div>
      <div class="detail-box"><strong>Mise en service</strong><br>${escapeHtml(eq.dateMiseEnService || "Non renseignée")}</div>
      <div class="detail-box"><strong>Service</strong><br>${escapeHtml(eq.serviceNom)}</div>
      <div class="detail-box"><strong>Prix d'acquisition</strong><br>${eq.prixAchat ? escapeHtml(formatMoney(eq.prixAchat)) : "Non renseigné"}</div>
      <div class="detail-box"><strong>Coût maintenance cumulé</strong><br><strong>${escapeHtml(formatMoney(coutCumuleEq))}</strong></div>
    </div>

    <div class="actions-row">
      <button type="button" class="btn-secondary btn-small" id="btn-fiche-panne">Signaler une panne</button>
      <button type="button" class="btn-secondary btn-small" id="btn-toggle-edit-eq">${editionFicheOuverte ? "Annuler l'édition" : "Modifier la fiche"}</button>
      <button type="button" class="btn-small btn-danger-soft" id="btn-fermer-fiche">Fermer la fiche</button>
    </div>

    ${
      editionFicheOuverte
        ? `
      <form id="edit-eq-form" class="edit-inline-form">
        <div class="field">
          <label for="edit-service">Service</label>
          <input id="edit-service" type="text" value="${escapeHtml(eq.serviceNom)}" required />
        </div>
        <div class="field">
          <label for="edit-serie">N° de série</label>
          <input id="edit-serie" type="text" value="${escapeHtml(eq.numeroSerie || "")}" />
        </div>
        <div class="field">
          <label for="edit-prix-achat">Prix d'achat (MAD)</label>
          <input id="edit-prix-achat" type="number" min="0" step="0.01" value="${escapeHtml(eq.prixAchat || "")}" />
        </div>
        <div class="field">
          <label for="edit-criticite">Criticité</label>
          <select id="edit-criticite">
            <option value="ELEVEE" ${eq.criticite === "ELEVEE" ? "selected" : ""}>Élevée</option>
            <option value="MOYENNE" ${eq.criticite === "MOYENNE" ? "selected" : ""}>Moyenne</option>
            <option value="FAIBLE" ${eq.criticite === "FAIBLE" ? "selected" : ""}>Faible</option>
          </select>
        </div>
        <div class="field" style="justify-content:flex-end;">
          <button type="submit" class="btn-small">Enregistrer</button>
        </div>
      </form>
    `
        : ""
    }

    <div class="detail-section">
      <h3>Ordres de travail (${otsEq.length})</h3>
      ${
        otsEq.length === 0
          ? `<div class="item-meta">Aucun ordre de travail enregistré pour cet équipement.</div>`
          : `<ul class="list">${otsEq
              .map((o) => {
                const nbTaches = Array.isArray(o.taches) ? o.taches.length : 0;
                const nbOk = Array.isArray(o.taches) ? o.taches.filter((t) => t.realisee).length : 0;
                const { coutTotal } = computeOtCosts(o);
                return `<li class="item"><div><strong>${escapeHtml(o.numeroOT)}</strong> (${escapeHtml(o.type)}) — ${escapeHtml(o.titre)}<div class="item-meta">Statut : ${escapeHtml(o.statut)} | Technicien : ${escapeHtml(o.technicien || "Non assigné")} | Checklist : ${nbOk}/${nbTaches} | Coût : <strong>${escapeHtml(formatMoney(coutTotal))}</strong></div></div></li>`;
              })
              .join("")}</ul>`
      }
    </div>

    <div class="detail-section">
      <h3>Demandes d'intervention (${demandesEq.length})</h3>
      ${
        demandesEq.length === 0
          ? `<div class="item-meta">Aucune demande d'intervention.</div>`
          : `<ul class="list">${demandesEq
              .map(
                (d) =>
                  `<li class="item"><div><strong>${escapeHtml(d.descriptionPanne)}</strong><div class="item-meta">Demandeur : ${escapeHtml(d.demandeur)} | Priorité : ${escapeHtml(d.priorite)} | Statut : ${escapeHtml(d.statut)}</div></div></li>`
              )
              .join("")}</ul>`
      }
    </div>

    <div class="detail-section">
      <h3>Plans préventifs (${plansEq.length})</h3>
      ${
        plansEq.length === 0
          ? `<div class="item-meta">Aucun plan préventif associé.</div>`
          : `<ul class="list">${plansEq
              .map(
                (p) =>
                  `<li class="item"><div><strong>${escapeHtml(p.titre)}</strong><div class="item-meta">Périodicité : ${escapeHtml(p.periodicite)} | Échéance : ${escapeHtml(p.prochaineEcheance)}</div></div></li>`
              )
              .join("")}</ul>`
      }
    </div>
  `;

  document.getElementById("btn-fermer-fiche").addEventListener("click", () => {
    equipementSelectionneId = null;
    editionFicheOuverte = false;
    ficheCard.style.display = "none";
  });

  document.getElementById("btn-fiche-panne").addEventListener("click", () => {
    demandeEqSelect.value = eq.id;
    document.querySelector('.tab-btn[data-tab="ot"]').click();
    document.getElementById("demande-desc").focus();
  });

  document.getElementById("btn-toggle-edit-eq").addEventListener("click", () => {
    editionFicheOuverte = !editionFicheOuverte;
    renderFicheEquipement();
  });

  const editForm = document.getElementById("edit-eq-form");
  if (editForm) {
    editForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const rawPrix = document.getElementById("edit-prix-achat").value;
      await updateDoc(doc(db, "equipements", eq.id), {
        serviceNom: document.getElementById("edit-service").value.trim(),
        numeroSerie: document.getElementById("edit-serie").value.trim(),
        prixAchat: rawPrix === "" ? 0 : Number(rawPrix),
        criticite: document.getElementById("edit-criticite").value
      });
      editionFicheOuverte = false;
    });
  }
}

function renderEquipements(items) {
  refreshEquipementSelects(items);
  updateServiceFilterOptions(items);
  updateDashboardKpis();
  renderFinanceSection();

  if (!hasMinRole("TECHNICIEN") || !eqList) return;

  const filtres = items.filter((eq) => {
    const etatEq = eq.statut || "OPERATIONNEL";
    const matchStatut = filtreStatut === "TOUS" || etatEq === filtreStatut;
    const matchService = filtreService === "TOUS" || eq.serviceNom === filtreService;
    return matchStatut && matchService;
  });

  eqCount.textContent =
    filtreStatut === "TOUS" && filtreService === "TOUS"
      ? items.length
      : `${filtres.length}/${items.length}`;

  eqList.innerHTML = "";

  if (filtres.length === 0) {
    eqList.innerHTML = `<li class="item"><div class="item-meta">Aucun équipement ne correspond à ce filtre.</div></li>`;
    return;
  }

  filtres.forEach((eq) => {
    const isEnPanne = eq.statut === "EN_PANNE";
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${escapeHtml(eq.designation)}</strong> (${escapeHtml(eq.codeInventaire)})
        <div class="item-meta">${escapeHtml(eq.marqueModele)} — Service : ${escapeHtml(eq.serviceNom)} — État : ${escapeHtml(eq.statut || "OPERATIONNEL")}</div>
        <div class="actions-row">
          <button type="button" class="btn-secondary btn-small" data-open-fiche="${escapeHtml(eq.id)}">Voir fiche</button>
        </div>
      </div>
      <span class="badge ${isEnPanne ? "alerte" : "ok"}">${escapeHtml(isEnPanne ? "EN PANNE" : eq.criticite)}</span>
    `;
    eqList.appendChild(li);
  });

  eqList.querySelectorAll("[data-open-fiche]").forEach((btn) => {
    btn.addEventListener("click", () => {
      equipementSelectionneId = btn.dataset.openFiche;
      editionFicheOuverte = false;
      renderFicheEquipement();
      if (ficheCard) {
        ficheCard.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });

  renderFicheEquipement();
}

// =========================================================
// SECTION COÛTS & SUIVI ÉCONOMIQUE
// =========================================================
function renderFinanceSection() {
  if (!hasMinRole("TECHNICIEN")) return;

  let totalGlobal = 0;
  let totalCuratif = 0;
  let totalPreventif = 0;

  otsCache.forEach((ot) => {
    const { coutTotal } = computeOtCosts(ot);
    totalGlobal += coutTotal;
    if (ot.type === "CURATIF") {
      totalCuratif += coutTotal;
    } else if (ot.type === "PREVENTIF") {
      totalPreventif += coutTotal;
    }
  });

  const valeurParc = equipementsCache.reduce(
    (sum, eq) => sum + (Number(eq.prixAchat) || 0),
    0
  );

  if (finKpiTotal) finKpiTotal.textContent = formatMoney(totalGlobal);
  if (finKpiCuratif) finKpiCuratif.textContent = formatMoney(totalCuratif);
  if (finKpiPreventif) finKpiPreventif.textContent = formatMoney(totalPreventif);
  if (finKpiParc) finKpiParc.textContent = formatMoney(valeurParc);

  const otOptionsHtml =
    otsCache.length === 0
      ? `<option value="">Aucun ordre de travail disponible</option>`
      : otsCache
          .map(
            (ot) =>
              `<option value="${escapeHtml(ot.id)}">${escapeHtml(ot.numeroOT)} (${escapeHtml(ot.type)}) — ${escapeHtml(ot.equipementLabel || ot.titre)}</option>`
          )
          .join("");

  if (finOtSelect) {
    const prev = finOtSelect.value;
    finOtSelect.innerHTML = otOptionsHtml;
    if (otsCache.some((o) => o.id === prev)) finOtSelect.value = prev;
  }

  if (finMoOtSelect) {
    const prevMo = finMoOtSelect.value;
    finMoOtSelect.innerHTML = otOptionsHtml;
    if (otsCache.some((o) => o.id === prevMo)) finMoOtSelect.value = prevMo;
  }

  if (finOtList) {
    finOtList.innerHTML = "";
    if (otsCache.length === 0) {
      finOtList.innerHTML = `<li class="item"><div class="item-meta">Aucun ordre de travail enregistré.</div></li>`;
    } else {
      otsCache.forEach((ot) => {
        const { pieces, coutPieces, coutMainOeuvre, coutTotal } = computeOtCosts(ot);
        const piecesHtml =
          pieces.length === 0
            ? `<div class="item-meta">Aucune pièce ajoutée.</div>`
            : `<div class="finance-pieces-list">${pieces
                .map(
                  (p) => `
                  <div class="finance-piece-row">
                    <span><strong>${escapeHtml(p.designation)}</strong> — ${escapeHtml(p.quantite)} × ${escapeHtml(formatMoney(p.coutUnitaire))} = <strong>${escapeHtml(formatMoney((Number(p.quantite) || 0) * (Number(p.coutUnitaire) || 0)))}</strong></span>
                    <button type="button" class="btn-small btn-danger-soft" data-del-piece="${escapeHtml(ot.id)}::${escapeHtml(p.id)}">Retirer</button>
                  </div>
                `
                )
                .join("")}</div>`;

        const li = document.createElement("li");
        li.className = "item";
        li.style.flexDirection = "column";
        li.style.alignItems = "stretch";
        li.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
            <div>
              <strong>${escapeHtml(ot.numeroOT)}</strong> (${escapeHtml(ot.type)}) — ${escapeHtml(ot.equipementLabel || "")}
              <div class="item-meta">Pièces : ${escapeHtml(formatMoney(coutPieces))} | Main-d'œuvre : ${escapeHtml(formatMoney(coutMainOeuvre))}</div>
            </div>
            <span class="badge ${coutTotal > 0 ? "ok" : ""}">${escapeHtml(formatMoney(coutTotal))}</span>
          </div>
          ${piecesHtml}
        `;
        finOtList.appendChild(li);
      });

      finOtList.querySelectorAll("[data-del-piece]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const [otId, pieceId] = btn.dataset.delPiece.split("::");
          const ot = otsCache.find((o) => o.id === otId);
          if (!ot || !Array.isArray(ot.pieces)) return;
          const majPieces = ot.pieces.filter((p) => p.id !== pieceId);
          await updateDoc(doc(db, "ordresTravail", otId), { pieces: majPieces });
        });
      });
    }
  }

  if (finEqList) {
    finEqList.innerHTML = "";
    if (equipementsCache.length === 0) {
      finEqList.innerHTML = `<li class="item"><div class="item-meta">Aucun équipement enregistré.</div></li>`;
    } else {
      equipementsCache.forEach((eq) => {
        const otsEq = otsCache.filter((o) => o.equipementId === eq.id);
        let curEq = 0;
        let prevEq = 0;
        otsEq.forEach((o) => {
          const c = computeOtCosts(o).coutTotal;
          if (o.type === "CURATIF") curEq += c;
          else prevEq += c;
        });
        const totalEq = curEq + prevEq;
        const prixAchat = Number(eq.prixAchat) || 0;
        const ratio = prixAchat > 0 ? Math.round((totalEq / prixAchat) * 100) : null;
        const alerteSeuil = ratio !== null && ratio >= 50;

        const li = document.createElement("li");
        li.className = "item";
        li.innerHTML = `
          <div>
            <strong>${escapeHtml(eq.designation)}</strong> (${escapeHtml(eq.codeInventaire)}) — ${escapeHtml(eq.serviceNom)}
            <div class="item-meta">
              Préventif : ${escapeHtml(formatMoney(prevEq))} | Curatif : ${escapeHtml(formatMoney(curEq))} |
              Achat : ${prixAchat > 0 ? escapeHtml(formatMoney(prixAchat)) : "Non renseigné"}
              ${ratio !== null ? ` (${ratio}% du prix d'achat)` : ""}
            </div>
          </div>
          <span class="badge ${alerteSeuil ? "alerte" : "ok"}">${escapeHtml(formatMoney(totalEq))}</span>
        `;
        finEqList.appendChild(li);
      });
    }
  }
}

if (finPieceForm) {
  finPieceForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!hasMinRole("TECHNICIEN")) return;
    const otId = finOtSelect.value;
    const ot = otsCache.find((o) => o.id === otId);
    if (!ot) return;

    const designation = document.getElementById("fin-piece-nom").value.trim();
    const quantite = Number(document.getElementById("fin-piece-qte").value) || 1;
    const coutUnitaire = Number(document.getElementById("fin-piece-pu").value) || 0;
    if (!designation) return;

    const nouvellesPieces = [
      ...(Array.isArray(ot.pieces) ? ot.pieces : []),
      {
        id: "piece-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        designation,
        quantite,
        coutUnitaire
      }
    ];

    await updateDoc(doc(db, "ordresTravail", otId), { pieces: nouvellesPieces });
    document.getElementById("fin-piece-nom").value = "";
    document.getElementById("fin-piece-qte").value = "1";
    document.getElementById("fin-piece-pu").value = "";
  });
}

if (finMoForm) {
  finMoForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!hasMinRole("TECHNICIEN")) return;
    const otId = finMoOtSelect.value;
    if (!otId) return;

    const coutMainOeuvre = Number(document.getElementById("fin-mo-montant").value) || 0;
    await updateDoc(doc(db, "ordresTravail", otId), { coutMainOeuvre });
    document.getElementById("fin-mo-montant").value = "";
  });
}

// Soumission de demande depuis le portail Soignant / Médecin / Personnel
soignantForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUserProfile) return;
  const eqId = soignantEqSelect.value;
  const eqLabel = soignantEqSelect.options[soignantEqSelect.selectedIndex]?.text || "";
  if (!eqId) return;

  await addDoc(demandesRef, {
    equipementId: eqId,
    equipementLabel: eqLabel,
    demandeur: soignantDemandeur.value.trim(),
    priorite: soignantPriorite.value,
    descriptionPanne: soignantDesc.value.trim(),
    statut: "NOUVELLE",
    creeParUid: currentUserProfile.uid,
    creeParRole: currentUserProfile.role,
    dateCreation: new Date().toISOString()
  });

  soignantDesc.value = "";
  soignantFeedback.textContent = "Demande transmise au service biomédical.";
});

// 1. Équipements
onSnapshot(
  equipementsRef,
  (snapshot) => {
    equipementsCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderEquipements(equipementsCache);
    if (statusMsg) {
      statusMsg.textContent = `Connecté à Firestore (${equipementsCache.length} équipement(s))`;
    }
  },
  (err) => {
    logSnapshotError("equipements", err);
  }
);

eqForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!hasMinRole("TECHNICIEN")) return;
  const rawPrix = document.getElementById("prix-achat")?.value || "";
  await addDoc(equipementsRef, {
    codeInventaire: document.getElementById("code-inventaire").value.trim(),
    designation: document.getElementById("designation").value.trim(),
    marqueModele: document.getElementById("marque-modele").value.trim(),
    numeroSerie: document.getElementById("numero-serie").value.trim(),
    dateMiseEnService: document.getElementById("date-mise-service").value,
    prixAchat: rawPrix === "" ? 0 : Number(rawPrix),
    serviceNom: document.getElementById("service-nom").value.trim(),
    criticite: document.getElementById("criticite").value,
    statut: "OPERATIONNEL",
    dateCreation: new Date().toISOString()
  });
  eqForm.reset();
});

// 2. Plans préventifs
onSnapshot(
  preventifsRef,
  (snapshot) => {
    plansCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!hasMinRole("TECHNICIEN")) return;
    prevList.innerHTML = "";

    plansCache.forEach((plan) => {
      const li = document.createElement("li");
      li.className = "item";
      li.innerHTML = `
        <div>
          <strong>${escapeHtml(plan.titre)}</strong> — ${escapeHtml(plan.equipementLabel || "")}
          <div class="item-meta">Périodicité : ${escapeHtml(plan.periodicite)} | Échéance : ${escapeHtml(plan.prochaineEcheance)}</div>
          <div class="actions-row">
            <button type="button" class="btn-secondary" data-gen-ot="${escapeHtml(plan.id)}">Générer OT préventif</button>
          </div>
        </div>
        <span class="badge">PRÉVENTIF</span>
      `;
      prevList.appendChild(li);
    });

    prevList.querySelectorAll("[data-gen-ot]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const plan = plansCache.find((p) => p.id === btn.dataset.genOt);
        if (!plan) return;

        const defaultTech =
          currentUserProfile?.role === "TECHNICIEN"
            ? currentUserProfile.nom
            : techniciensCache[0]?.nom || "Technicien biomédical";
        const technicien =
          prompt("Technicien biomédical assigné à cet OT préventif :", defaultTech) ||
          "Non assigné";
        const baseId = Date.now();

        await addDoc(otRef, {
          numeroOT: "OT-PREV-" + baseId.toString().slice(-4),
          type: "PREVENTIF",
          statut: "EN_COURS",
          equipementId: plan.equipementId,
          equipementLabel: plan.equipementLabel,
          titre: plan.titre,
          technicien: technicien.trim(),
          compteRendu: "",
          pieces: [],
          coutMainOeuvre: 0,
          taches: [
            { id: `tache-${baseId}-1`, libelle: "Inspection visuelle, câbles et accessoires", realisee: false },
            { id: `tache-${baseId}-2`, libelle: "Contrôle de sécurité électrique (IEC 62353)", realisee: false },
            { id: `tache-${baseId}-3`, libelle: "Test fonctionnel et vérification calibration", realisee: false }
          ],
          dateCreation: new Date().toISOString()
        });
        alert("Ordre de travail préventif créé avec sa checklist standard !");
      });
    });

    renderFicheEquipement();
  },
  (err) => {
    logSnapshotError("plansPreventifs", err);
  }
);

prevForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!hasMinRole("TECHNICIEN")) return;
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

// 3. Demandes d'intervention
onSnapshot(
  demandesRef,
  (snapshot) => {
    demandesCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!hasMinRole("TECHNICIEN")) return;
    demandeList.innerHTML = "";
    demandeCount.textContent = demandesCache.length;

    demandesCache.forEach((dem) => {
      const li = document.createElement("li");
      li.className = "item";
      li.innerHTML = `
        <div>
          <strong>${escapeHtml(dem.equipementLabel || "Équipement")}</strong> — ${escapeHtml(dem.descriptionPanne)}
          <div class="item-meta">Demandeur : ${escapeHtml(dem.demandeur)} | Statut : ${escapeHtml(dem.statut)}</div>
          ${
            dem.statut === "NOUVELLE"
              ? `<div class="actions-row"><button type="button" class="btn-secondary" data-create-ot="${escapeHtml(dem.id)}">Créer un OT curatif</button></div>`
              : ""
          }
        </div>
        <span class="badge alerte">${escapeHtml(dem.priorite)}</span>
      `;
      demandeList.appendChild(li);
    });

    demandeList.querySelectorAll("[data-create-ot]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const dem = demandesCache.find((d) => d.id === btn.dataset.createOt);
        if (!dem) return;

        const defaultTech =
          currentUserProfile?.role === "TECHNICIEN"
            ? currentUserProfile.nom
            : techniciensCache[0]?.nom || "Technicien biomédical";
        const technicien =
          prompt("Technicien biomédical assigné à cette intervention :", defaultTech) ||
          "Non assigné";

        await addDoc(otRef, {
          numeroOT: "OT-CUR-" + Date.now().toString().slice(-4),
          type: "CURATIF",
          statut: "EN_COURS",
          equipementId: dem.equipementId,
          equipementLabel: dem.equipementLabel,
          titre: dem.descriptionPanne,
          technicien: technicien.trim(),
          compteRendu: "",
          pieces: [],
          coutMainOeuvre: 0,
          taches: [],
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

    renderFicheEquipement();
  },
  (err) => {
    logSnapshotError("demandesIntervention", err);
  }
);

demandeForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!hasMinRole("TECHNICIEN")) return;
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
    creeParUid: currentUserProfile?.uid || "",
    creeParRole: currentUserProfile?.role || "TECHNICIEN",
    dateCreation: new Date().toISOString()
  });
  demandeForm.reset();
});

// 4. Ordres de travail
onSnapshot(
  otRef,
  (snapshot) => {
    otsCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    updateDashboardKpis();
    renderFinanceSection();
    if (!hasMinRole("TECHNICIEN")) return;
    otList.innerHTML = "";
    otCount.textContent = otsCache.length;

    otsCache.forEach((ot) => {
      const estCloture = ot.statut === "CLOTURE";
      const taches = Array.isArray(ot.taches) ? ot.taches : [];
      const nbRealisees = taches.filter((t) => t.realisee).length;
      const { coutTotal } = computeOtCosts(ot);

      const tachesHtml = taches
        .map(
          (t) => `
          <div class="task-row">
            <label class="task-label">
              <input type="checkbox" data-toggle-task="${escapeHtml(ot.id)}::${escapeHtml(t.id)}" ${t.realisee ? "checked" : ""} ${estCloture ? "disabled" : ""} />
              <span class="${t.realisee ? "task-done" : ""}">${escapeHtml(t.libelle)}</span>
            </label>
            ${
              !estCloture
                ? `<button type="button" class="btn-small btn-danger-soft" data-del-task="${escapeHtml(ot.id)}::${escapeHtml(t.id)}">Suppr.</button>`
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
            <strong>${escapeHtml(ot.numeroOT)}</strong> (${escapeHtml(ot.type)}) — ${escapeHtml(ot.equipementLabel || "")}
            <div class="item-meta">Objet : ${escapeHtml(ot.titre)} | Technicien : ${escapeHtml(ot.technicien || "Non assigné")} | Checklist : ${nbRealisees}/${taches.length} | Coût : <strong>${escapeHtml(formatMoney(coutTotal))}</strong></div>
            ${ot.compteRendu ? `<div class="item-meta">Compte rendu : ${escapeHtml(ot.compteRendu)}</div>` : ""}
          </div>
          <span class="badge ${estCloture ? "ok" : ""}">${escapeHtml(ot.statut)}</span>
        </div>

        <div class="task-box">
          <div class="item-meta"><strong>Tâches de maintenance :</strong></div>
          ${tachesHtml || `<div class="item-meta">Aucune tâche ajoutée pour l'instant.</div>`}
          ${
            !estCloture
              ? `
            <form class="task-add-form" data-add-task-form="${escapeHtml(ot.id)}">
              <input type="text" placeholder="Ex. Tester sécurité électrique / capteurs..." required />
              <button type="submit" class="btn-secondary btn-small">+ Tâche</button>
            </form>
          `
              : ""
          }
        </div>

        <div class="actions-row">
          <button type="button" class="btn-secondary btn-small" data-open-report="${escapeHtml(ot.id)}">Rapport / Export</button>
          <button type="button" class="btn-secondary btn-small" data-goto-finance="${escapeHtml(ot.id)}">Gérer les coûts</button>
          ${
            !estCloture
              ? `<button type="button" class="btn-secondary btn-small" data-cloturer="${escapeHtml(ot.id)}">Clôturer l'OT</button>`
              : ""
          }
        </div>
      `;
      otList.appendChild(li);
    });

    otList.querySelectorAll("[data-open-report]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openReportModal(btn.dataset.openReport);
      });
    });

    otList.querySelectorAll("[data-goto-finance]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const otId = btn.dataset.gotoFinance;
        const finTab = document.querySelector('.tab-btn[data-tab="finance"]');
        if (finTab) finTab.click();
        if (finOtSelect) finOtSelect.value = otId;
        if (finMoOtSelect) finMoOtSelect.value = otId;
      });
    });

    otList.querySelectorAll("[data-add-task-form]").forEach((tForm) => {
      tForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const otId = tForm.dataset.addTaskForm;
        const input = tForm.querySelector("input");
        const libelle = input.value.trim();
        if (!libelle) return;

        const ot = otsCache.find((o) => o.id === otId);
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

    otList.querySelectorAll("[data-toggle-task]").forEach((chk) => {
      chk.addEventListener("change", async () => {
        const [otId, tacheId] = chk.dataset.toggleTask.split("::");
        const ot = otsCache.find((o) => o.id === otId);
        if (!ot || !Array.isArray(ot.taches)) return;

        const majTaches = ot.taches.map((t) =>
          t.id === tacheId ? { ...t, realisee: chk.checked } : t
        );

        await updateDoc(doc(db, "ordresTravail", otId), { taches: majTaches });
      });
    });

    otList.querySelectorAll("[data-del-task]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const [otId, tacheId] = btn.dataset.delTask.split("::");
        const ot = otsCache.find((o) => o.id === otId);
        if (!ot || !Array.isArray(ot.taches)) return;

        const majTaches = ot.taches.filter((t) => t.id !== tacheId);
        await updateDoc(doc(db, "ordresTravail", otId), { taches: majTaches });
      });
    });

    otList.querySelectorAll("[data-cloturer]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ot = otsCache.find((o) => o.id === btn.dataset.cloturer);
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
          const autresCuratifsOuverts = otsCache.filter(
            (autre) =>
              autre.id !== ot.id &&
              autre.equipementId === ot.equipementId &&
              autre.type === "CURATIF" &&
              autre.statut !== "CLOTURE"
          );

          if (autresCuratifsOuverts.length === 0) {
            await updateDoc(doc(db, "equipements", ot.equipementId), {
              statut: "OPERATIONNEL"
            });
          }
        }
      });
    });

    renderFicheEquipement();
  },
  (err) => {
    logSnapshotError("ordresTravail", err);
  }
);

// 5. Administration : Techniciens biomédicaux
function renderTechniciens() {
  if (!hasMinRole("ING_BIOMED") || !techList) return;
  techCount.textContent = techniciensCache.length;
  techList.innerHTML = "";

  if (techniciensCache.length === 0) {
    techList.innerHTML = `<li class="item"><div class="item-meta">Aucun technicien enregistré.</div></li>`;
    return;
  }

  techniciensCache.forEach((tech) => {
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${escapeHtml(tech.nom)}</strong>
        <div class="item-meta">Spécialité : ${escapeHtml(tech.specialite)}${tech.email ? " | " + escapeHtml(tech.email) : ""}</div>
      </div>
      <button type="button" class="btn-small btn-danger-soft" data-del-tech="${escapeHtml(tech.id)}">Retirer</button>
    `;
    techList.appendChild(li);
  });

  techList.querySelectorAll("[data-del-tech]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await deleteDoc(doc(db, "techniciens", btn.dataset.delTech));
    });
  });
}

onSnapshot(
  techniciensRef,
  (snapshot) => {
    techniciensCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderTechniciens();
  },
  (err) => {
    logSnapshotError("techniciens", err);
  }
);

techForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!hasMinRole("ING_BIOMED")) return;
  await addDoc(techniciensRef, {
    nom: document.getElementById("tech-nom").value.trim(),
    specialite: document.getElementById("tech-specialite").value.trim()
  });
  techForm.reset();
});

// 6. Administration : Services hospitaliers
function renderServicesAdmin() {
  updateServiceFilterOptions(equipementsCache);
  if (!hasMinRole("ING_BIOMED") || !serviceAdminList) return;
  serviceAdminCount.textContent = servicesAdminCache.length;
  serviceAdminList.innerHTML = "";

  if (servicesAdminCache.length === 0) {
    serviceAdminList.innerHTML = `<li class="item"><div class="item-meta">Aucun service administratif enregistré.</div></li>`;
    return;
  }

  servicesAdminCache.forEach((srv) => {
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${escapeHtml(srv.nom)}</strong>
        <div class="item-meta">Responsable : ${escapeHtml(srv.responsable || "Non précisé")}</div>
      </div>
      <button type="button" class="btn-small btn-danger-soft" data-del-srv="${escapeHtml(srv.id)}">Retirer</button>
    `;
    serviceAdminList.appendChild(li);
  });

  serviceAdminList.querySelectorAll("[data-del-srv]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await deleteDoc(doc(db, "servicesHospitaliers", btn.dataset.delSrv));
    });
  });
}

onSnapshot(
  servicesAdminRef,
  (snapshot) => {
    servicesAdminCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderServicesAdmin();
  },
  (err) => {
    logSnapshotError("servicesHospitaliers", err);
  }
);

serviceAdminForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!hasMinRole("ING_BIOMED")) return;
  await addDoc(servicesAdminRef, {
    nom: document.getElementById("admin-service-nom").value.trim(),
    responsable: document.getElementById("admin-service-responsable").value.trim()
  });
  serviceAdminForm.reset();
});

// 7. Administration : Liste des comptes utilisateurs enregistrés
function renderUtilisateursAdmin() {
  if (!hasMinRole("ING_BIOMED") || !usersAdminList) return;
  usersAdminCount.textContent = utilisateursCache.length;
  usersAdminList.innerHTML = "";

  if (utilisateursCache.length === 0) {
    usersAdminList.innerHTML = `<li class="item"><div class="item-meta">Aucun compte utilisateur enregistré.</div></li>`;
    return;
  }

  utilisateursCache.forEach((u) => {
    const infoLigne =
      u.role === "TECHNICIEN"
        ? `Spécialité : ${escapeHtml(u.specialite || "—")}`
        : u.role === "SOIGNANT"
          ? `Service : ${escapeHtml(u.service || "—")}`
          : "";

    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${escapeHtml(u.nom)}</strong> — ${escapeHtml(u.email || "")}
        ${infoLigne ? `<div class="item-meta">${infoLigne}</div>` : ""}
      </div>
      <span class="badge">${escapeHtml(ROLE_LABELS[u.role] || u.role)}</span>
    `;
    usersAdminList.appendChild(li);
  });
}

onSnapshot(
  utilisateursRef,
  (snapshot) => {
    utilisateursCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderUtilisateursAdmin();
  },
  (err) => {
    logSnapshotError("utilisateurs", err);
  }
);

// Initialisation
applySessionUI();

// Service Worker PWA
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch((err) => console.error("Erreur Service Worker :", err));
  });
}