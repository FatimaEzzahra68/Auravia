import {
  collection,
  addDoc,
  updateDoc,
  doc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase-config.js";

const equipementsRef = collection(db, "equipements");
const preventifsRef = collection(db, "plansPreventifs");
const demandesRef = collection(db, "demandesIntervention");
const otRef = collection(db, "ordresTravail");

let equipementsCache = [];
let plansCache = [];
let demandesCache = [];
let otsCache = [];
let equipementSelectionneId = null;
let editionFicheOuverte = false;
let filtreStatut = "TOUS";
let filtreService = "TOUS";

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

function buildReportText(ot, eq) {
  const taches = Array.isArray(ot.taches) ? ot.taches : [];
  const lignesTaches =
    taches.length === 0
      ? ["  - Aucune tâche enregistrée"]
      : taches.map((t) => `  - [${t.realisee ? "X" : " "}] ${t.libelle}`);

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
    "--- COMPTE RENDU D'INTERVENTION ---",
    ot.compteRendu || "Aucun compte rendu saisi pour le moment.",
    "=========================================="
  ].join("\n");
}

function openReportModal(otId) {
  const ot = otsCache.find((o) => o.id === otId);
  if (!ot) return;

  const eq = equipementsCache.find((e) => e.id === ot.equipementId) || null;
  const taches = Array.isArray(ot.taches) ? ot.taches : [];
  const nbRealisees = taches.filter((t) => t.realisee).length;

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
        <div class="report-box"><strong>Dates</strong><br>Créé : ${escapeHtml(formatDateFr(ot.dateCreation))}<br>Clôturé : ${escapeHtml(ot.dateCloture ? formatDateFr(ot.dateCloture) : "En cours")}</div>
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
const ficheCard = document.getElementById("fiche-equipement-card");
const prevEqSelect = document.getElementById("prev-equipement");
const demandeEqSelect = document.getElementById("demande-equipement");
const filterServiceSelect = document.getElementById("filter-service");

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
  if (!filterServiceSelect) return;
  const services = [...new Set(items.map((eq) => eq.serviceNom).filter(Boolean))];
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

  prevEqSelect.innerHTML = optionsHtml;
  demandeEqSelect.innerHTML = optionsHtml;
}

function renderFicheEquipement() {
  if (!ficheCard) return;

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
      <div class="detail-box"><strong>Criticité</strong><br>${escapeHtml(eq.criticite)}</div>
      <div class="detail-box"><strong>ID Firestore</strong><br><span class="item-meta">${escapeHtml(eq.id)}</span></div>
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
                return `<li class="item"><div><strong>${escapeHtml(o.numeroOT)}</strong> (${escapeHtml(o.type)}) — ${escapeHtml(o.titre)}<div class="item-meta">Statut : ${escapeHtml(o.statut)} | Technicien : ${escapeHtml(o.technicien || "Non assigné")} | Checklist : ${nbOk}/${nbTaches}</div></div></li>`;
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
      await updateDoc(doc(db, "equipements", eq.id), {
        serviceNom: document.getElementById("edit-service").value.trim(),
        numeroSerie: document.getElementById("edit-serie").value.trim(),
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

// 1. Équipements
onSnapshot(
  equipementsRef,
  (snapshot) => {
    equipementsCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderEquipements(equipementsCache);
    statusMsg.textContent = `Connecté à Firestore (${equipementsCache.length} équipement(s))`;
  },
  (err) => {
    logSnapshotError("equipements", err);
  }
);

eqForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  await addDoc(equipementsRef, {
    codeInventaire: document.getElementById("code-inventaire").value.trim(),
    designation: document.getElementById("designation").value.trim(),
    marqueModele: document.getElementById("marque-modele").value.trim(),
    numeroSerie: document.getElementById("numero-serie").value.trim(),
    dateMiseEnService: document.getElementById("date-mise-service").value,
    serviceNom: document.getElementById("service-nom").value.trim(),
    criticite: document.getElementById("criticite").value,
    statut: "OPERATIONNEL",
    dateCreation: new Date().toISOString()
  });
  eqForm.reset();
});

// 2. Plans préventifs -> génération OT préventif avec checklist standard pré-remplie
onSnapshot(
  preventifsRef,
  (snapshot) => {
    plansCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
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

        const technicien =
          prompt("Technicien biomédical assigné à cet OT préventif :", "Technicien biomédical") ||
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

// 3. Demandes d'intervention -> création d'un OT curatif avec technicien assigné
onSnapshot(
  demandesRef,
  (snapshot) => {
    demandesCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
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

        const technicien =
          prompt("Technicien biomédical assigné à cette intervention :", "Technicien biomédical") ||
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

// 4. Ordres de travail -> checklist TacheMaintenance, rapport, clôture et remise opérationnelle sécurisée
onSnapshot(
  otRef,
  (snapshot) => {
    otsCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    otList.innerHTML = "";
    otCount.textContent = otsCache.length;
    updateDashboardKpis();

    otsCache.forEach((ot) => {
      const estCloture = ot.statut === "CLOTURE";
      const taches = Array.isArray(ot.taches) ? ot.taches : [];
      const nbRealisees = taches.filter((t) => t.realisee).length;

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
            <div class="item-meta">Objet : ${escapeHtml(ot.titre)} | Technicien : ${escapeHtml(ot.technicien || "Non assigné")} | Checklist : ${nbRealisees}/${taches.length}</div>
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

// Service Worker PWA
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch((err) => console.error("Erreur Service Worker :", err));
  });
}