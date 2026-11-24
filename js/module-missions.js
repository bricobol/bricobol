// ============================================================
// MODULE : MISSIONS — Planning + Validation
// ============================================================

const Missions = {

  currentTab: 'aujourdhui',

  getAll() {
    return (typeof Interventions !== 'undefined') ? Interventions.getAll() : [];
  },

  // ---------- Helpers date ----------

  _ajouterJours(iso, n) {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  },

  _estPassee(i) {
    if (!i.datePrevue) return false;
    const now = new Date();
    const aujourdhui = Utils.todayISO();
    if (i.datePrevue < aujourdhui) return true;
    if (i.datePrevue > aujourdhui) return false;
    // Même jour : vérifier l'heure
    if (!i.heurePrevue) return false;
    const [h, m] = i.heurePrevue.split(':').map(Number);
    const heurePrevue = new Date();
    heurePrevue.setHours(h, m, 0, 0);
    return heurePrevue < now;
  },

  // ---------- Filtres ----------

  getJour() {
    const today = Utils.todayISO();
    return this.getAll()
      .filter(i => i.statut === 'planifiee' && i.datePrevue === today)
      .sort((a, b) => (a.heurePrevue || '00:00').localeCompare(b.heurePrevue || '00:00'));
  },

  getEnRetard() {
    const today = Utils.todayISO();
    return this.getAll()
      .filter(i => i.statut === 'planifiee' && i.datePrevue && i.datePrevue < today)
      .sort((a, b) => (a.datePrevue || '').localeCompare(b.datePrevue || ''));
  },

  getSemaine() {
    const today = Utils.todayISO();
    const limite = this._ajouterJours(today, 6);
    return this.getAll()
      .filter(i => i.statut === 'planifiee' && i.datePrevue && i.datePrevue >= today && i.datePrevue <= limite)
      .sort((a, b) => {
        const da = (a.datePrevue || '') + ' ' + (a.heurePrevue || '00:00');
        const db = (b.datePrevue || '') + ' ' + (b.heurePrevue || '00:00');
        return da.localeCompare(db);
      });
  },

  getAValider() {
    return this.getAll()
      .filter(i => i.statut === 'planifiee' && this._estPassee(i))
      .sort((a, b) => {
        const da = (a.datePrevue || '') + ' ' + (a.heurePrevue || '00:00');
        const db = (b.datePrevue || '') + ' ' + (b.heurePrevue || '00:00');
        return da.localeCompare(db);
      });
  },

  getHistorique() {
    const limite = this._ajouterJours(Utils.todayISO(), -30);
    return this.getAll()
      .filter(i => i.statut === 'terminee' && i.datePrevue && i.datePrevue >= limite)
      .sort((a, b) => {
        const da = (a.datePrevue || '') + ' ' + (a.heurePrevue || '00:00');
        const db = (b.datePrevue || '') + ' ' + (b.heurePrevue || '00:00');
        return db.localeCompare(da); // Récent en haut
      });
  },

  _compterParTab() {
    return {
      aujourdhui: this.getJour().length + this.getEnRetard().length,
      semaine: this.getSemaine().length,
      a_valider: this.getAValider().length,
      historique: this.getHistorique().length
    };
  },

  setTab(tab) {
    this.currentTab = tab;
    this.render();
  },

  // ---------- Rendu ----------

  render() {
    const container = document.getElementById('missionsContainer');
    if (!container) return;

    const compteurs = this._compterParTab();

    const tabs = [
      { val: 'aujourdhui', label: '📅 Aujourd\'hui', count: compteurs.aujourdhui },
      { val: 'semaine',    label: '📋 À venir',      count: compteurs.semaine },
      { val: 'a_valider',  label: '⏳ À valider',    count: compteurs.a_valider },
      { val: 'historique', label: '📚 Historique',   count: compteurs.historique }
    ];

    let html = `
      <div class="param-tabs" style="margin-bottom:16px;">
        ${tabs.map(t => `
          <button type="button" class="param-tab ${this.currentTab === t.val ? 'active' : ''}" onclick="Missions.setTab('${t.val}')">
            ${t.label}
            <span style="background:rgba(255,255,255,.25);padding:1px 7px;border-radius:10px;font-size:.7rem;margin-left:6px;">${t.count}</span>
          </button>
        `).join('')}
      </div>
    `;

    let list = [];
    if (this.currentTab === 'aujourdhui') list = [...this.getEnRetard(), ...this.getJour()];
    else if (this.currentTab === 'semaine') list = this.getSemaine();
    else if (this.currentTab === 'a_valider') list = this.getAValider();
    else if (this.currentTab === 'historique') list = this.getHistorique();

    const defautTri = (this.currentTab === 'historique') ? 'recent' : 'ancien';
    list = Utils.trierListe(list, 'missions_' + this.currentTab, i => (i.datePrevue || '') + ' ' + (i.heurePrevue || '00:00'), defautTri);
    if (list.length > 1) {
      html += '<div style="display:flex;justify-content:flex-end;margin-bottom:10px;">' + Utils.triSelectHTML('missions_' + this.currentTab, 'Missions.render()', defautTri) + '</div>';
    }
    if (list.length === 0) {
      html += `
        <div class="card" style="text-align:center;padding:60px 24px;">
          <div style="font-size:3rem;margin-bottom:16px;">📋</div>
          <h3 style="font-size:1.1rem;font-weight:800;margin-bottom:8px;">Aucune mission dans cet onglet</h3>
          <p style="color:var(--text-light);font-size:.9rem;">Rien à afficher pour l'instant.</p>
        </div>
      `;
    } else {
      html += list.map(i => this._renderCarte(i)).join('');
    }

    container.innerHTML = html;
  },

  _renderCarte(i) {
    const st = (Interventions.STATUTS[i.statut] || { label: i.statut, badge: 'badge-neutral', color: '#64748b' });

    const num = Utils.escapeHtml(i.numero);
    const demandeur = Utils.escapeHtml(i.demandeur || '—');
    const type = Utils.escapeHtml(i.type || '—');

    let dateStr = '';
    if (i.datePrevue) {
      dateStr = `📅 ${Utils.formatDate(i.datePrevue)}`;
      if (i.heurePrevue) dateStr += ` · ⏰ ${Utils.escapeHtml(i.heurePrevue)}`;
    }

    const benevListe = (typeof Storage !== 'undefined' && Storage.getBenevoles) ? Storage.getBenevoles(i) : [];
    let benevStr = '<em style="color:var(--text-light);">Non assigné</em>';
    if (benevListe.length > 0) {
      benevStr = benevListe.map(b => `🤝 ${Utils.escapeHtml(b)}`).join(' · ');
    }

    const estPassee = this._estPassee(i);
    const estAValider = i.statut === 'planifiee' && estPassee;

    let extra = '';
    if (i.statut === 'terminee' && !this._aFrais(i)) {
      extra += `<div style="margin-top:6px;padding:6px 10px;background:#fff7ed;border:1px solid #fed7aa;border-radius:6px;font-size:.78rem;color:#ea580c;font-weight:700;">⚠️ Frais à créer</div>`;
    }
    if (i.remarqueBenevole) {
      extra += `<div style="font-size:.75rem;color:var(--text-light);margin-top:4px;font-style:italic;">📝 "${Utils.escapeHtml(i.remarqueBenevole.substring(0, 60))}${i.remarqueBenevole.length > 60 ? '…' : ''}"</div>`;
    }
    if (i.valideeLe) {
      extra += `<div style="font-size:.75rem;color:var(--success);margin-top:4px;font-weight:700;">✔️ Validée le : ${new Date(i.valideeLe).toLocaleDateString('fr-FR')}</div>`;
    }

    const _fraisI = (typeof Interventions !== 'undefined' && Interventions.getFraisForIntervention) ? Interventions.getFraisForIntervention(i.numero) : null;
    if (_fraisI && _fraisI.part > 0 && !_fraisI.incomplet) {
      extra += '<div style="margin-top:6px;padding:6px 10px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;font-size:.78rem;color:#1e40af;font-weight:700;">\uD83D\uDCB0 Frais : ' + _fraisI.part.toFixed(2) + ' \u20AC</div>';
    }

    // Boutons selon le statut/contexte
    let boutons = '';
    if (i.statut === 'planifiee' && estAValider) {
      boutons = `
        <button class="btn" style="padding:8px 14px;font-size:.82rem;background:#16a34a;flex:1;" onclick="Missions.openValiderModal(${i.id})">✔️ Valider</button>
      `;
    } else if (i.statut === 'demande') {
      boutons = `<button class="btn" style="padding:8px 14px;font-size:.82rem;background:#8b5cf6;flex:1;" onclick="Missions.openPlanifierModal(${i.id})">📅 Planifier</button>`;
    } else if (i.statut === 'planifiee') {
      boutons = `
        <button class="btn btn-success" style="padding:8px 14px;font-size:.82rem;flex:1;" onclick="Missions.openFaitModal(${i.id})">✅ Fait</button>
        <button class="btn" style="padding:8px 14px;font-size:.82rem;background:var(--accent);" onclick="Missions.openReporterModal(${i.id})">📅 Reporter</button>
      `;
    }

    return `
      <div class="adh-card" style="border-left-color:${st.color};margin-bottom:10px;">
        <div class="adh-card-info" style="flex:1;">
          <div class="adh-card-name" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="adh-card-numero">${num}</span>
            ${demandeur} — ${type}
            <span class="badge ${st.badge}" style="font-size:.65rem;">${st.label}</span>
          </div>
          <div class="adh-card-details">
            ${dateStr ? dateStr + '<br>' : ''}
            ${benevStr}
            ${extra}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
            ${boutons}
            <button class="btn" style="padding:8px 12px;font-size:.82rem;background:#f97316;" onclick="event.stopPropagation();Missions.openAssignerModal(${i.id})">👤 Assigner</button>
            <button class="btn" style="padding:8px 12px;font-size:.82rem;background:#0ea5e9;" onclick="event.stopPropagation();Missions.ouvrirCalculFrais(${i.id})" title="Calculer les frais">🚗</button>
            <button class="btn btn-ghost" style="padding:8px 12px;font-size:.82rem;" onclick="Missions.ouvrirDetail(${i.id})">👁️ Fiche</button>
          </div>
        </div>
      </div>
    `;
  },

  _aFrais(i) {
    if (i.sansFrais) return true;
    if (typeof Interventions !== 'undefined' && Interventions.getFraisForIntervention) {
      return !!Interventions.getFraisForIntervention(i.numero);
    }
    return false;
  },

  // ---------- Actions ----------

  nouvelleIntervention() {
    BricoBol.ensureModuleMounted('interventions');
    if (typeof Interventions !== 'undefined') Interventions.openForm();
  },

  ouvrirDetail(id) {
    BricoBol.ensureModuleMounted('interventions');
    if (typeof Interventions !== 'undefined') setTimeout(() => Interventions.openDetail(id), 250);
  },

  ouvrirCalculFrais(idOptionnel) {
    if (typeof Tournee === 'undefined') { alert('Module Tournée indisponible.'); return; }
    if (!document.getElementById('tourneeFraisModal') && Tournee.getModalsHTML) {
      const html = Tournee.getModalsHTML();
      if (html) document.getElementById('modalsContainer').insertAdjacentHTML('beforeend', html);
    }
    Tournee.ouvrirCalculFrais(idOptionnel);
  },

  // ---------- Modale FAIT (marquer terminée) ----------

  getListeConsommables() {
    let p = null;
    if (typeof Parametres !== 'undefined' && Parametres.getParam) {
      p = Parametres.getParam();
    } else if (typeof Storage !== 'undefined' && Storage.getParametres) {
      p = Storage.getParametres();
    }
    if (p && p.consommables) {
      if (typeof Parametres !== 'undefined' && Parametres._normaliserConsommables) {
        return Parametres._normaliserConsommables(p.consommables);
      }
      return p.consommables;
    }
    return (typeof Parametres !== 'undefined' && Parametres.CONSOMMABLES_DEFAUT) ? Parametres.CONSOMMABLES_DEFAUT : [];
  },

  _consommablesTemp: [],
  _benevoleDefautFait: '',

  _normaliserLigneConso(c) {
    const r = Object.assign({}, c);
    const q = parseFloat(r.quantite);
    r.quantite = (q > 0) ? q : 1;
    r.prixUnit = parseFloat(r.prixUnit) || 0;
    r.montant = Math.round((parseFloat(r.montant) || 0) * 100) / 100;
    if (!r.source) r.source = (r.payeur === 'asso') ? 'stock' : 'benevole';
    if (!r.refacMode) r.refacMode = (r.payeur === 'asso') ? 'reference' : 'non';
    if (r.source === 'beneficiaire') { r.montant = 0; r.refacMode = 'non'; }
    if (r.refacMode === 'reference') r.refacMontant = r.montant;
    else if (r.refacMode === 'non') r.refacMontant = 0;
    else r.refacMontant = Math.round((parseFloat(r.refacMontant) || 0) * 100) / 100;
    r.payeur = (r.source === 'benevole') ? 'benevole' : 'asso';
    return r;
  },

  _barreForfaitHTML() {
    const p = (typeof Parametres !== 'undefined' && Parametres.getParam) ? Parametres.getParam() : null;
    const f = p && p.forfaitFournitures;
    if (!f || f.actif === false) return '';
    let h = '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;padding:6px 8px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;">';
    h += '<span style="font-size:.78rem;color:#1e40af;font-weight:700;">\uD83D\uDCE6 ' + Utils.escapeHtml(f.label || 'Petites fournitures') + ' :</span>';
    (f.boutons || [1, 2, 5]).forEach(m => {
      h += '<button type="button" onclick="Missions.ajouterForfait(' + m + ')" style="padding:3px 10px;font-size:.78rem;border:1px solid #93c5fd;background:#fff;color:#1d4ed8;border-radius:12px;cursor:pointer;font-weight:700;">' + String(m).replace('.', ',') + ' \u20AC</button>';
    });
    h += '</div>';
    return h;
  },

  _ligneConsommableHTML(c, idx, categories) {
    const esc = (s) => Utils.escapeHtml(String(s === undefined || s === null ? '' : s));
    const cell = 'padding:6px;font-size:.82rem;border:1px solid var(--border);border-radius:6px;background:#fff;';
    const LIBRE = '\u270F\uFE0F Montant libre / Autre article';
    let opts = '<option value="">-- Choisir un article ou montant libre --</option>';
    categories.forEach(cat => {
      opts += '<optgroup label="' + esc((cat.icon ? cat.icon + ' ' : '') + cat.label) + '">';
      (cat.items || []).forEach(it => {
        const val = cat.label + ' > ' + it.label;
        const prixStr = (it.prix && it.prix > 0) ? ' (' + Number(it.prix).toFixed(2) + ' \u20AC)' : '';
        const sel = (c.typeChoisi === val || (c.categorie === cat.label && c.nom === it.label)) ? ' selected' : '';
        opts += '<option value="' + esc(val) + '"' + sel + '>' + esc(it.label + prixStr) + '</option>';
      });
      opts += '</optgroup>';
    });
    opts += '<option value="' + LIBRE + '"' + (c.typeChoisi === LIBRE ? ' selected' : '') + '>' + LIBRE + '</option>';

    const mkSelect = (champ, valeurs, courant) => {
      let s = '<select onchange="Missions.majLigneConsommable(' + idx + ', \'' + champ + '\', this.value)" style="' + cell + 'width:100%;">';
      valeurs.forEach(v => { s += '<option value="' + v[0] + '"' + (courant === v[0] ? ' selected' : '') + '>' + v[1] + '</option>'; });
      return s + '</select>';
    };
    const sources = [
      ['stock', '\uD83D\uDCE6 Stock de l\u2019association'],
      ['achat_asso', '\uD83C\uDFE2 Achat de l\u2019association'],
      ['benevole', '\uD83E\uDD1D Avanc\u00E9 par un b\u00E9n\u00E9vole (\u00E0 rembourser)']
    ];
    const modes = [
      ['reference', 'Refacturer : prix de r\u00E9f\u00E9rence'],
      ['libre', 'Refacturer : montant libre'],
      ['non', 'Non refactur\u00E9']
    ];

    let h = '<div style="background:#fff;border:1px solid var(--border);border-radius:8px;padding:8px 10px;margin-bottom:8px;box-shadow:0 1px 3px rgba(0,0,0,0.03);">';
    h += '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">';
    h += '<select onchange="Missions.choisirTypeConsommable(' + idx + ', this.value)" style="flex:1;' + cell + '">' + opts + '</select>';
    h += '<button type="button" onclick="Missions.supprimerLigneConsommable(' + idx + ')" title="Supprimer" style="background:none;border:none;color:#dc2626;font-size:1.1rem;cursor:pointer;padding:0 4px;">\u2715</button>';
    h += '</div>';
    h += '<div style="display:grid;grid-template-columns:2fr 0.7fr 1fr;gap:6px;margin-bottom:6px;">';
    h += '<input type="text" placeholder="Article / Description" value="' + esc(c.nom) + '" oninput="Missions.majLigneConsommable(' + idx + ', \'nom\', this.value)" style="' + cell + '">';
    h += '<input type="number" step="1" min="1" title="Quantit\u00E9" value="' + esc(c.quantite) + '" onchange="Missions.majLigneConsommable(' + idx + ', \'quantite\', this.value)" style="' + cell + '">';
    h += '<input type="number" step="0.01" min="0" placeholder="Montant \u20AC" value="' + esc(c.montant) + '" onchange="Missions.majLigneConsommable(' + idx + ', \'montant\', this.value)" style="' + cell + 'font-weight:700;color:#2563eb;"' + (c.source === 'beneficiaire' ? ' disabled' : '') + '>';
    h += '</div>';
    h += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px;">';
    h += '<input type="text" placeholder="Fournisseur (facultatif)" value="' + esc(c.fournisseur) + '" oninput="Missions.majLigneConsommable(' + idx + ', \'fournisseur\', this.value)" style="' + cell + '">';
    h += mkSelect('source', sources, c.source);
    h += '</div>';
    if (c.source !== 'beneficiaire') {
      h += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">';
      h += mkSelect('refacMode', modes, c.refacMode);
      h += '<input type="number" step="0.01" min="0" placeholder="\u00C0 refacturer \u20AC" value="' + esc(c.refacMontant) + '" onchange="Missions.majLigneConsommable(' + idx + ', \'refacMontant\', this.value)" style="' + cell + '"' + (c.refacMode === 'libre' ? '' : ' disabled') + '>';
      h += '</div>';
    }
    h += '</div>';
    return h;
  },

  _renderConsommablesFait() {
    const ctx = this._consCtx || 'Fait';
    const container = document.getElementById('missions' + ctx + 'ConsommablesList');
    if (!container) return;
    this._consommablesTemp = (this._consommablesTemp || []).map(c => this._normaliserLigneConso(c));
    const categories = this.getListeConsommables();
    let html = this._barreForfaitHTML();
    if (this._consommablesTemp.length === 0) {
      html += '<div style="font-size:.8rem;color:var(--text-light);font-style:italic;padding:4px 0;">Aucun consommable pour cette mission.</div>';
    }
    this._consommablesTemp.forEach((c, idx) => { html += this._ligneConsommableHTML(c, idx, categories); });
    container.innerHTML = html;
    this._majTotalConsommables();
  },

  _majTotalConsommables() {
    const ctx = this._consCtx || 'Fait';
    const list = this._consommablesTemp || [];
    const cout = list.reduce((s, c) => s + (parseFloat(c.montant) || 0), 0);
    const refac = list.reduce((s, c) => s + (parseFloat(c.refacMontant) || 0), 0);
    const div = document.getElementById('missions' + ctx + 'ConsommablesTotalDiv');
    const el = document.getElementById('missions' + ctx + 'ConsommablesTotal');
    if (el) el.textContent = 'Co\u00FBt ' + cout.toFixed(2).replace('.', ',') + ' \u20AC \u00B7 \u00E0 refacturer ' + refac.toFixed(2).replace('.', ',') + ' \u20AC';
    if (div) div.style.display = list.length > 0 ? 'flex' : 'none';
  },

  ajouterLigneConsommable(type = '') {
    if (!Array.isArray(this._consommablesTemp)) this._consommablesTemp = [];
    this._consommablesTemp.push({
      id: Date.now() + Math.random(),
      typeChoisi: type,
      categorie: '',
      nom: '',
      quantite: 1,
      prixUnit: 0,
      montant: 0,
      fournisseur: '',
      source: 'stock',
      refacMode: 'libre',
      refacMontant: 0,
      benevoleNom: this._benevoleDefautFait || '',
      rembourse: false,
      dateRemboursement: '',
      modeRemboursement: '',
      comptaPiece: ''
    });
    this._renderConsommablesFait();
  },

  ajouterForfait(montant) {
    if (!Array.isArray(this._consommablesTemp)) this._consommablesTemp = [];
    const p = (typeof Parametres !== 'undefined' && Parametres.getParam) ? Parametres.getParam() : null;
    const f = (p && p.forfaitFournitures) ? p.forfaitFournitures : {};
    const m = Math.round((parseFloat(montant) || 0) * 100) / 100;
    this._consommablesTemp.push({
      id: Date.now() + Math.random(),
      typeChoisi: '',
      categorie: 'Forfait',
      nom: f.label || 'Petites fournitures (quincaillerie)',
      quantite: 1,
      prixUnit: 0,
      montant: m,
      fournisseur: '',
      source: 'stock',
      refacMode: 'reference',
      refacMontant: m,
      benevoleNom: this._benevoleDefautFait || '',
      rembourse: false,
      dateRemboursement: '',
      modeRemboursement: '',
      comptaPiece: ''
    });
    this._renderConsommablesFait();
  },

  choisirTypeConsommable(index, val) {
    const c = this._consommablesTemp && this._consommablesTemp[index];
    if (!c) return;
    c.typeChoisi = val;
    if (val && val.includes(' > ')) {
      const parts = val.split(' > ');
      const catNom = parts[0].trim();
      const articleNom = parts.slice(1).join(' > ').trim();
      c.categorie = catNom;
      c.nom = articleNom;
      const catObj = this.getListeConsommables().find(x => x.label === catNom);
      const itemObj = (catObj && Array.isArray(catObj.items)) ? catObj.items.find(it => it.label === articleNom) : null;
      if (itemObj) {
        c.prixUnit = parseFloat(itemObj.prix) || 0;
        if (c.prixUnit > 0) c.montant = Math.round(c.prixUnit * (parseFloat(c.quantite) || 1) * 100) / 100;
        c.refacMode = itemObj.refac || (c.prixUnit > 0 ? 'reference' : 'libre');
      }
    } else if (val && (val.includes('Autre') || val.includes('libre'))) {
      c.categorie = 'Autre';
      c.prixUnit = 0;
    } else if (val) {
      c.nom = val;
    }
    this._consommablesTemp[index] = this._normaliserLigneConso(c);
    this._renderConsommablesFait();
  },

  majLigneConsommable(index, champ, val) {
    const c = this._consommablesTemp && this._consommablesTemp[index];
    if (!c) return;
    if (champ === 'quantite') {
      c.quantite = Math.max(1, parseFloat(val) || 1);
      if (parseFloat(c.prixUnit) > 0) c.montant = Math.round(c.prixUnit * c.quantite * 100) / 100;
      this._consommablesTemp[index] = this._normaliserLigneConso(c);
      this._renderConsommablesFait();
    } else if (champ === 'montant' || champ === 'refacMontant') {
      c[champ] = Math.max(0, parseFloat(val) || 0);
      this._consommablesTemp[index] = this._normaliserLigneConso(c);
      this._renderConsommablesFait();
    } else if (champ === 'source' || champ === 'refacMode') {
      c[champ] = val;
      this._consommablesTemp[index] = this._normaliserLigneConso(c);
      this._renderConsommablesFait();
    } else {
      c[champ] = val;
    }
  },

  _consommablesPourSauvegarde() {
    return (this._consommablesTemp || [])
      .map(c => this._normaliserLigneConso(c))
      .filter(c => c.montant > 0 || (c.nom && String(c.nom).trim()))
      .map(c => {
        const r = Object.assign({}, c);
        r.nom = String(r.nom || '').trim() || (r.typeChoisi || 'Consommable');
        r.fournisseur = String(r.fournisseur || '').trim();
        r.benevoleNom = (r.source === 'benevole') ? (r.benevoleNom || this._benevoleDefautFait || '') : '';
        return r;
      });
  },

  supprimerLigneConsommable(index) {
    if (!this._consommablesTemp) return;
    this._consommablesTemp.splice(index, 1);
    this._renderConsommablesFait();
  },

  openFaitModal(id) {
    const i = this.getAll().find(x => String(x.id) === String(id));
    if (!i) return;
    document.getElementById('missionsFaitId').value = id;
    document.getElementById('missionsFaitTitre').textContent = i.numero + ' \u00b7 ' + i.demandeur;
    document.getElementById('missionsFaitDate').value = Utils.todayISO();
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    document.getElementById('missionsFaitHeureDebut').value = i.heurePrevue || (hh + ':' + mm);
    document.getElementById('missionsFaitHeureFin').value = '';
    document.getElementById('missionsFaitHeure').value = hh + ':' + mm;
    const donChk = document.getElementById('missionsFaitDonCheck');
    if (donChk) { donChk.checked = false; }
    const donMnt = document.getElementById('missionsFaitDonMontant');
    if (donMnt) { donMnt.value = ''; donMnt.style.display = 'none'; }
    document.getElementById('missionsFaitNote').value = '';

    // Initialisation des consommables
    const benevolesMission = (typeof Storage !== 'undefined' && Storage.getBenevoles) ? Storage.getBenevoles(i) : [];
    this._consCtx = 'Fait';
    this._benevoleDefautFait = benevolesMission.length > 0 ? benevolesMission[0] : (i.benevole || '');
    this._consommablesTemp = (Array.isArray(i.fraisConsommables) && i.fraisConsommables.length > 0)
      ? JSON.parse(JSON.stringify(i.fraisConsommables))
      : [];
    this._renderConsommablesFait();

    const selVeh = document.getElementById('missionsFaitVehicule');
    if (selVeh && typeof Storage !== 'undefined' && Storage.getAdherents) {
      const params = Storage.getParametres ? Storage.getParametres() : {};
      const defId = String(params.vehiculeDefautId || '');
      const benevoles = Storage.getAdherents().filter(a => a.type === 'B\u00e9n\u00e9vole' || (a.type === 'Adh\u00e9rent b\u00e9n\u00e9ficiaire' && a.aussiBenevole === true));
      const liste = benevoles.slice().sort((a, b) => {
        const na = ((a.nom || '') + ' ' + (a.prenom || '')).toLowerCase();
        const nb = ((b.nom || '') + ' ' + (b.prenom || '')).toLowerCase();
        return na.localeCompare(nb);
      });
      selVeh.innerHTML = '<option value="">-- Aucun --</option>' + liste.map(a => {
        const nom = ((a.prenom || '') + ' ' + (a.nom || '')).trim();
        const isSel = String(a.id) === defId ? ' selected' : '';
        return '<option value="' + Utils.escapeHtml(String(a.id)) + '"' + isSel + '>' + Utils.escapeHtml(nom) + '</option>';
      }).join('');
    }
    document.getElementById('missionsFaitModal').classList.add('active');
  },

  _peuplerVehicules(selId, i) {
    const sel = document.getElementById(selId);
    if (!sel || typeof Storage === 'undefined' || !Storage.getAdherents) return;
    const params = Storage.getParametres ? Storage.getParametres() : {};
    const defId = String((i && i.vehiculeProprietaireId) || params.vehiculeDefautId || '');
    const benevoles = Storage.getAdherents().filter(a => a.type === 'B\u00e9n\u00e9vole' || (a.type === 'Adh\u00e9rent b\u00e9n\u00e9ficiaire' && a.aussiBenevole === true));
    const liste = benevoles.slice().sort((a, b) => ((a.nom || '') + ' ' + (a.prenom || '')).toLowerCase().localeCompare(((b.nom || '') + ' ' + (b.prenom || '')).toLowerCase()));
    sel.innerHTML = '<option value="">-- Aucun --</option>' + liste.map(a => {
      const nom = ((a.prenom || '') + ' ' + (a.nom || '')).trim();
      const isSel = String(a.id) === defId ? ' selected' : '';
      return '<option value="' + Utils.escapeHtml(String(a.id)) + '"' + isSel + '>' + Utils.escapeHtml(nom) + '</option>';
    }).join('');
  },

  closeFaitModal() { document.getElementById('missionsFaitModal').classList.remove('active'); },

  confirmerFait(event) {
    event.preventDefault();
    const id = Number(document.getElementById('missionsFaitId').value);
    const dateRealisee = document.getElementById('missionsFaitDate').value;
    const heureDebut = document.getElementById('missionsFaitHeureDebut').value;
    const heureFin = document.getElementById('missionsFaitHeureFin').value;
    const heureRealisee = heureDebut || document.getElementById('missionsFaitHeure').value;
    const _enMin = (h) => { const p = String(h || '').split(':'); return p.length === 2 ? parseInt(p[0], 10) * 60 + parseInt(p[1], 10) : null; };
    const minutesDebut = _enMin(heureDebut);
    const minutesFin = _enMin(heureFin);
    if (minutesDebut !== null && minutesFin !== null && minutesFin <= minutesDebut) {
      alert('L\u2019heure de fin doit \u00EAtre apr\u00E8s l\u2019heure de d\u00E9but.');
      return;
    }
    const donChk = document.getElementById('missionsFaitDonCheck');
    const donCoche = !!(donChk && donChk.checked);
    const donMnt = document.getElementById('missionsFaitDonMontant');
    const montantDon = (donCoche && donMnt) ? parseFloat(donMnt.value) || 0 : 0;
    const selVeh = document.getElementById('missionsFaitVehicule');
    const vehId = selVeh ? selVeh.value : '';
    const vehNom = (selVeh && vehId && selVeh.selectedIndex >= 0) ? selVeh.options[selVeh.selectedIndex].text : '';
    const note = document.getElementById('missionsFaitNote').value.trim();

    const list = this.getAll();
    const idx = list.findIndex(x => String(x.id) === String(id));
    if (idx === -1) { alert('Intervention introuvable.'); return; }

    list[idx].statut = 'terminee';
    list[idx].dateRealisee = dateRealisee;
    if (heureRealisee) list[idx].heureRealisee = heureRealisee;
    if (minutesDebut !== null && minutesFin !== null) {
      const heures = Math.round(((minutesFin - minutesDebut) / 60) * 100) / 100;
      const noms = Storage.getBenevoles(list[idx]);
      list[idx].heuresBenevoles = (noms.length > 0 ? noms : ['']).map(nom => ({ nom: nom, debut: heureDebut, fin: heureFin, heures: heures }));
    }
    list[idx].vehiculeProprietaireId = vehId || '';
    list[idx].vehiculeProprietaireNom = vehNom || '';
    if (note) {
      list[idx].notes = (list[idx].notes || '') ? list[idx].notes + '\n' + note : note;
    }

    // Enregistrement des consommables sur l'intervention
    const consommables = this._consommablesPourSauvegarde();

    list[idx].fraisConsommables = consommables;

    let resDon = null;
    if (donCoche && montantDon > 0 && typeof Dons !== 'undefined' && Dons.enregistrerDonAutomatique) {
      resDon = Dons.enregistrerDonAutomatique({
        interventionId: id,
        interventionNumero: list[idx].numero,
        demandeur: list[idx].demandeur,
        montant: montantDon,
        date: dateRealisee || Utils.todayISO()
      });
    }

    Interventions.saveAll(list);
    this.closeFaitModal();
    this.render();
    if (typeof Frais !== 'undefined' && Frais.render) Frais.render();
    if (typeof Agenda !== 'undefined' && Agenda.render) Agenda.render();
    if (typeof Dashboard !== 'undefined' && Dashboard.render) Dashboard.render();
    BricoBol.updateStorageInfo();

    let msgSucces = '✅ Intervention terminée enregistrée.';
    if (resDon) {
      msgSucces += `\n\n🎁 Don de ${montantDon.toFixed(2)} € enregistré automatiquement (recette compta ${resDon.pieceNum}).`;
    }
    alert(msgSucces);
  },

  // ---------- Modale REPORTER ----------

  openReporterModal(id) {
    const i = this.getAll().find(x => String(x.id) === String(id));
    if (!i) return;
    document.getElementById('missionsReportId').value = id;
    document.getElementById('missionsReportTitre').textContent = `${i.numero} · ${i.demandeur}`;
    document.getElementById('missionsReportDateActuelle').textContent = i.datePrevue ? Utils.formatDate(i.datePrevue) : '—';
    const demain = new Date();
    demain.setDate(demain.getDate() + 1);
    document.getElementById('missionsReportDate').value = demain.toISOString().split('T')[0];
    document.getElementById('missionsReportRaison').value = '';
    document.getElementById('missionsReportModal').classList.add('active');
  },

  closeReporterModal() { document.getElementById('missionsReportModal').classList.remove('active'); },

  reporterRapide(nbJours) {
    const d = new Date();
    d.setDate(d.getDate() + nbJours);
    document.getElementById('missionsReportDate').value = d.toISOString().split('T')[0];
  },

  confirmerReporter(event) {
    event.preventDefault();
    const id = Number(document.getElementById('missionsReportId').value);
    const nouvelleDate = document.getElementById('missionsReportDate').value;
    const raison = document.getElementById('missionsReportRaison').value.trim();
    if (!nouvelleDate) { alert('Choisissez une date.'); return; }

    const list = this.getAll();
    const idx = list.findIndex(x => String(x.id) === String(id));
    if (idx === -1) { alert('Intervention introuvable.'); return; }

    const ancienneDate = list[idx].datePrevue;
    list[idx].datePrevue = nouvelleDate;
    list[idx].statut = 'planifiee';

    if (raison) {
      const ligne = `[Report du ${Utils.formatDate(ancienneDate || '')} au ${Utils.formatDate(nouvelleDate)}] ${raison}`;
      list[idx].notes = (list[idx].notes || '') ? list[idx].notes + '\n' + ligne : ligne;
    }

    Interventions.saveAll(list);
    this.closeReporterModal();
    this.render();
    if (typeof Agenda !== 'undefined' && Agenda.render) Agenda.render();
    BricoBol.updateStorageInfo();
  },

  // ---------- Modale VALIDER (bureau) ----------

  async openValiderModal(id) {
    const i = this.getAll().find(x => String(x.id) === String(id));
    if (!i) return;

    document.getElementById('missionsValiderId').value = id;
    document.getElementById('missionsValiderTitre').textContent = `${i.numero} · ${i.demandeur || '—'}`;

    let recapHtml = `
      <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Bénévole</span><strong>${Utils.escapeHtml(i.benevole || '—')}</strong></div>
      ${i.benevole2 ? `<div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Bénévole 2</span><strong>${Utils.escapeHtml(i.benevole2)}</strong></div>` : ''}
      ${i.datePrevue ? `<div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Date prévue</span><strong>${Utils.formatDate(i.datePrevue)}${i.heurePrevue ? ' · ' + i.heurePrevue : ''}</strong></div>` : ''}
      ${(i.kmDeclares !== null && i.kmDeclares !== undefined) ? `<div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Km déclarés</span><strong>${i.kmDeclares} km</strong></div>` : `<div style="display:flex;justify-content:space-between;padding:4px 0;color:#64748b;"><span>Km déclarés</span><em>— non saisis —</em></div>`}
      ${i.remarqueBenevole ? `<div style="margin-top:8px;padding:8px;background:#f8fafc;border-radius:6px;font-size:.82rem;font-style:italic;color:#475569;">📝 "${Utils.escapeHtml(i.remarqueBenevole)}"</div>` : ''}
    `;
    document.getElementById('missionsValiderRecap').innerHTML = recapHtml;

    document.getElementById('missionsValiderKmAuto').value = '—';
    document.getElementById('missionsValiderEcart').innerHTML = '';
    document.getElementById('missionsValiderRadioDeclare').disabled = (i.kmDeclares === null || i.kmDeclares === undefined);
    const _lblDecl = document.getElementById('missionsValiderRadioDeclare').closest('label');
    if (_lblDecl) _lblDecl.style.display = (i.kmDeclares === null || i.kmDeclares === undefined) ? 'none' : 'flex';
    document.getElementById('missionsValiderRadioDeclare').checked = false;
    document.getElementById('missionsValiderRadioAuto').checked = true;
    document.getElementById('missionsValiderRadioManuel').checked = false;
    document.getElementById('missionsValiderKmManuel').value = '';
    document.getElementById('missionsValiderKmManuel').disabled = true;
    document.getElementById('missionsValiderMontant').textContent = '0,00 €';
    document.getElementById('missionsValiderCalcStatut').innerHTML = '<div style="text-align:center;color:#2563eb;font-size:.82rem;padding:6px;">⏳ Calcul du trajet en cours…</div>';

    document.getElementById('missionsValiderHeureDebut').value = i.heurePrevue || '';
    document.getElementById('missionsValiderHeureFin').value = '';
    const _donChkV = document.getElementById('missionsValiderDonCheck');
    if (_donChkV) _donChkV.checked = false;
    const _donMntV = document.getElementById('missionsValiderDonMontant');
    if (_donMntV) { _donMntV.value = ''; _donMntV.style.display = 'none'; }
    this._peuplerVehicules('missionsValiderVehicule', i);

    this._consCtx = 'Valider';
    const _benevolesV = (typeof Storage !== 'undefined' && Storage.getBenevoles) ? Storage.getBenevoles(i) : [];
    this._benevoleDefautFait = _benevolesV.length > 0 ? _benevolesV[0] : (i.benevole || '');
    this._consommablesTemp = (Array.isArray(i.fraisConsommables) && i.fraisConsommables.length > 0) ? JSON.parse(JSON.stringify(i.fraisConsommables)) : [];
    this._renderConsommablesFait();

    document.getElementById('missionsValiderModal').classList.add('active');

    await this._calculerKmAuto(id);
  },

  fermerValiderModal() {
    document.getElementById('missionsValiderModal').classList.remove('active');
  },

  _trouverBenevole(nom) {
    if (!nom) return null;
    const nomCherche = nom.toLowerCase().trim();
    return Storage.getAdherents().find(a => {
      const complet = `${a.prenom || ''} ${a.nom || ''}`.toLowerCase().trim();
      const inverse = `${a.nom || ''} ${a.prenom || ''}`.toLowerCase().trim();
      return complet === nomCherche || inverse === nomCherche;
    }) || null;
  },

  async _calculerKmAuto(id) {
    const i = this.getAll().find(x => x.id === id);
    if (!i) return;

    const statutEl = document.getElementById('missionsValiderCalcStatut');
    const setStatut = (msg, color = '#2563eb') => {
      if (statutEl) statutEl.innerHTML = `<div style="text-align:center;color:${color};font-size:.82rem;padding:6px;">${msg}</div>`;
    };

    try {
      const benevole = this._trouverBenevole(i.benevole);
      if (!benevole) { setStatut('❌ Bénévole introuvable dans l\'annuaire', '#dc2626'); return; }

      const adresseDepart = benevole.adresseDepart ||
        [benevole.adresse, benevole.cp, benevole.ville, benevole.pays].filter(Boolean).join(', ');
      if (!adresseDepart) { setStatut('❌ Pas d\'adresse pour le bénévole', '#dc2626'); return; }

      let adh = null;
      if (i.adherentId) adh = Storage.getAdherents().find(a => a.id === i.adherentId);
      if (!adh && i.demandeur) adh = this._trouverBenevole(i.demandeur);

      let adresseArr = null;
      if (adh) adresseArr = [adh.adresse, adh.cp, adh.ville].filter(Boolean).join(', ');
      if (!adresseArr && i.description) {
        const m = i.description.match(/Adresse\s*:\s*([^\n]+)/i);
        if (m && m[1]) adresseArr = m[1].trim();
      }
      if (!adresseArr) { setStatut('❌ Adresse de l\'intervention introuvable', '#dc2626'); return; }

      setStatut('⏳ Géocodage du départ…');
      await new Promise(r => setTimeout(r, 200));
      const coordsDep = await Frais.geocode(adresseDepart);
      if (!coordsDep) { setStatut('❌ Géocodage départ échoué', '#dc2626'); return; }

      setStatut('⏳ Géocodage de l\'intervention…');
      await new Promise(r => setTimeout(r, 200));
      const coordsArr = await Frais.geocode(adresseArr);
      if (!coordsArr) { setStatut('❌ Géocodage intervention échoué', '#dc2626'); return; }

      setStatut('🚗 Calcul du trajet…');
      await new Promise(r => setTimeout(r, 200));
      const det = await Frais.routeDetail([coordsDep, coordsArr, coordsDep]);
      const kmAuto = Math.round(det.kmApplique);
      const kmBrut = Math.round(det.kmBrut);
      const coef = det.coef;
      const dureeMin = det.dureeMin;
      if (kmAuto <= 0) { setStatut('❌ Trajet non calculable', '#dc2626'); return; }

      document.getElementById('missionsValiderKmAuto').value = kmAuto;

      const detailEl = document.getElementById('missionsValiderKmDetail');
      if (detailEl) {
        detailEl.innerHTML = `📐 Calcul brut : <strong>${kmBrut} km</strong> · appliqué ×${coef} = <strong>${kmAuto} km</strong>${dureeMin ? ' · ⏱️ ≈ ' + dureeMin + ' min' : ''}`;
      }

      const kmDeclares = (i.kmDeclares !== null && i.kmDeclares !== undefined) ? i.kmDeclares : null;
      if (kmDeclares !== null) {
        const ecart = kmDeclares - kmAuto;
        const signe = ecart > 0 ? '+' : '';
        document.getElementById('missionsValiderEcart').innerHTML =
          `<div style="font-size:.82rem;color:${ecart === 0 ? '#16a34a' : (ecart > 0 ? '#f59e0b' : '#0ea5e9')};margin-top:4px;">
            Écart : <strong>${signe}${ecart} km</strong>
          </div>`;
      }

      setStatut('✅ Calcul terminé — choisissez le km à utiliser', '#16a34a');
      this._updateMontantValider();
    } catch (e) {
      console.error(e);
      setStatut('❌ Erreur : ' + e.message, '#dc2626');
    }
  },

  _updateMontantValider() {
    const i = this.getAll().find(x => x.id === Number(document.getElementById('missionsValiderId').value));
    if (!i) return;

    let kmChoisi = 0;
    const radioDeclare = document.getElementById('missionsValiderRadioDeclare');
    const radioAuto = document.getElementById('missionsValiderRadioAuto');
    const radioManuel = document.getElementById('missionsValiderRadioManuel');
    const kmAuto = parseFloat(document.getElementById('missionsValiderKmAuto').value) || 0;
    const kmManuel = parseFloat(document.getElementById('missionsValiderKmManuel').value) || 0;
    const kmDeclares = (i.kmDeclares !== null && i.kmDeclares !== undefined) ? i.kmDeclares : 0;

    if (radioDeclare.checked) kmChoisi = kmDeclares;
    else if (radioAuto.checked) kmChoisi = kmAuto;
    else if (radioManuel.checked) kmChoisi = kmManuel;

    const bareme = (typeof Frais !== 'undefined' && Frais.getBareme) ? Frais.getBareme() : 0.40;
    const montant = kmChoisi * bareme;

    document.getElementById('missionsValiderMontant').textContent = montant.toFixed(2) + ' €';
  },

  _toggleKmManuel() {
    const radioManuel = document.getElementById('missionsValiderRadioManuel');
    document.getElementById('missionsValiderKmManuel').disabled = !radioManuel.checked;
    this._updateMontantValider();
  },

  async confirmerValider(event) {
    event.preventDefault();
    const id = Number(document.getElementById('missionsValiderId').value);
    const i = this.getAll().find(x => x.id === id);
    if (!i) { alert('Mission introuvable.'); return; }

    const radioDeclare = document.getElementById('missionsValiderRadioDeclare');
    const radioAuto = document.getElementById('missionsValiderRadioAuto');
    const radioManuel = document.getElementById('missionsValiderRadioManuel');
    const kmAuto = parseFloat(document.getElementById('missionsValiderKmAuto').value) || 0;
    const kmManuel = parseFloat(document.getElementById('missionsValiderKmManuel').value) || 0;
    const kmDeclares = (i.kmDeclares !== null && i.kmDeclares !== undefined) ? i.kmDeclares : 0;

    let kmChoisi = 0;
    if (radioDeclare.checked) kmChoisi = kmDeclares;
    else if (radioAuto.checked) kmChoisi = kmAuto;
    else if (radioManuel.checked) kmChoisi = kmManuel;

    if (kmChoisi < 0 || isNaN(kmChoisi)) { alert('Km invalide.'); return; }

    const heureDebutV = document.getElementById('missionsValiderHeureDebut').value;
    const heureFinV = document.getElementById('missionsValiderHeureFin').value;
    const _enMinV = (h) => { const p = String(h || '').split(':'); return p.length === 2 ? parseInt(p[0], 10) * 60 + parseInt(p[1], 10) : null; };
    const minDebutV = _enMinV(heureDebutV);
    const minFinV = _enMinV(heureFinV);
    if (minDebutV !== null && minFinV !== null && minFinV <= minDebutV) {
      alert('L\u2019heure de fin doit \u00EAtre apr\u00E8s l\u2019heure de d\u00E9but.');
      return;
    }
    const donChkV = document.getElementById('missionsValiderDonCheck');
    const donCocheV = !!(donChkV && donChkV.checked);
    const donMntV = document.getElementById('missionsValiderDonMontant');
    const montantDonV = (donCocheV && donMntV) ? parseFloat(donMntV.value) || 0 : 0;
    const selVehV = document.getElementById('missionsValiderVehicule');
    const vehIdV = selVehV ? selVehV.value : '';
    const vehNomV = (selVehV && vehIdV && selVehV.selectedIndex >= 0) ? selVehV.options[selVehV.selectedIndex].text : '';

    const list = this.getAll();
    const idx = list.findIndex(x => x.id === id);
    if (idx === -1) return;

    list[idx].statut = 'terminee';
    list[idx].valideeLe = new Date().toISOString();
    list[idx].kmValides = kmChoisi;
    if (!list[idx].dateRealisee) list[idx].dateRealisee = Utils.todayISO();
    if (heureDebutV && !list[idx].heureRealisee) list[idx].heureRealisee = heureDebutV;
    if (minDebutV !== null && minFinV !== null) {
      const heuresV = Math.round(((minFinV - minDebutV) / 60) * 100) / 100;
      const nomsV = Storage.getBenevoles(list[idx]);
      list[idx].heuresBenevoles = (nomsV.length > 0 ? nomsV : ['']).map(nom => ({ nom: nom, debut: heureDebutV, fin: heureFinV, heures: heuresV }));
    }
    list[idx].vehiculeProprietaireId = vehIdV || '';
    list[idx].vehiculeProprietaireNom = vehNomV || '';
    list[idx].fraisConsommables = this._consommablesPourSauvegarde();

    Interventions.saveAll(list);

    if (typeof Tournee !== 'undefined' && Tournee.render) Tournee.render();
    if (typeof Dashboard !== 'undefined' && Dashboard.render) Dashboard.render();
    this.render();
    BricoBol.updateStorageInfo();

    this.fermerValiderModal();

    const depsExistants = (typeof Frais !== 'undefined' && Frais.getAll)
      ? Frais.getAll().filter(d => (d.interventions || []).some(it => it.numero === i.numero))
      : [];

    let resDonV = null;
    if (donCocheV && montantDonV > 0 && typeof Dons !== 'undefined' && Dons.enregistrerDonAutomatique) {
      resDonV = Dons.enregistrerDonAutomatique({
        interventionId: id,
        interventionNumero: list[idx].numero,
        demandeur: list[idx].demandeur,
        montant: montantDonV,
        date: list[idx].dateRealisee || Utils.todayISO()
      });
    }

    let msg = `✅ Mission validée.\n\n📏 Km validés : ${kmChoisi} km`;
    if (depsExistants.length > 0) {
      msg += `\n\n🚗 Déplacement(s) déjà créé(s) : ${depsExistants.map(d => d.numero).join(', ')}`;
    } else if (kmChoisi > 0) {
      msg += '\n\n💡 Pensez à créer les frais avec le bouton 🚗.';
    }
    if (resDonV) {
      msg += `\n\n🎁 Don de ${montantDonV.toFixed(2)} € enregistré automatiquement (recette compta ${resDonV.pieceNum}).`;
    }
    alert(msg);
  },

  // ---------- Modale ASSIGNER ----------

  openAssignerModal(id) {
    const i = this.getAll().find(x => String(x.id) === String(id));
    if (!i) return;
    document.getElementById('missionsAssignId').value = id;
    document.getElementById('missionsAssignTitre').textContent = `${i.numero} · ${i.demandeur}`;

    const rech = document.getElementById('missionsAssignRecherche');
    if (rech) rech.value = '';

    const benevoles = Storage.getAdherents()
      .filter(a => a.type === 'Bénévole' || (a.type === 'Adhérent bénéficiaire' && a.aussiBenevole))
      .map(a => `${a.prenom} ${a.nom}`)
      .sort();

    const assignes = Storage.getBenevoles(i);

    this._renderAssignListe(benevoles, assignes);

    document.getElementById('missionsAssignerModal').classList.add('active');
  },

  _renderAssignListe(benevoles, assignes, filtre) {
    const container = document.getElementById('missionsAssignListe');
    if (!container) return;

    const f = (filtre || '').toLowerCase().trim();
    const liste = f ? benevoles.filter(b => b.toLowerCase().includes(f)) : benevoles;

    if (liste.length === 0) {
      container.innerHTML = '<div style="padding:16px;text-align:center;color:var(--text-light);font-size:.85rem;">Aucun bénévole trouvé.</div>';
    } else {
      container.innerHTML = liste.map(b => {
        const checked = assignes.includes(b);
        return `
          <label style="display:flex;align-items:center;gap:10px;padding:8px 10px;background:${checked ? '#fff7ed' : '#fff'};border:1px solid ${checked ? '#f97316' : 'var(--border)'};border-radius:6px;margin-bottom:4px;cursor:pointer;">
            <input type="checkbox" class="missionsAssignCheck" value="${Utils.escapeHtml(b)}" ${checked ? 'checked' : ''} onchange="Missions._compterAssign()" style="width:auto;">
            <span style="font-size:.88rem;font-weight:500;">${Utils.escapeHtml(b)}</span>
          </label>
        `;
      }).join('');
    }

    this._compterAssign();
  },

  filtrerAssignListe(filtre) {
    const i = this.getAll().find(x => String(x.id) === String(document.getElementById('missionsAssignId').value));
    if (!i) return;
    const benevoles = Storage.getAdherents()
      .filter(a => a.type === 'Bénévole' || (a.type === 'Adhérent bénéficiaire' && a.aussiBenevole))
      .map(a => `${a.prenom} ${a.nom}`)
      .sort();
    const assignes = Array.from(document.querySelectorAll('.missionsAssignCheck:checked')).map(cb => cb.value);
    this._renderAssignListe(benevoles, assignes, filtre);
  },

  _compterAssign() {
    const nb = document.querySelectorAll('.missionsAssignCheck:checked').length;
    const el = document.getElementById('missionsAssignCompteur');
    if (el) el.textContent = `${nb} bénévole${nb > 1 ? 's' : ''} sélectionné${nb > 1 ? 's' : ''}`;
  },

  closeAssignerModal() { document.getElementById('missionsAssignerModal').classList.remove('active'); },

  confirmerAssigner(event) {
    event.preventDefault();
    const id = Number(document.getElementById('missionsAssignId').value);

    const checks = Array.from(document.querySelectorAll('.missionsAssignCheck:checked'));
    const liste = checks.map(cb => cb.value);

    const list = this.getAll();
    const idx = list.findIndex(x => String(x.id) === String(id));
    if (idx === -1) { alert('Intervention introuvable.'); return; }

    Storage.setBenevoles(list[idx], liste);

    Interventions.saveAll(list);
    this.closeAssignerModal();
    this.render();
    if (typeof Dashboard !== 'undefined' && Dashboard.render) Dashboard.render();
    BricoBol.updateStorageInfo();
  },

  // ---------- Vues ----------

  getViewHTML() {
    return `
      <section class="view" id="view-missions">
        <div class="view-header" style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px;">
          <div>
            <h1>Missions</h1>
            <p>Planning et validation</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-ghost" onclick="Missions.render()">🔄 Rafraîchir</button>
            <button class="btn" style="background:#0ea5e9;" onclick="Missions.ouvrirTourneeDuJour()">\uD83D\uDDFA Tourn\u00e9e du jour</button>
          </div>
        </div>
        <div id="missionsContainer"></div>
      </section>`;
  },

  getModalsHTML() {
    return `
      <!-- Modale FAIT -->
      <div class="modal" id="missionsFaitModal">
        <div class="modal-content" style="max-width:500px;">
          <div class="modal-header">
            <h2>✅ Marquer comme terminée</h2>
            <button class="close-btn" onclick="Missions.closeFaitModal()">&times;</button>
          </div>
          <div class="modal-body">
            <form onsubmit="Missions.confirmerFait(event)">
              <input type="hidden" id="missionsFaitId">
              <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:10px;padding:14px;margin-bottom:16px;">
                <div style="font-size:.75rem;color:#166534;text-transform:uppercase;font-weight:700;">Intervention</div>
                <div style="font-size:1.05rem;font-weight:800;margin-top:4px;" id="missionsFaitTitre">—</div>
              </div>
              <div class="form-group"><label>Date *</label><input type="date" id="missionsFaitDate" required></div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="form-group"><label>Heure de d\u00e9but *</label><input type="time" id="missionsFaitHeureDebut" required></div>
                <div class="form-group"><label>Heure de fin *</label><input type="time" id="missionsFaitHeureFin" required></div>
              </div>
              <input type="time" id="missionsFaitHeure" style="display:none;">
              <div class="form-group">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                  <input type="checkbox" id="missionsFaitDonCheck" onchange="document.getElementById('missionsFaitDonMontant').style.display = this.checked ? 'block' : 'none'" style="width:auto;">
                  <span>Don re\u00e7u \u00e0 cette occasion</span>
                </label>
                <input type="number" step="0.01" min="0" id="missionsFaitDonMontant" placeholder="Montant en \u20ac" style="display:none;margin-top:8px;padding:9px;border:1px solid var(--border);border-radius:8px;font-size:.88rem;width:100%;">
              </div>
              <div style="background:#f8fafc;border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:16px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                  <strong style="font-size:.88rem;color:var(--text);">\uD83E\uDDF0 Consommables & Mat\u00e9riel</strong>
                  <button type="button" class="btn btn-ghost" onclick="Missions.ajouterLigneConsommable()" style="font-size:.78rem;padding:4px 8px;background:#eff6ff;color:#2563eb;border:1px solid #bfdbfe;">
                    \u2795 Ajouter un achat
                  </button>
                </div>
                <div id="missionsFaitConsommablesList"></div>
                <div id="missionsFaitConsommablesTotalDiv" style="display:none;margin-top:8px;padding-top:8px;border-top:1px dashed var(--border);font-size:.85rem;display:flex;justify-content:space-between;align-items:center;">
                  <span style="color:var(--text-light);font-size:.82rem;">Total consommables :</span>
                  <strong id="missionsFaitConsommablesTotal" style="color:#2563eb;font-size:.95rem;">0,00 \u20ac</strong>
                </div>
              </div>
              <div class="form-group">
                <label>V\u00e9hicule utilis\u00e9 (\u00e0 rembourser)</label>
                <select id="missionsFaitVehicule" style="padding:9px;border:1px solid var(--border);border-radius:8px;font-size:.88rem;width:100%;"></select>
              </div>
              <div class="form-group"><label>Note</label><textarea id="missionsFaitNote" rows="3"></textarea></div>
              <div style="display:flex;gap:10px;">
                <button type="submit" class="btn btn-success" style="flex:1;">✅ Marquer terminée</button>
                <button type="button" class="btn btn-ghost" onclick="Missions.closeFaitModal()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <!-- Modale REPORTER -->
      <div class="modal" id="missionsReportModal">
        <div class="modal-content" style="max-width:500px;">
          <div class="modal-header">
            <h2>📅 Reporter</h2>
            <button class="close-btn" onclick="Missions.closeReporterModal()">&times;</button>
          </div>
          <div class="modal-body">
            <form onsubmit="Missions.confirmerReporter(event)">
              <input type="hidden" id="missionsReportId">
              <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:14px;margin-bottom:16px;">
                <div style="font-size:.75rem;color:#1e40af;text-transform:uppercase;font-weight:700;">Intervention</div>
                <div style="font-size:1.05rem;font-weight:800;margin-top:4px;" id="missionsReportTitre">—</div>
                <div style="font-size:.82rem;color:#64748b;margin-top:4px;">
                  Date actuelle : <strong id="missionsReportDateActuelle">—</strong>
                </div>
              </div>
              <div class="form-group"><label>Nouvelle date *</label><input type="date" id="missionsReportDate" required></div>
              <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:14px;">
                <button type="button" class="btn btn-ghost" style="font-size:.78rem;padding:8px;" onclick="Missions.reporterRapide(1)">Demain</button>
                <button type="button" class="btn btn-ghost" style="font-size:.78rem;padding:8px;" onclick="Missions.reporterRapide(3)">+3 j</button>
                <button type="button" class="btn btn-ghost" style="font-size:.78rem;padding:8px;" onclick="Missions.reporterRapide(7)">+1 sem</button>
              </div>
              <div class="form-group"><label>Raison</label><textarea id="missionsReportRaison" rows="2"></textarea></div>
              <div style="display:flex;gap:10px;">
                <button type="submit" class="btn" style="flex:1;background:var(--accent);">📅 Reporter</button>
                <button type="button" class="btn btn-ghost" onclick="Missions.closeReporterModal()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <!-- Modale VALIDER (bureau) -->
      <div class="modal" id="missionsValiderModal">
        <div class="modal-content" style="max-width:560px;">
          <div class="modal-header" style="background:#16a34a;">
            <h2>✔️ Valider la mission</h2>
            <button class="close-btn" onclick="Missions.fermerValiderModal()">&times;</button>
          </div>
          <div class="modal-body">
            <form onsubmit="Missions.confirmerValider(event)">
              <input type="hidden" id="missionsValiderId">

              <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:10px;padding:14px;margin-bottom:16px;">
                <div style="font-size:.75rem;color:#166534;text-transform:uppercase;font-weight:700;">Mission</div>
                <div style="font-size:1.05rem;font-weight:800;margin-top:4px;margin-bottom:10px;" id="missionsValiderTitre">—</div>
                <div id="missionsValiderRecap" style="font-size:.85rem;"></div>
              </div>

              <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:14px;margin-bottom:16px;">
                <div style="font-weight:800;color:#1e40af;margin-bottom:10px;">🚗 Choix du kilométrage</div>

                <div style="display:flex;justify-content:space-between;padding:4px 0;font-size:.85rem;">
                  <span>📏 Km calculé auto</span>
                  <strong><input type="text" id="missionsValiderKmAuto" readonly style="border:none;background:transparent;text-align:right;font-weight:800;color:#1e40af;width:80px;"></strong>
                </div>
                <div id="missionsValiderEcart"></div>
                <div id="missionsValiderKmDetail" style="font-size:.75rem;color:#64748b;margin-top:6px;padding:6px 8px;background:#f8fafc;border-radius:6px;"></div>

                <div style="margin-top:12px;padding-top:12px;border-top:1px dashed #bfdbfe;">
                  <label style="display:flex;align-items:center;gap:10px;padding:8px;background:#fff;border-radius:8px;cursor:pointer;margin-bottom:6px;">
                    <input type="radio" name="missionsValiderChoixKm" id="missionsValiderRadioDeclare" onchange="Missions._updateMontantValider()" style="width:auto;">
                    <span style="font-size:.85rem;">📏 Utiliser le <strong>km déclaré</strong> par le bénévole</span>
                  </label>
                  <label style="display:flex;align-items:center;gap:10px;padding:8px;background:#fff;border-radius:8px;cursor:pointer;margin-bottom:6px;">
                    <input type="radio" name="missionsValiderChoixKm" id="missionsValiderRadioAuto" checked onchange="Missions._updateMontantValider()" style="width:auto;">
                    <span style="font-size:.85rem;">🚗 Utiliser le <strong>calcul auto</strong></span>
                  </label>
                  <label style="display:flex;align-items:center;gap:10px;padding:8px;background:#fff;border-radius:8px;cursor:pointer;margin-bottom:6px;">
                    <input type="radio" name="missionsValiderChoixKm" id="missionsValiderRadioManuel" onchange="Missions._toggleKmManuel()" style="width:auto;">
                    <span style="font-size:.85rem;">✏️ Saisir un km manuel</span>
                  </label>
                  <input type="number" step="0.1" min="0" id="missionsValiderKmManuel" oninput="Missions._updateMontantValider()" disabled placeholder="Ex : 38" style="margin-top:6px;padding:8px;border:1px solid var(--border);border-radius:8px;font-size:.88rem;width:100%;">
                </div>

                <div id="missionsValiderCalcStatut" style="margin-top:8px;"></div>

                <div style="margin-top:12px;padding-top:12px;border-top:1px dashed #bfdbfe;font-size:1.05rem;display:flex;justify-content:space-between;align-items:center;">
                  <span style="font-weight:700;color:#1e40af;">💰 Montant</span>
                  <strong id="missionsValiderMontant" style="color:#16a34a;font-size:1.3rem;">0,00 €</strong>
                </div>
              </div>

              <div style="background:#f8fafc;border:1px solid var(--border);border-radius:10px;padding:14px;margin-bottom:16px;">
                <div style="font-weight:800;margin-bottom:10px;">Heures, v\u00e9hicule et don</div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                  <div class="form-group"><label>Heure de d\u00e9but</label><input type="time" id="missionsValiderHeureDebut"></div>
                  <div class="form-group"><label>Heure de fin</label><input type="time" id="missionsValiderHeureFin"></div>
                </div>
                <div class="form-group">
                  <label>V\u00e9hicule utilis\u00e9 (\u00e0 rembourser)</label>
                  <select id="missionsValiderVehicule" style="padding:9px;border:1px solid var(--border);border-radius:8px;font-size:.88rem;width:100%;"></select>
                </div>
                <div class="form-group">
                  <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                    <input type="checkbox" id="missionsValiderDonCheck" onchange="document.getElementById('missionsValiderDonMontant').style.display = this.checked ? 'block' : 'none'" style="width:auto;">
                    <span>Don re\u00e7u \u00e0 cette occasion</span>
                  </label>
                  <input type="number" step="0.01" min="0" id="missionsValiderDonMontant" placeholder="Montant en \u20ac" style="display:none;margin-top:8px;padding:9px;border:1px solid var(--border);border-radius:8px;font-size:.88rem;width:100%;">
                </div>
              </div>

              <div style="background:#f8fafc;border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:16px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                  <strong style="font-size:.88rem;color:var(--text);">\uD83E\uDDF0 Consommables & Mat\u00e9riel</strong>
                  <button type="button" class="btn btn-ghost" onclick="Missions.ajouterLigneConsommable()" style="font-size:.78rem;padding:4px 8px;background:#eff6ff;color:#2563eb;border:1px solid #bfdbfe;">
                    \u2795 Ajouter un achat
                  </button>
                </div>
                <div id="missionsValiderConsommablesList"></div>
                <div id="missionsValiderConsommablesTotalDiv" style="display:none;margin-top:8px;padding-top:8px;border-top:1px dashed var(--border);font-size:.85rem;justify-content:space-between;align-items:center;">
                  <span style="color:var(--text-light);font-size:.82rem;">Total consommables :</span>
                  <strong id="missionsValiderConsommablesTotal" style="color:#2563eb;font-size:.95rem;">0,00 \u20ac</strong>
                </div>
              </div>

              <div class="form-group" style="padding:12px;background:#f0f9ff;border:1px solid #bfdbfe;border-radius:10px;">
                <label style="display:flex;align-items:flex-start;gap:10px;margin:0;">
                  <span style="font-size:1.2rem;">💡</span>
                  <span style="font-size:.85rem;color:#1e40af;">
                    <strong>Les frais se créent via 🚗</strong><br>
                    <small>Utilisez le bouton 🚗 sur la carte pour créer les déplacements et remboursements.</small>
                  </span>
                </label>
              </div>

              <div style="display:flex;gap:10px;margin-top:16px;">
                <button type="submit" class="btn" style="flex:1;background:#16a34a;">✔️ Valider et clôturer</button>
                <button type="button" class="btn btn-ghost" onclick="Missions.fermerValiderModal()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <!-- Modale PLANIFIER -->
      <div class="modal" id="missionsPlanifierModal">
        <div class="modal-content" style="max-width:500px;">
          <div class="modal-header" style="background:#8b5cf6;">
            <h2>📅 Planifier la mission</h2>
            <button class="close-btn" onclick="Missions.closePlanifierModal()">&times;</button>
          </div>
          <div class="modal-body">
            <form onsubmit="Missions.confirmerPlanifier(event)">
              <input type="hidden" id="missionsPlanifierId">
              <div style="background:#faf5ff;border:1px solid #c4b5fd;border-radius:10px;padding:14px;margin-bottom:16px;">
                <div style="font-size:.75rem;color:#7c3aed;text-transform:uppercase;font-weight:700;">Intervention</div>
                <div style="font-size:1.05rem;font-weight:800;margin-top:4px;" id="missionsPlanifierTitre">—</div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="form-group"><label>Date *</label><input type="date" id="missionsPlanifierDate" required></div>
                <div class="form-group"><label>Heure</label><input type="time" id="missionsPlanifierHeure"></div>
              </div>
              <div style="display:flex;gap:10px;">
                <button type="submit" class="btn" style="flex:1;background:#8b5cf6;">📅 Planifier</button>
                <button type="button" class="btn btn-ghost" onclick="Missions.closePlanifierModal()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <!-- Modale TOURNEE DU JOUR -->
      <div class="modal" id="missionsTourneeModal">
        <div class="modal-content" style="max-width:500px;">
          <div class="modal-header" style="background:#0ea5e9;">
            <h2>\uD83D\uDDFA Tourn\u00e9e du jour</h2>
            <button class="close-btn" onclick="Missions.closeTourneeModal()">&times;</button>
          </div>
          <div class="modal-body">
            <div style="font-size:.85rem;color:var(--text-light);margin-bottom:14px;">Choisissez le b\u00e9n\u00e9vole pour la tourn\u00e9e (2 interventions minimum) :</div>
            <div id="missionsTourneeListe"></div>
          </div>
        </div>
      </div>

      <!-- Modale ASSIGNER -->
      <div class="modal" id="missionsAssignerModal">
        <div class="modal-content" style="max-width:560px;">
          <div class="modal-header">
            <h2>👤 Assigner les bénévoles</h2>
            <button class="close-btn" onclick="Missions.closeAssignerModal()">&times;</button>
          </div>
          <div class="modal-body">
            <form onsubmit="Missions.confirmerAssigner(event)">
              <input type="hidden" id="missionsAssignId">
              <div style="background:#fff7ed;border:1px solid #fdba74;border-radius:10px;padding:14px;margin-bottom:16px;">
                <div style="font-size:.75rem;color:#9a3412;text-transform:uppercase;font-weight:700;">Intervention</div>
                <div style="font-size:1.05rem;font-weight:800;margin-top:4px;" id="missionsAssignTitre">—</div>
              </div>

              <div class="form-group">
                <label>🔍 Rechercher un bénévole</label>
                <input type="text" id="missionsAssignRecherche" placeholder="Tapez un nom..." oninput="Missions.filtrerAssignListe(this.value)" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;font-size:.92rem;">
              </div>

              <div class="form-group">
                <label>🤝 Cochez les bénévoles mobilisés</label>
                <div id="missionsAssignListe" style="max-height:280px;overflow-y:auto;border:1px solid var(--border);border-radius:8px;padding:6px;background:#f8fafc;"></div>
              </div>

              <div id="missionsAssignCompteur" style="padding:8px 12px;background:#fef3c7;border-radius:8px;font-size:.85rem;font-weight:700;color:#92400e;text-align:center;margin-bottom:14px;">
                0 bénévole sélectionné
              </div>

              <div style="display:flex;gap:10px;">
                <button type="submit" class="btn" style="flex:1;background:#f97316;">💾 Enregistrer</button>
                <button type="button" class="btn btn-ghost" onclick="Missions.closeAssignerModal()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>`;
  },

  // ---------- Modale PLANIFIER (pour les demandes)

  openPlanifierModal(id) {
    const i = this.getAll().find(x => String(x.id) === String(id));
    if (!i) return;
    document.getElementById('missionsPlanifierId').value = id;
    document.getElementById('missionsPlanifierTitre').textContent = i.numero + ' · ' + i.demandeur;
    document.getElementById('missionsPlanifierDate').value = Utils.todayISO();
    document.getElementById('missionsPlanifierHeure').value = '';
    document.getElementById('missionsPlanifierModal').classList.add('active');
  },

  closePlanifierModal() { document.getElementById('missionsPlanifierModal').classList.remove('active'); },

  confirmerPlanifier(event) {
    event.preventDefault();
    const id = Number(document.getElementById('missionsPlanifierId').value);
    const date = document.getElementById('missionsPlanifierDate').value;
    const heure = document.getElementById('missionsPlanifierHeure').value;
    if (!date) { alert('Choisissez une date.'); return; }
    const list = this.getAll();
    const idx = list.findIndex(x => String(x.id) === String(id));
    if (idx === -1) { alert('Introuvable.'); return; }
    list[idx].statut = 'planifiee';
    list[idx].datePrevue = date;
    if (heure) list[idx].heurePrevue = heure;
    Interventions.saveAll(list);
    this.closePlanifierModal();
    this.render();
    if (typeof Agenda !== 'undefined' && Agenda.render) Agenda.render();
    if (typeof Dashboard !== 'undefined' && Dashboard.render) Dashboard.render();
    BricoBol.updateStorageInfo();
  },

  // ---------- Tournee du jour ----------

  ouvrirTourneeDuJour() {
    const jour = [...this.getEnRetard(), ...this.getJour()];
    if (jour.length === 0) { alert("Aucune mission planifiee aujourd'hui."); return; }
    const groupes = {};
    jour.forEach(i => {
      const ben = (typeof Storage !== 'undefined' && Storage.getBenevoles) ? Storage.getBenevoles(i) : [];
      const nom = ben.length > 0 ? ben[0] : (i.benevole || '');
      if (!nom) return;
      if (!groupes[nom]) groupes[nom] = [];
      groupes[nom].push(i);
    });
    const liste = Object.keys(groupes).map(nom => ({ nom: nom, missions: groupes[nom] })).filter(g => g.missions.length >= 2);
    if (liste.length === 0) {
      alert("Aucune tournee possible : il faut au moins 2 interventions du meme benevole aujourd'hui.");
      return;
    }
    if (liste.length === 1) {
      this._lancerTournee(liste[0]);
      return;
    }
    this._renderTourneeListe(liste);
    document.getElementById('missionsTourneeModal').classList.add('active');
  },

  _renderTourneeListe(liste) {
    this._tourneesGroupes = liste;
    const container = document.getElementById('missionsTourneeListe');
    if (!container) return;
    container.innerHTML = liste.map((g, idx) => {
      const nums = g.missions.map(m => Utils.escapeHtml(m.numero)).join(' \u00b7 ');
      return '<button type="button" class="btn" style="width:100%;margin-bottom:8px;background:#0ea5e9;text-align:left;padding:12px;display:block;" onclick="Missions._choisirTournee(' + idx + ')">' +
        '<strong>' + Utils.escapeHtml(g.nom) + '</strong> \u2014 ' + g.missions.length + ' interventions' +
        '<div style="font-size:.75rem;opacity:.85;margin-top:2px;">' + nums + '</div>' +
        '</button>';
    }).join('');
  },

  _choisirTournee(idx) {
    const g = this._tourneesGroupes && this._tourneesGroupes[idx];
    if (!g) return;
    this.closeTourneeModal();
    this._lancerTournee(g);
  },

  _lancerTournee(groupe) {
    const numeros = groupe.missions.map(m => m.numero);
    let vehiculeNom = '';
    for (const m of groupe.missions) {
      if (m.vehiculeProprietaireNom) { vehiculeNom = m.vehiculeProprietaireNom; break; }
    }
    if (!vehiculeNom) {
      const p = (typeof Storage !== 'undefined' && Storage.getParametres) ? Storage.getParametres() : {};
      vehiculeNom = p.vehiculeDefautNom || '';
    }
    if (typeof BricoBol !== 'undefined' && BricoBol.ensureModuleMounted) BricoBol.ensureModuleMounted('frais');
    setTimeout(() => { Frais.preRemplirTournee(numeros, groupe.nom, vehiculeNom); }, 250);
  },

  closeTourneeModal() { document.getElementById('missionsTourneeModal').classList.remove('active'); },

  onShow(params) {
    if (params && params.tab) this.currentTab = params.tab;
    this.render();
  }
};

Router.register({
  view: 'missions',
  title: 'Missions',
  icon: '📋',
  section: 'Activité',
  order: 1,
  getViewHTML: () => Missions.getViewHTML(),
  getModalsHTML: () => Missions.getModalsHTML(),
  onShow: (params) => Missions.onShow(params)
});