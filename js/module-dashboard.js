// ============================================================
// MODULE : DASHBOARD — Tableau de bord avec alertes Tournée
// ============================================================

const Dashboard = {

  render() {
    // ---- Solde comptable ----
    if (typeof Compta !== 'undefined' && Compta.getAll) {
      const list = Compta.getAll();
      const rec = list.filter(e => e.type === 'recette').reduce((s, e) => s + e.total, 0);
      const dep = list.filter(e => e.type === 'depense').reduce((s, e) => s + e.total, 0);
      const el = document.getElementById('dashSolde');
      if (el) el.textContent = (rec - dep).toFixed(2) + ' €';
    }

    // ---- Adhérents actifs ----
    if (typeof Adherents !== 'undefined' && Adherents.getAll) {
      const adhs = Adherents.getAll();
      const actifs = adhs.filter(a => Utils.statutAdherent(a.dateExpiration) !== 'expire').length;
      const el = document.getElementById('dashAdherents');
      if (el) el.textContent = actifs;
    }

    // ---- Interventions en cours/planifiées ----
    if (typeof Interventions !== 'undefined' && Interventions.getAll) {
      const inter = Interventions.getAll();
      const enCours = inter.filter(i => i.statut === 'planifiee').length;
      const el = document.getElementById('dashInterventions');
      if (el) el.textContent = enCours;
    }

    // ---- 🆕 Interventions AUJOURD'HUI ----
    if (typeof Tournee !== 'undefined') {
      const jour = Missions.getJour();
      const el = document.getElementById('dashTournee');
      if (el) el.textContent = jour.length;
      const elSub = document.getElementById('dashTourneeSub');
      if (elSub) {
        if (jour.length === 0) {
          elSub.textContent = 'Aucune prévue →';
        } else {
          const nbB = Missions._compterBenevoles(jour);
          elSub.textContent = `${nbB} bénévole${nbB > 1 ? 's' : ''} mobilisé${nbB > 1 ? 's' : ''} →`;
        }
      }
    }

    // ---- Frais à rembourser ----
    if (typeof Frais !== 'undefined' && Frais.getAll) {
      const list = Frais.getAll();
      const aRembourser = list.filter(f => !f.rembourse).reduce((s, f) => s + (f.montant || 0), 0);
      const el = document.getElementById('dashFrais');
      if (el) el.textContent = aRembourser.toFixed(2) + ' €';
    }

    // ---- Cotisations à valider ----
    if (typeof Cotisations !== 'undefined' && Cotisations.countEnAttente) {
      const nb = Cotisations.countEnAttente();
      const el = document.getElementById('dashCotisationsAttente');
      if (el) el.textContent = nb;
      const card = document.getElementById('dashCotisationsAttenteCard');
      if (card) {
        card.style.opacity = nb > 0 ? '1' : '0.5';
        card.style.cursor = nb > 0 ? 'pointer' : 'default';
      }
    }

    // ---- Bandeau consommables en attente ----
    this.renderConsoBandeau();

    // ---- Bandeau d'alerte global ----
    this.renderAlertes();
  },

  // ---------- Bandeau consommables en attente ----------
  renderConsoBandeau() {
    const container = document.getElementById('dashConsoBandeau');
    if (!container) return;

    if (typeof Frais === 'undefined' || !Frais.getAllConsommables || !Frais._flux) {
      container.innerHTML = '';
      return;
    }

    const consos = Frais.getAllConsommables();
    let nbRemb = 0;
    let totalRemb = 0;
    let nbEnc = 0;
    let totalEnc = 0;
    let nbAchat = 0;
    let totalAchat = 0;

    consos.forEach(c => {
      const flux = Frais._flux(c);
      flux.forEach(fl => {
        if (fl && fl.fait === false) {
          const m = parseFloat(fl.montant) || 0;
          if (fl.type === 'remb_benevole') {
            nbRemb += 1;
            totalRemb += m;
          } else if (fl.type === 'encaisser') {
            nbEnc += 1;
            totalEnc += m;
          } else if (fl.type === 'achat_asso') {
            nbAchat += 1;
            totalAchat += m;
          }
        }
      });
    });

    const parties = [];
    if (nbRemb > 0) {
      parties.push(nbRemb + ' achat' + (nbRemb > 1 ? 's' : '') + ' \u00e0 rembourser (' + totalRemb.toFixed(2) + ' \u20ac)');
    }
    if (nbEnc > 0) {
      parties.push(nbEnc + ' remboursement' + (nbEnc > 1 ? 's' : '') + ' \u00e0 encaisser (' + totalEnc.toFixed(2) + ' \u20ac)');
    }
    if (nbAchat > 0) {
      parties.push(nbAchat + ' achat' + (nbAchat > 1 ? 's' : '') + ' asso \u00e0 enregistrer (' + totalAchat.toFixed(2) + ' \u20ac)');
    }

    if (parties.length === 0) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML =
      '<div id="dashConsoBandeauCard" style="background:#fffbeb;border:1.5px solid #fcd34d;border-radius:12px;padding:12px 14px;margin-bottom:10px;display:flex;align-items:center;gap:12px;cursor:pointer;">' +
        '<span style="font-size:1.5rem;">\uD83E\uDDF0</span>' +
        '<div style="flex:1;font-size:.88rem;font-weight:600;color:#b45309;">' +
          Utils.escapeHtml(parties.join(' \u00b7 ')) +
        '</div>' +
        '<span style="font-size:.8rem;color:#b45309;font-weight:700;white-space:nowrap;">Consommables \u2192</span>' +
      '</div>';

    const card = document.getElementById('dashConsoBandeauCard');
    if (card) {
      card.addEventListener('click', () => {
        if (typeof Router !== 'undefined' && Router.mountIfNeeded) {
          Router.mountIfNeeded('frais');
        }
        if (typeof Router !== 'undefined' && Router.go) {
          Router.go('frais', { tab: 'consommables' });
        } else {
          window.location.hash = 'frais';
        }
        if (typeof Frais !== 'undefined' && Frais.setSousOnglet) {
          Frais.setSousOnglet('consommables');
        }
      });
    }
  },
  // ---------- Bandeau d'alerte ----------
  renderAlertes() {
    const container = document.getElementById('dashAlertes');
    if (!container) return;

    const alertes = [];

    // 🆕 Tournée : en retard
    if (typeof Tournee !== 'undefined') {
      const enRetard = Missions.getEnRetard();
      if (enRetard.length > 0) {
        alertes.push({
          icon: '⚠️',
          texte: `${enRetard.length} intervention${enRetard.length > 1 ? 's' : ''} en retard à traiter`,
          action: 'Voir les retards',
          view: 'missions',
          params: { tab: 'aujourdhui' },
          couleur: '#dc2626',
          bg: '#fef2f2',
          border: '#fecaca'
        });
      }
    }

    // 🆕 Tournée : interventions du jour
    if (typeof Tournee !== 'undefined') {
      const jour = Missions.getJour();
      if (jour.length > 0) {
        const nbB = Missions._compterBenevoles(jour);
        alertes.push({
          icon: '📅',
          texte: `${jour.length} intervention${jour.length > 1 ? 's' : ''} prévue${jour.length > 1 ? 's' : ''} aujourd'hui · ${nbB} bénévole${nbB > 1 ? 's' : ''}`,
          action: 'Voir les interventions',
          view: 'missions',
          params: { tab: 'aujourdhui' },
          couleur: '#2563eb',
          bg: '#eff6ff',
          border: '#bfdbfe'
        });
      }
    }

    // A valider (missions passees non terminees)
    if (typeof Missions !== 'undefined' && Missions.getAValider) {
      const aValider = Missions.getAValider();
      if (aValider.length > 0) {
        alertes.push({
          icon: '⏳',
          texte: aValider.length + ' mission' + (aValider.length > 1 ? 's' : '') + ' passee' + (aValider.length > 1 ? 's' : '') + ' a valider',
          action: 'Voir',
          view: 'missions',
          params: { tab: 'a_valider' },
          couleur: '#16a34a',
          bg: '#f0fdf4',
          border: '#86efac'
        });
      }
    }

    // Cotisations en attente
    if (typeof Cotisations !== 'undefined' && Cotisations.countEnAttente) {
      const nb = Cotisations.countEnAttente();
      if (nb > 0) {
        const total = Cotisations.getEnAttente().reduce((s, c) => s + (c.montant || 0), 0);
        alertes.push({
          icon: '⏳',
          texte: `${nb} cotisation${nb > 1 ? 's' : ''} en attente de validation (${total.toFixed(2)} €)`,
          action: 'Voir les cotisations',
          view: 'cotisations',
          params: null,
          couleur: '#f59e0b',
          bg: '#fffbeb',
          border: '#fcd34d'
        });
      }
    }

    // Bénévoles à mettre à jour
    if (typeof Adherents !== 'undefined' && Adherents.getAll) {
      const adhs = Adherents.getAll();
      const aMaj = adhs.filter(a => a.aMettreAJour);
      if (aMaj.length > 0) {
        alertes.push({
          icon: '📝',
          texte: `${aMaj.length} bénévole${aMaj.length > 1 ? 's' : ''} à mettre à jour`,
          action: 'Voir les fiches',
          view: 'adherents',
          params: { adhFilter: 'a_maj' },
          couleur: '#8b5cf6',
          bg: '#faf5ff',
          border: '#c4b5fd'
        });
      }
    }

    // Adhésions expirant bientôt (30 jours)
    if (typeof Adherents !== 'undefined' && Adherents.getAll) {
      const adhs = Adherents.getAll();
      const bientot = adhs.filter(a => {
        if (!a.dateExpiration) return false;
        const d = Utils.daysUntil(a.dateExpiration);
        return d !== null && d >= 0 && d <= 30;
      });
      if (bientot.length > 0) {
        alertes.push({
          icon: '📆',
          texte: `${bientot.length} adhésion${bientot.length > 1 ? 's' : ''} expire${bientot.length > 1 ? 'nt' : ''} dans les 30 jours`,
          action: 'Voir les adhérents',
          view: 'adherents',
          params: null,
          couleur: '#0ea5e9',
          bg: '#f0f9ff',
          border: '#bfdbfe'
        });
      }
    }

    // Frais à rembourser
    if (typeof Frais !== 'undefined' && Frais.getAll) {
      const list = Frais.getAll();
      const aRembourser = list.filter(f => !f.rembourse);
      if (aRembourser.length > 0) {
        const total = aRembourser.reduce((s, f) => s + (f.montant || 0), 0);
        alertes.push({
          icon: '🚗',
          texte: `${aRembourser.length} déplacement${aRembourser.length > 1 ? 's' : ''} à rembourser (${total.toFixed(2)} €)`,
          action: 'Voir les frais',
          view: 'frais',
          params: null,
          couleur: '#8b5cf6',
          bg: '#faf5ff',
          border: '#c4b5fd'
        });
      }
    }

    // Interventions urgentes non terminées
    if (typeof Interventions !== 'undefined' && Interventions.getAll) {
      const inter = Interventions.getAll();
      const urgentes = inter.filter(i => i.priorite === 'urgente' && i.statut !== 'terminee' && i.statut !== 'annulee');
      if (urgentes.length > 0) {
        alertes.push({
          icon: '🚨',
          texte: `${urgentes.length} intervention${urgentes.length > 1 ? 's' : ''} urgente${urgentes.length > 1 ? 's' : ''} en cours`,
          action: 'Voir les interventions',
          view: 'interventions',
          params: null,
          couleur: '#dc2626',
          bg: '#fef2f2',
          border: '#fecaca'
        });
      }
    }

    // Frais a creer (interventions terminees sans deplacement)
    if (typeof Interventions !== "undefined" && Interventions.getAll) {
      const sansFrais = Interventions.getAll().filter(i =>
        (i.statut === "terminee") && !Interventions.getFraisForIntervention(i.numero)
      );
      if (sansFrais.length > 0) {
        alertes.push({
          icon: "🚗",
          texte: sansFrais.length + " intervention" + (sansFrais.length > 1 ? "s" : "") + " terminee" + (sansFrais.length > 1 ? "s" : "") + " sans frais crees",
          action: "Voir",
          view: "interventions",
          params: { statut: "sans_frais" },
          couleur: "#ea580c",
          bg: "#fff7ed",
          border: "#fed7aa"
        });
      }
    }

    if (alertes.length === 0) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = alertes.map((a, i) => `
      <div class="dash-alerte" data-alerte-idx="${i}" style="background:${a.bg};border:1.5px solid ${a.border};border-radius:12px;padding:12px 14px;margin-bottom:10px;display:flex;align-items:center;gap:12px;cursor:pointer;">
        <span style="font-size:1.5rem;">${a.icon}</span>
        <div style="flex:1;font-size:.88rem;font-weight:600;color:${a.couleur};">
          ${a.texte}
        </div>
        <span style="font-size:.8rem;color:${a.couleur};font-weight:700;white-space:nowrap;">${a.action} →</span>
      </div>
    `).join('');

    container.querySelectorAll('.dash-alerte').forEach((el, i) => {
      el.addEventListener('click', () => {
        const a = alertes[i];
        Router.go(a.view, a.params);
      });
    });
  },

  getViewHTML() {
    return `
      <section class="view" id="view-dashboard">
        <div class="view-header"><h1>Tableau de bord</h1><p>Vue d'ensemble de l'association</p></div>

        <div id="dashConsoBandeau"></div>        <div id="dashAlertes"></div>

        <div class="stats-grid">
          <div class="stat-card" style="cursor:pointer;border-left:4px solid #2563eb;" onclick="Router.go('missions', { tab: 'aujourdhui' })" title="Voir les interventions du jour">
            <div class="stat-label">📅 Aujourd'hui</div>
            <div class="stat-value" id="dashTournee">—</div>
            <div class="stat-sub" id="dashTourneeSub">Interventions prévues →</div>
          </div>
          <div class="stat-card success" onclick="Router.go('comptabilite')" style="cursor:pointer;">
            <div class="stat-label">Solde actuel</div>
            <div class="stat-value" id="dashSolde">— €</div>
            <div class="stat-sub">Comptabilité →</div>
          </div>
          <div class="stat-card" onclick="Router.go('adherents')" style="cursor:pointer;">
            <div class="stat-label">Adhérents actifs</div>
            <div class="stat-value" id="dashAdherents">—</div>
            <div class="stat-sub">Annuaire →</div>
          </div>
          <div class="stat-card orange" onclick="Router.go('interventions')" style="cursor:pointer;">
            <div class="stat-label">Interventions</div>
            <div class="stat-value" id="dashInterventions">—</div>
            <div class="stat-sub">En cours / planifiées →</div>
          </div>
          <div class="stat-card purple" onclick="Router.go('frais')" style="cursor:pointer;">
            <div class="stat-label">Frais à rembourser</div>
            <div class="stat-value" id="dashFrais">— €</div>
            <div class="stat-sub">Bénévoles →</div>
          </div>
          <div class="stat-card warning" id="dashCotisationsAttenteCard" onclick="Router.go('cotisations')" style="cursor:pointer;">
            <div class="stat-label">Cotisations à valider</div>
            <div class="stat-value" id="dashCotisationsAttente">0</div>
            <div class="stat-sub">Paiements en attente →</div>
          </div>
        </div>

        <div class="card">
          <div class="card-placeholder">
            <div class="card-placeholder-icon">🧰</div>
            <h3>Bienvenue dans Gestion BricoBol</h3>
            <p>Utilisez le menu de gauche pour accéder aux différents modules.</p>
          </div>
        </div>
      </section>`;
  },

  getModalsHTML() { return ''; },

  onShow() { this.render(); }
};

Router.register({
  view: 'dashboard',
  title: 'Tableau de bord',
  icon: '🏠',
  section: "Vue d'ensemble",
  order: 1,
  getViewHTML: () => Dashboard.getViewHTML(),
  getModalsHTML: () => Dashboard.getModalsHTML(),
  onShow: (params) => Dashboard.onShow(params)
});
