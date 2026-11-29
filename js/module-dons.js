// ============================================================
// MODULE : DONS — Campagne, versements, reçus fiscaux
// ============================================================

const Dons = {

  getAll() { return Storage.get('dons', []); },
  saveAll(list) { return Storage.set('dons', list); },

  getSeuilMecene() {
    const p = Storage.getParametres();
    return p.seuilMecene || 200;
  },

  getCampagnes() {
    const p = Storage.getParametres();
    return p.campagnes || ['Campagne annuelle'];
  },

  interetGeneralActif() {
    const p = Storage.getParametres();
    return !!p.interetGeneral;
  },

  emettreRecusDefaut() {
    const p = Storage.getParametres();
    return !!p.emettreRecusDefaut;
  },

  // ---------- Trouver contact ----------
  trouverContact(don) {
    const contacts = Storage.getAdherents();
    if (don.email) {
      const parEmail = contacts.find(a => (a.email || '').toLowerCase() === don.email.toLowerCase());
      if (parEmail) return parEmail;
    }
    return contacts.find(a =>
      a.prenom && a.nom &&
      a.prenom.toLowerCase() === (don.prenom || '').toLowerCase() &&
      a.nom.toLowerCase() === (don.nom || '').toLowerCase()
    ) || null;
  },

  upsertContact(don) {
    const contacts = Storage.getAdherents();
    const seuil = this.getSeuilMecene();
    const typeCible = don.montantTotal >= seuil ? 'Mécène' : 'Donateur';

    let contact = this.trouverContact(don);
    if (contact) {
      const idx = contacts.findIndex(a => a.id === contact.id);
      if (idx !== -1) {
        if (don.email && !contacts[idx].email) contacts[idx].email = don.email;
        if (don.tel && !contacts[idx].tel) contacts[idx].tel = don.tel;
        if (don.adresse && !contacts[idx].adresse) contacts[idx].adresse = don.adresse;
        if (don.cp && !contacts[idx].cp) contacts[idx].cp = don.cp;
        if (don.ville && !contacts[idx].ville) contacts[idx].ville = don.ville;
        Storage.saveAdherents(contacts);
      }
      return { id: contact.id, type: contact.type, nouveau: false };
    }

    const n = Storage.getCounter();
    Storage.saveCounter(n + 1);
    const numero = 'ADH-' + String(n).padStart(3, '0');

    const newContact = {
      id: Date.now() + Math.random(),
      numero,
      prenom: don.prenom,
      nom: don.nom,
      email: don.email || '',
      tel: don.tel || '',
      adresse: don.adresse || '',
      cp: don.cp || '',
      ville: don.ville || '',
      pays: don.pays || 'France',
      type: typeCible,
      situation: '',
      dateCreation: Utils.todayISO(),
      dateExpiration: null,
      yaplaId: null,
      notes: '',
      adresseDepart: null,
      dateAjout: new Date().toISOString()
    };
    contacts.push(newContact);
    Storage.saveAdherents(contacts);
    return { id: newContact.id, type: typeCible, nouveau: true };
  },

  recalculerTotaux(don) {
    don.versements = don.versements || [];
    don.montantTotal = don.versements.reduce((s, v) => s + (v.montant || 0), 0);
    don.nombreDons = don.versements.length;
    return don;
  },

  // ---------- Import Excel Yapla ----------
  openImport() { document.getElementById('donsImportModal').classList.add('active'); },
  closeImport() { document.getElementById('donsImportModal').classList.remove('active'); },

  importFromExcel() {
    const file = document.getElementById('donsImportFile').files[0];
    if (!file) { alert('Choisissez un fichier .xlsx'); return; }
    if (typeof XLSX === 'undefined') { alert('SheetJS non chargé.'); return; }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const wb = XLSX.read(data, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });
        if (rows.length < 2) { alert('Fichier vide.'); return; }

        const headers = rows[0].map(h => String(h).toLowerCase().trim());
        const findCol = (names) => { for (let i = 0; i < headers.length; i++) if (names.includes(headers[i])) return i; return -1; };

        const cNum = findCol(['numéro de donateur', 'numero de donateur']);
        const cPrenom = findCol(['prénom', 'prenom']);
        const cNom = findCol(['nom']);
        const cEmail = findCol(['courriel', 'email']);
        const cTel = findCol(['téléphone', 'telephone']);
        const cStatut = findCol(['statut']);
        const cNbDons = findCol(['nombre de dons']);
        const cMontant = findCol(['montant total des dons']);
        const cAdresse = findCol(['adresse']);
        const cVille = findCol(['ville']);
        const cCP = findCol(['code postal']);
        const cPays = findCol(['pays']);
        const cNotes = findCol(['notes']);

        if (cPrenom === -1 || cNom === -1 || cMontant === -1) { alert('Colonnes obligatoires manquantes : Prénom, Nom et/ou Montant.'); return; }

        const anneeStr = prompt("Année fiscale des dons :", new Date().getFullYear());
        if (!anneeStr) return;
        const exercice = parseInt(anneeStr);

        // Choix de la campagne depuis les paramètres
        const campagnes = this.getCampagnes();
        const campagneChoix = prompt(
          "Campagne de dons :\n" + campagnes.map((c, i) => `${i + 1}. ${c}`).join('\n') + `\n${campagnes.length + 1}. Aucune / Autre`,
          "1"
        );
        let campagne = '';
        if (campagneChoix && parseInt(campagneChoix) >= 1 && parseInt(campagneChoix) <= campagnes.length) {
          campagne = campagnes[parseInt(campagneChoix) - 1];
        }

        const parseMontant = (s) => {
          if (!s) return 0;
          const clean = String(s).replace(/[^\d,.-]/g, '').replace(',', '.');
          return parseFloat(clean) || 0;
        };

        let ajoutes = 0, maj = 0, ignores = 0, contactsCrees = 0, promusMecene = 0;
        let totalMontant = 0;
        const list = this.getAll();

        for (let i = 1; i < rows.length; i++) {
          const r = rows[i];
          const prenom = String(r[cPrenom] || '').trim();
          const nom = String(r[cNom] || '').trim();
          if (!prenom && !nom) { ignores++; continue; }
          const montant = parseMontant(r[cMontant]);
          if (montant <= 0) { ignores++; continue; }

          const numDonateur = cNum !== -1 ? String(r[cNum] || '').trim() : '';
          const nombreDons = cNbDons !== -1 ? parseInt(r[cNbDons]) || 1 : 1;

          const recTemp = {
            prenom, nom,
            email: cEmail !== -1 ? String(r[cEmail] || '').trim() : '',
            tel: cTel !== -1 ? String(r[cTel] || '').trim() : '',
            adresse: cAdresse !== -1 ? String(r[cAdresse] || '').trim() : '',
            cp: cCP !== -1 ? String(r[cCP] || '').trim() : '',
            ville: cVille !== -1 ? String(r[cVille] || '').trim() : '',
            pays: cPays !== -1 ? String(r[cPays] || '').trim() : 'France',
            montantTotal: montant
          };
          const contactInfo = this.upsertContact(recTemp);
          if (contactInfo.nouveau) contactsCrees++;
          if (contactInfo.type === 'Mécène') promusMecene++;

          let existing = null;
          if (numDonateur) existing = list.find(d => d.numeroDonateur === numDonateur && d.exercice === exercice);
          if (!existing && recTemp.email) existing = list.find(d => d.email === recTemp.email && d.exercice === exercice);

          const versement = {
            id: Date.now() + Math.random(),
            date: `${exercice}-12-31`,
            montant,
            mode: 'CB',
            notes: nombreDons > 1 ? `${nombreDons} dons regroupés` : ''
          };

          const rec = {
            numeroDonateur: numDonateur,
            adherentId: contactInfo.id,
            prenom, nom,
            email: recTemp.email,
            tel: recTemp.tel,
            adresse: recTemp.adresse,
            cp: recTemp.cp,
            ville: recTemp.ville,
            pays: recTemp.pays,
            statut: cStatut !== -1 ? String(r[cStatut] || '').trim() : 'Actif',
            versements: [versement],
            notes: cNotes !== -1 ? String(r[cNotes] || '').trim() : '',
            exercice,
            campagne,
            interventionId: null,
            interventionNumero: null,
            recuDemande: this.interetGeneralActif() ? this.emettreRecusDefaut() : false,
            source: 'import-yapla',
            dateImport: new Date().toISOString()
          };
          this.recalculerTotaux(rec);

          if (existing) {
            existing.versements = [versement];
            existing.campagne = campagne || existing.campagne;
            existing.adherentId = contactInfo.id;
            this.recalculerTotaux(existing);
            maj++;
          } else {
            rec.id = Date.now() + Math.random();
            rec.recuNumero = null;
            rec.recuGenere = false;
            rec.recetteGeneree = false;
            rec.comptaIds = [];
            list.push(rec);
            ajoutes++;
          }
          totalMontant += montant;
        }

        this.saveAll(list);
        this.render();
        if (typeof Adherents !== 'undefined') Adherents.render();
        this.closeImport();
        BricoBol.updateStorageInfo();

        alert(
          `✅ Import terminé.\n\n` +
          `💰 ${ajoutes} dons importés\n` +
          `🔄 ${maj} mis à jour\n` +
          `👥 ${contactsCrees} nouveaux contacts\n` +
          `💎 ${promusMecene} mécènes (≥ ${this.getSeuilMecene()} €)\n` +
          `⏭️ ${ignores} ignorés\n\n` +
          `Total : ${totalMontant.toFixed(2)} €`
        );
      } catch (err) {
        console.error(err);
        alert('Erreur : ' + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  },

  // ---------- Formulaire ----------
  openForm(id = null, options = {}) {
    const form = document.getElementById('donForm');
    form.reset();
    document.getElementById('donEditId').value = '';
    document.getElementById('donFormTitle').textContent = id ? 'Modifier le don' : 'Nouveau don';
    document.getElementById('donContactMode').value = 'existant';
    this.toggleContactMode();
    this.refreshContactsList();
    this.refreshInterventionsList();
    this.refreshCampagnesList();
    this.versementsTemp = [];
    this.majCaseRecu();

    if (id) {
      const d = this.getAll().find(x => x.id === id);
      if (!d) return;
      document.getElementById('donEditId').value = d.id;
      document.getElementById('donExercice').value = d.exercice;
      document.getElementById('donCampagne').value = d.campagne || '';
      document.getElementById('donIntervention').value = d.interventionNumero || '';
      document.getElementById('donNotes').value = d.notes || '';
      document.getElementById('donRecuFiscal').checked = !!d.recuDemande;
      if (d.adherentId) {
        document.getElementById('donContactMode').value = 'existant';
        this.toggleContactMode();
        document.getElementById('donContactId').value = d.adherentId;
      } else {
        document.getElementById('donContactMode').value = 'nouveau';
        this.toggleContactMode();
        document.getElementById('donNewPrenom').value = d.prenom;
        document.getElementById('donNewNom').value = d.nom;
        document.getElementById('donNewEmail').value = d.email || '';
        document.getElementById('donNewTel').value = d.tel || '';
      }
      this.versementsTemp = (d.versements || []).map(v => ({ ...v }));
    } else {
      document.getElementById('donExercice').value = new Date().getFullYear();
      // Pré-remplissage depuis une intervention
      if (options.interventionNumero) {
        document.getElementById('donIntervention').value = options.interventionNumero;
      } else if (options.interventionId) {
        document.getElementById('donIntervention').value = options.interventionNumero || '';
      }
      if (options.adherentId) {
        document.getElementById('donContactId').value = options.adherentId;
      }
      const campagnes = this.getCampagnes();
      if (campagnes.length > 0) document.getElementById('donCampagne').value = campagnes[0];
      const montantInit = parseFloat(options.montant) || 0;
      this.versementsTemp = [{ id: Date.now(), date: Utils.todayISO(), montant: montantInit, mode: 'Espèces', notes: '' }];
    }
    this.renderVersements();
    document.getElementById('donFormModal').classList.add('active');
  },

  closeForm() { document.getElementById('donFormModal').classList.remove('active'); },

  toggleContactMode() {
    const mode = document.getElementById('donContactMode').value;
    document.getElementById('donContactExistantGroup').style.display = mode === 'existant' ? 'block' : 'none';
    document.getElementById('donContactNouveauGroup').style.display = mode === 'nouveau' ? 'block' : 'none';
  },

  majCaseRecu() {
    const group = document.getElementById('donRecuGroup');
    const checkbox = document.getElementById('donRecuFiscal');
    if (!group || !checkbox) return;
    if (!this.interetGeneralActif()) {
      group.style.display = 'none';
      checkbox.checked = false;
    } else {
      group.style.display = 'block';
      if (!document.getElementById('donEditId').value) {
        checkbox.checked = this.emettreRecusDefaut();
      }
    }
  },

  refreshContactsList() {
    const sel = document.getElementById('donContactId');
    if (!sel) return;
    const contacts = Storage.getAdherents().slice().sort((a, b) => (a.nom || '').localeCompare(b.nom || ''));
    sel.innerHTML = '<option value="">— Choisir un contact —</option>' +
      contacts.map(c => `<option value="${c.id}">${Utils.escapeHtml(c.nom)} ${Utils.escapeHtml(c.prenom || '')} (${Utils.escapeHtml(c.numero)})</option>`).join('');
  },

  refreshInterventionsList() {
    const sel = document.getElementById('donIntervention');
    if (!sel) return;
    if (typeof Interventions === 'undefined') { sel.innerHTML = '<option value="">— Module Interventions indisponible —</option>'; return; }
    const inter = Interventions.getAll().slice().sort((a, b) => new Date(b.dateCreation) - new Date(a.dateCreation));
    sel.innerHTML = '<option value="">— Aucune —</option>' +
      inter.map(i => `<option value="${Utils.escapeHtml(i.numero)}">${Utils.escapeHtml(i.numero)} · ${Utils.escapeHtml(i.demandeur)} · ${Utils.escapeHtml(i.type)}</option>`).join('');
  },

  refreshCampagnesList() {
    const sel = document.getElementById('donCampagne');
    if (!sel) return;
    const campagnes = this.getCampagnes();
    sel.innerHTML = '<option value="">— Aucune —</option>' +
      campagnes.map(c => `<option value="${Utils.escapeHtml(c)}">${Utils.escapeHtml(c)}</option>`).join('');
  },

  renderVersements() {
    const container = document.getElementById('donVersementsContainer');
    if (!container) return;
    let total = 0;
    container.innerHTML = this.versementsTemp.map((v, i) => {
      total += v.montant || 0;
      return `
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:6px;margin-bottom:6px;padding:8px;background:var(--bg-alt);border:1px solid var(--border);border-radius:8px;align-items:center;">
          <input type="date" value="${v.date || ''}" onchange="Dons.setVersement(${i}, 'date', this.value)" style="padding:6px;font-size:.82rem;border:1px solid var(--border);border-radius:6px;">
          <input type="number" step="0.01" min="0" placeholder="Montant €" value="${v.montant || ''}" onchange="Dons.setVersement(${i}, 'montant', this.value)" style="padding:6px;font-size:.82rem;border:1px solid var(--border);border-radius:6px;">
          <select onchange="Dons.setVersement(${i}, 'mode', this.value)" style="padding:6px;font-size:.82rem;border:1px solid var(--border);border-radius:6px;">
            <option value="Espèces" ${v.mode === 'Espèces' ? 'selected' : ''}>Espèces</option>
            <option value="CB" ${v.mode === 'CB' ? 'selected' : ''}>CB</option>
            <option value="Chèque" ${v.mode === 'Chèque' ? 'selected' : ''}>Chèque</option>
            <option value="Virement" ${v.mode === 'Virement' ? 'selected' : ''}>Virement</option>
          </select>
          <button type="button" onclick="Dons.removeVersement(${i})" style="background:var(--danger);color:#fff;border:none;border-radius:6px;padding:6px 10px;cursor:pointer;">✕</button>
        </div>`;
    }).join('');
    document.getElementById('donTotalAffiche').textContent = total.toFixed(2) + ' €';
  },

  setVersement(i, field, value) {
    if (field === 'montant') value = parseFloat(value) || 0;
    this.versementsTemp[i][field] = value;
    this.renderVersements();
  },

  addVersement() {
    this.versementsTemp.push({ id: Date.now() + Math.random(), date: Utils.todayISO(), montant: 0, mode: 'Espèces', notes: '' });
    this.renderVersements();
  },

  removeVersement(i) {
    if (this.versementsTemp.length <= 1) { alert('Au moins un versement requis.'); return; }
    this.versementsTemp.splice(i, 1);
    this.renderVersements();
  },

  _prochainePiece(entries, prefix) {
    const list = Array.isArray(entries) ? entries : [];
    const rx = new RegExp('^' + prefix + '-(\\d+)$', 'i');
    let maxNum = 0;
    list.forEach(e => {
      if (!e || !e.piece) return;
      const m = String(e.piece).trim().match(rx);
      if (m) {
        const val = parseInt(m[1], 10);
        if (!isNaN(val) && val > maxNum) maxNum = val;
      }
    });
    return prefix + '-' + String(maxNum + 1).padStart(3, '0');
  },

  _lireEntriesCompta() {
    if (typeof Compta !== 'undefined' && Compta.getAll) return Compta.getAll();
    if (typeof Storage !== 'undefined' && Storage.getEntries) return Storage.getEntries();
    return [];
  },

  _ecrireEntriesCompta(entries) {
    if (typeof Compta !== 'undefined' && Compta.saveAll) {
      Compta.saveAll(entries);
    } else if (typeof Storage !== 'undefined' && Storage.saveEntries) {
      Storage.saveEntries(entries);
    }
  },

  _associerComptaVersements(don, versements) {
    const listV = Array.isArray(versements) ? versements : [];
    const oldIds = Array.isArray(don && don.comptaIds) ? don.comptaIds : [];
    const entries = this._lireEntriesCompta();
    const canMatchByPos = !!(don && don.recetteGeneree && oldIds.length > 0 && oldIds.length === listV.length);

    listV.forEach((v, idx) => {
      if (v.comptaId !== undefined && v.comptaId !== null && String(v.comptaId) !== '') {
        return;
      }
      if (canMatchByPos && oldIds[idx] !== undefined && oldIds[idx] !== null && String(oldIds[idx]) !== '') {
        v.comptaId = oldIds[idx];
        return;
      }
      const pieceRef = v.comptaPiece || v.piece || '';
      if (pieceRef) {
        const found = entries.find(e => e && String(e.piece) === String(pieceRef));
        if (found) {
          v.comptaId = found.id;
        }
      }
    });
  },

  _estDossierGenere(versements) {
    const listV = Array.isArray(versements) ? versements : [];
    if (listV.length === 0) return false;
    return listV.every(v => v && v.comptaId !== undefined && v.comptaId !== null && String(v.comptaId) !== '');
  },

  _construireRecetteDon(don, v, pieceNum, comptaId) {
    const tiersNom = ((don.prenom || '') + ' ' + (don.nom || '')).trim() || 'Donateur';
    const libDon = '\uD83C\uDF81 Don' + (don.campagne ? ' \u2014 ' + don.campagne : (don.interventionNumero ? ' \u2014 ' + don.interventionNumero : ''));
    return {
      id: comptaId,
      type: 'recette',
      date: v.date,
      piece: pieceNum,
      yapla: don.numeroDonateur || '-',
      tiers: tiersNom,
      intervention: don.interventionNumero || 'Aucune / Autre',
      paiement: v.mode || 'CB',
      items: [{
        name: libDon,
        amount: parseFloat(v.montant) || 0,
        category: 'don'
      }],
      total: parseFloat(v.montant) || 0,
      source: 'don',
      donId: don.id,
      versementId: v.id
    };
  },
  save(event) {
    event.preventDefault();
    const id = document.getElementById('donEditId').value;
    const exercice = parseInt(document.getElementById('donExercice').value) || new Date().getFullYear();
    const campagne = document.getElementById('donCampagne').value.trim();
    const interventionNumero = document.getElementById('donIntervention').value;
    const notes = document.getElementById('donNotes').value.trim();
    const recuDemande = this.interetGeneralActif() && document.getElementById('donRecuFiscal').checked;

    const versements = this.versementsTemp.filter(v => (parseFloat(v.montant) || 0) > 0).map(v => ({
      id: v.id || (Date.now() + Math.random()),
      date: v.date,
      montant: parseFloat(v.montant) || 0,
      mode: v.mode,
      notes: v.notes || '',
      comptaId: (v.comptaId !== undefined && v.comptaId !== null && String(v.comptaId) !== '') ? v.comptaId : null
    }));
    if (versements.length === 0) { alert('Au moins un versement avec un montant positif.'); return; }

    let contactId = null;
    let contact = null;
    const contactMode = document.getElementById('donContactMode').value;
    if (contactMode === 'existant') {
      contactId = parseFloat(document.getElementById('donContactId').value);
      if (!contactId) { alert('S\u00e9lectionnez un contact.'); return; }
      contact = Storage.getAdherents().find(a => a.id === contactId);
    } else {
      const prenom = document.getElementById('donNewPrenom').value.trim();
      const nom = document.getElementById('donNewNom').value.trim();
      if (!prenom || !nom) { alert('Pr\u00e9nom et nom obligatoires.'); return; }
      const totalTemp = versements.reduce((s, v) => s + v.montant, 0);
      const r = this.upsertContact({
        prenom: prenom,
        nom: nom,
        email: document.getElementById('donNewEmail').value.trim(),
        tel: document.getElementById('donNewTel').value.trim(),
        montantTotal: totalTemp
      });
      contactId = r.id;
      contact = Storage.getAdherents().find(a => a.id === contactId);
    }

    let interventionId = null;
    if (interventionNumero && typeof Interventions !== 'undefined') {
      const inter = Interventions.getAll().find(i => i.numero === interventionNumero);
      if (inter) interventionId = inter.id;
    }

    const list = this.getAll();
    const existingDon = id ? list.find(d => String(d.id) === String(id)) : null;

    if (existingDon) {
      this._associerComptaVersements(existingDon, versements);
    }

    const data = {
      adherentId: contactId,
      prenom: contact.prenom,
      nom: contact.nom,
      email: contact.email || '',
      tel: contact.tel || '',
      adresse: contact.adresse || '',
      cp: contact.cp || '',
      ville: contact.ville || '',
      pays: contact.pays || 'France',
      exercice: exercice,
      campagne: campagne,
      interventionId: interventionId,
      interventionNumero: interventionNumero || null,
      notes: notes,
      recuDemande: recuDemande,
      versements: versements,
      source: existingDon ? (existingDon.source || 'manuelle') : 'manuelle',
      statut: 'Actif'
    };
    this.recalculerTotaux(data);

    let comptaModifiee = false;
    const entries = this._lireEntriesCompta();

    if (existingDon) {
      const anciensIds = [];
      (existingDon.versements || []).forEach(v => {
        if (v && v.comptaId !== undefined && v.comptaId !== null && String(v.comptaId) !== '') {
          anciensIds.push(String(v.comptaId));
        }
      });
      if (Array.isArray(existingDon.comptaIds)) {
        existingDon.comptaIds.forEach(cid => {
          if (cid !== undefined && cid !== null && String(cid) !== '') {
            anciensIds.push(String(cid));
          }
        });
      }

      const gardesIds = new Set();
      const tiersNom = ((data.prenom || '') + ' ' + (data.nom || '')).trim() || 'Donateur';

      versements.forEach(v => {
        if (v.comptaId !== undefined && v.comptaId !== null && String(v.comptaId) !== '') {
          const cidStr = String(v.comptaId);
          gardesIds.add(cidStr);
          const idxEntry = entries.findIndex(e => e && String(e.id) === cidStr);
          if (idxEntry !== -1) {
            const e = entries[idxEntry];
            e.total = v.montant;
            e.date = v.date;
            e.paiement = v.mode || 'CB';
            e.tiers = tiersNom;
            e.yapla = data.numeroDonateur || e.yapla || '-';
            e.intervention = data.interventionNumero || 'Aucune / Autre';
            if (Array.isArray(e.items) && e.items[0]) {
              e.items[0].amount = v.montant;
            }
            comptaModifiee = true;
          } else {
            v.comptaId = null;
          }
        }
      });

      const idsASupprimer = anciensIds.filter(cidStr => !gardesIds.has(cidStr));
      if (idsASupprimer.length > 0) {
        const setSupp = new Set(idsASupprimer);
        const filteredEntries = entries.filter(e => !e || !setSupp.has(String(e.id)));
        if (filteredEntries.length !== entries.length) {
          entries.length = 0;
          filteredEntries.forEach(x => entries.push(x));
          comptaModifiee = true;
        }
      }

      data.comptaIds = versements
        .map(v => v.comptaId)
        .filter(cid => cid !== undefined && cid !== null && String(cid) !== '');
      data.recetteGeneree = this._estDossierGenere(versements);
      data.recuNumero = existingDon.recuNumero;
      data.recuGenere = existingDon.recuGenere;
      data.dateRecu = existingDon.dateRecu;

      const idx = list.findIndex(d => String(d.id) === String(id));
      if (idx !== -1) {
        list[idx] = { ...list[idx], ...data };
      }
    } else {
      data.id = Date.now() + Math.random();
      data.recuNumero = null;
      data.recuGenere = false;
      data.recetteGeneree = false;
      data.comptaIds = [];
      list.push(data);
    }

    if (comptaModifiee) {
      this._ecrireEntriesCompta(entries);
      if (typeof Compta !== 'undefined' && Compta.render) Compta.render();
    }

    this.saveAll(list);
    this.closeForm();
    this.render();
    if (typeof Adherents !== 'undefined') Adherents.render();
    if (typeof Dashboard !== 'undefined' && Dashboard.render) Dashboard.render();
    BricoBol.updateStorageInfo();
    alert('\u2705 Don enregistr\u00e9.');
  },
  // ---------- Enregistrement automatique de don (depuis mission) ----------
  enregistrerDonAutomatique(options) {
    const opts = options || {};
    const interventionId = opts.interventionId;
    const interventionNumero = opts.interventionNumero;
    const demandeur = opts.demandeur;
    const date = opts.date;
    const mode = opts.mode;
    const montantNum = parseFloat(opts.montant) || 0;
    if (montantNum <= 0) return null;

    const dateDon = date || Utils.todayISO();
    const modePaie = mode || 'Esp\u00e8ces';
    const annee = new Date(dateDon).getFullYear();

    const contacts = Storage.getAdherents();
    let contact = null;

    if (interventionId) {
      const inter = (typeof Interventions !== 'undefined')
        ? Interventions.getAll().find(x => String(x.id) === String(interventionId))
        : null;
      if (inter && inter.adherentId) {
        contact = contacts.find(a => String(a.id) === String(inter.adherentId));
      }
    }

    if (!contact && demandeur) {
      const nomCherche = demandeur.toLowerCase().trim();
      contact = contacts.find(a => {
        const complet = ((a.prenom || '') + ' ' + (a.nom || '')).toLowerCase().trim();
        const inverse = ((a.nom || '') + ' ' + (a.prenom || '')).toLowerCase().trim();
        return complet === nomCherche || inverse === nomCherche;
      });
      if (!contact) {
        const mots = nomCherche.split(/\s+/).filter(m => m.length > 1);
        if (mots.length >= 2) {
          contact = contacts.find(a => {
            const prenom = (a.prenom || '').toLowerCase();
            const nom = (a.nom || '').toLowerCase();
            return mots.every(m => prenom.includes(m) || nom.includes(m));
          });
        }
      }
    }

    const prenom = contact ? (contact.prenom || '') : '';
    const nom = contact ? (contact.nom || '') : (demandeur || 'Adh\u00e9rent');
    const adherentId = contact ? contact.id : null;

    const listDons = this.getAll();
    let donExistant = null;
    if (adherentId) {
      donExistant = listDons.find(d => String(d.adherentId) === String(adherentId) && d.exercice === annee);
    }
    if (!donExistant && (prenom || nom)) {
      donExistant = listDons.find(d =>
        (d.nom || '').toLowerCase().trim() === nom.toLowerCase().trim() &&
        (d.prenom || '').toLowerCase().trim() === prenom.toLowerCase().trim() &&
        d.exercice === annee
      );
    }

    const versementId = Date.now() + Math.random();
    const comptaId = Date.now() + Math.random();
    const nouveauVersement = {
      id: versementId,
      date: dateDon,
      montant: montantNum,
      mode: modePaie,
      notes: ('Don re\u00e7u lors de l\'intervention ' + (interventionNumero || '')).trim(),
      comptaId: comptaId
    };

    const comptaList = this._lireEntriesCompta();
    const pieceNum = this._prochainePiece(comptaList, 'REC');
    const donRef = donExistant || {
      id: null,
      numeroDonateur: '',
      prenom: prenom,
      nom: nom,
      campagne: '',
      interventionNumero: interventionNumero || null
    };
    if (!donRef.interventionNumero && interventionNumero) {
      donRef.interventionNumero = interventionNumero;
    }

    const entry = this._construireRecetteDon(donRef, nouveauVersement, pieceNum, comptaId);
    comptaList.push(entry);
    this._ecrireEntriesCompta(comptaList);

    if (donExistant) {
      donExistant.versements = donExistant.versements || [];
      this._associerComptaVersements(donExistant, donExistant.versements);
      donExistant.versements.push(nouveauVersement);
      if (interventionNumero) donExistant.interventionNumero = interventionNumero;
      donExistant.comptaIds = donExistant.versements
        .map(v => v.comptaId)
        .filter(cid => cid !== undefined && cid !== null && String(cid) !== '');
      donExistant.recetteGeneree = this._estDossierGenere(donExistant.versements);
      this.recalculerTotaux(donExistant);
    } else {
      const n = Storage.getCounter();
      Storage.saveCounter(n + 1);
      const numDon = 'DON-' + String(n).padStart(3, '0');

      const nouveauDon = {
        id: Date.now() + Math.random(),
        numeroDonateur: numDon,
        adherentId: adherentId,
        prenom: prenom,
        nom: nom,
        email: contact ? (contact.email || '') : '',
        tel: contact ? (contact.tel || '') : '',
        adresse: contact ? (contact.adresse || '') : '',
        cp: contact ? (contact.cp || '') : '',
        ville: contact ? (contact.ville || '') : '',
        pays: 'France',
        exercice: annee,
        campagne: 'Campagne annuelle',
        interventionId: interventionId || null,
        interventionNumero: interventionNumero || null,
        notes: ('Don cr\u00e9\u00e9 automatiquement suite \u00e0 l\'intervention ' + (interventionNumero || '')).trim(),
        recuDemande: false,
        recuNumero: null,
        recuGenere: false,
        recetteGeneree: true,
        comptaIds: [comptaId],
        versements: [nouveauVersement],
        source: 'intervention',
        statut: 'Actif'
      };
      this.recalculerTotaux(nouveauDon);
      listDons.push(nouveauDon);
    }

    this.saveAll(listDons);

    this.render();
    if (typeof Compta !== 'undefined' && Compta.render) Compta.render();
    if (typeof Interventions !== 'undefined' && Interventions.render) Interventions.render();
    if (typeof Dashboard !== 'undefined' && Dashboard.render) Dashboard.render();
    BricoBol.updateStorageInfo();

    return { montant: montantNum, pieceNum: pieceNum };
  },
  genererRecettesCompta() {
    if (typeof Compta === 'undefined') { alert('Module Comptabilit\u00e9 non disponible.'); return; }
    const allDons = this.getAll();
    const candidats = [];

    allDons.forEach(d => {
      const vers = Array.isArray(d.versements) ? d.versements : [];
      this._associerComptaVersements(d, vers);
      const sansCompta = vers.filter(v => (parseFloat(v.montant) || 0) > 0 && (!v.comptaId || String(v.comptaId) === ''));
      if (sansCompta.length > 0) {
        candidats.push({ don: d, sansCompta: sansCompta });
      }
    });

    if (candidats.length === 0) { alert('Aucun don \u00e0 transf\u00e9rer.'); return; }
    if (!confirm('Cr\u00e9er les recettes en comptabilit\u00e9 pour ' + candidats.length + ' donateur(s) ?\n\n1 recette par versement non transf\u00e9r\u00e9.')) return;

    const comptaList = this._lireEntriesCompta();
    let created = 0;

    candidats.forEach(item => {
      const d = item.don;
      const vers = Array.isArray(d.versements) ? d.versements : [];
      vers.forEach(v => {
        const m = parseFloat(v.montant) || 0;
        if (m <= 0) return;
        if (v.comptaId !== undefined && v.comptaId !== null && String(v.comptaId) !== '') return;
        const piece = this._prochainePiece(comptaList, 'REC');
        const comptaId = Date.now() + Math.random();
        v.comptaId = comptaId;
        const entry = this._construireRecetteDon(d, v, piece, comptaId);
        comptaList.push(entry);
        created++;
      });
      d.comptaIds = vers
        .map(v => v.comptaId)
        .filter(cid => cid !== undefined && cid !== null && String(cid) !== '');
      d.recetteGeneree = this._estDossierGenere(vers);
    });

    this._ecrireEntriesCompta(comptaList);
    this.saveAll(allDons);
    Compta.render();
    this.render();
    if (typeof Dashboard !== 'undefined' && Dashboard.render) Dashboard.render();
    alert('\u2705 ' + created + ' recette(s) cr\u00e9\u00e9e(s).');
  },
  remove(id) {
    const d = this.getAll().find(x => x.id === id);
    if (!d) return;
    if (!confirm('Supprimer le don de ' + d.prenom + ' ' + d.nom + ' (' + d.montantTotal.toFixed(2) + ' \u20ac) ?\n\nLes recettes comptables li\u00e9es seront supprim\u00e9es.')) return;

    const idsToDelete = new Set();
    if (Array.isArray(d.comptaIds)) {
      d.comptaIds.forEach(cid => {
        if (cid !== undefined && cid !== null && String(cid) !== '') idsToDelete.add(String(cid));
      });
    }
    if (Array.isArray(d.versements)) {
      d.versements.forEach(v => {
        if (v && v.comptaId !== undefined && v.comptaId !== null && String(v.comptaId) !== '') {
          idsToDelete.add(String(v.comptaId));
        }
      });
    }

    if (idsToDelete.size > 0) {
      const entries = this._lireEntriesCompta();
      const filtered = entries.filter(e => !e || !idsToDelete.has(String(e.id)));
      this._ecrireEntriesCompta(filtered);
      if (typeof Compta !== 'undefined' && Compta.render) Compta.render();
    }

    this.saveAll(this.getAll().filter(x => x.id !== id));
    this.render();
    if (typeof Dashboard !== 'undefined' && Dashboard.render) Dashboard.render();
    BricoBol.updateStorageInfo();
  },
  genererRecu(id) {
    const d = this.getAll().find(x => x.id === id);
    if (!d) return;
    if (!this.interetGeneralActif()) {
      alert('⚠️ L\'association n\'est pas reconnue d\'intérêt général.\n\nActivez la reconnaissance dans Paramètres avant de générer un reçu fiscal.');
      return;
    }
    const params = Storage.getParametres();
    const nomAsso = params.nomAssociation || 'Bricobol Aide Solidaire';
    const list = this.getAll().filter(x => x.exercice === d.exercice);
    const rang = list.findIndex(x => x.id === d.id) + 1;
    const numRecu = String(rang).padStart(3, '0') + '/' + d.exercice;
    const html = this._buildRecuHTML(d, numRecu, nomAsso, params);
    const w = window.open('', '_blank');
    if (!w) { alert('Autorisez les popups.'); return; }
    w.document.write(html);
    w.document.close();
    const all = this.getAll();
    const idx = all.findIndex(x => x.id === id);
    if (idx !== -1) {
      all[idx].recuNumero = numRecu;
      all[idx].recuGenere = true;
      all[idx].recuDemande = true;
      all[idx].dateRecu = new Date().toISOString();
      this.saveAll(all);
      this.render();
    }
  },

  _buildRecuHTML(d, numRecu, nomAsso, params) {
    const montantLettres = this._montantEnLettres(d.montantTotal);
    const adresseDonateur = [d.adresse, d.cp, d.ville, d.pays].filter(Boolean).join(', ');
    const adresseAsso = [params.adresseAsso, params.cpAsso, params.villeAsso].filter(Boolean).join(', ');
    const dateJour = new Date().toLocaleDateString('fr-FR');
    return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>Reçu fiscal ${numRecu}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Georgia, serif; max-width: 800px; margin: 30px auto; padding: 30px; color: #000; line-height: 1.5; font-size: 14px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #000; padding-bottom: 20px; margin-bottom: 30px; }
  .asso { font-size: 13px; }
  .asso strong { font-size: 15px; }
  .titre { font-size: 22px; font-weight: bold; text-align: center; margin: 30px 0; text-transform: uppercase; letter-spacing: 2px; }
  .sous-titre { text-align: center; font-size: 12px; font-style: italic; margin-bottom: 40px; }
  .infos { background: #f8f8f8; border: 1px solid #ccc; padding: 20px; margin-bottom: 30px; }
  .infos-row { display: flex; justify-content: space-between; margin: 8px 0; padding: 6px 0; border-bottom: 1px dotted #999; }
  .infos-row:last-child { border-bottom: none; }
  .versements { font-size: 12px; margin-top: 10px; }
  .versements table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  .versements th, .versements td { border: 1px solid #ccc; padding: 4px 8px; text-align: left; }
  .montant-box { background: #fff; border: 2px solid #000; padding: 20px; text-align: center; margin: 30px 0; }
  .montant-chiffres { font-size: 32px; font-weight: bold; margin-bottom: 10px; }
  .montant-lettres { font-style: italic; font-size: 14px; }
  .legal { font-size: 11px; text-align: justify; margin-top: 40px; padding-top: 20px; border-top: 1px solid #ccc; }
  .signature { margin-top: 60px; display: flex; justify-content: space-between; }
  .signature-box { border-top: 1px solid #000; padding-top: 8px; width: 250px; text-align: center; font-size: 12px; }
  .num-recu { font-size: 11px; text-align: right; margin-top: 20px; }
  @media print { body { margin: 0; } .no-print { display: none !important; } }
  .print-btn { position: fixed; top: 20px; right: 20px; padding: 12px 24px; background: #2563eb; color: #fff; border: none; border-radius: 8px; font-size: 14px; font-weight: bold; cursor: pointer; }
</style></head>
<body>
  <button class="print-btn no-print" onclick="window.print()">🖨️ Imprimer / PDF</button>
  <div class="header">
    <div class="asso">
      <strong>${nomAsso}</strong><br>
      ${adresseAsso ? adresseAsso + '<br>' : ''}
      ${params.siretAsso ? 'SIRET : ' + params.siretAsso + '<br>' : ''}
      ${params.rnaAsso ? 'RNA : ' + params.rnaAsso + '<br>' : ''}
      Association loi 1901, reconnue d'intérêt général
    </div>
    <div style="text-align: right; font-size: 12px;">
      Reçu n° <strong>${numRecu}</strong><br>
      Émis le ${dateJour}
    </div>
  </div>
  <div class="titre">Reçu au titre des dons</div>
  <div class="sous-titre">(Article 200 du Code général des impôts)</div>
  <div class="infos">
    <div class="infos-row"><span>Bénéficiaire du reçu :</span><strong>${d.prenom} ${d.nom}</strong></div>
    <div class="infos-row"><span>Adresse :</span><span>${adresseDonateur || '—'}</span></div>
    ${d.email ? `<div class="infos-row"><span>Courriel :</span><span>${d.email}</span></div>` : ''}
    <div class="infos-row"><span>Exercice fiscal :</span><strong>${d.exercice}</strong></div>
    ${d.campagne ? `<div class="infos-row"><span>Campagne :</span><span>${d.campagne}</span></div>` : ''}
    <div class="versements">
      <strong>Détail des versements :</strong>
      <table>
        <tr><th>Date</th><th>Montant</th><th>Mode</th></tr>
        ${(d.versements || []).map(v => `<tr><td>${Utils.formatDate(v.date)}</td><td>${v.montant.toFixed(2)} €</td><td>${v.mode || '—'}</td></tr>`).join('')}
      </table>
    </div>
  </div>
  <div class="montant-box">
    <div class="montant-chiffres">${d.montantTotal.toFixed(2).replace('.', ',')} €</div>
    <div class="montant-lettres">Soit : ${montantLettres}</div>
  </div>
  <p style="text-align: center; font-size: 13px; margin: 30px 0;">
    Je soussigné(e), représentant(e) légal(e) de l'association <strong>${nomAsso}</strong>,<br>
    certifie avoir reçu le montant ci-dessus à titre de don et qu'il ouvre droit<br>
    à la réduction d'impôt prévue à l'article 200 du Code général des impôts.
  </p>
  <div class="legal">
    <strong>Mention légale :</strong> Ce reçu est à conserver par le donateur. Il doit être produit à l'appui de la déclaration de revenus.
    La réduction d'impôt est égale à 66 % du montant des dons dans la limite de 20 % du revenu imposable,
    soit une réduction d'impôt de <strong>${(d.montantTotal * 0.66).toFixed(2).replace('.', ',')} €</strong> pour ce don.
  </div>
  <div class="signature">
    <div class="signature-box">Signature du donateur</div>
    <div class="signature-box">Pour l'association :<br>Le Président</div>
  </div>
  <div class="num-recu">Reçu n° ${numRecu} — ${nomAsso} — Exercice ${d.exercice}</div>
</body></html>`;
  },

  _montantEnLettres(n) {
    const entier = Math.floor(n);
    const centimes = Math.round((n - entier) * 100);
    const units = ['zéro','un','deux','trois','quatre','cinq','six','sept','huit','neuf','dix','onze','douze','treize','quatorze','quinze','seize','dix-sept','dix-huit','dix-neuf'];
    const tens = ['','','vingt','trente','quarante','cinquante','soixante','soixante-dix','quatre-vingt','quatre-vingt-dix'];
    const conv = (x) => {
      if (x < 20) return units[x];
      if (x < 100) { const t = Math.floor(x / 10), u = x % 10; return tens[t] + (u > 0 ? '-' + units[u] : ''); }
      if (x < 1000) { const c = Math.floor(x / 100), r = x % 100; return (c > 1 ? units[c] + ' cent' + (r > 0 ? 's ' : 's ') : 'cent ') + (r > 0 ? conv(r) : ''); }
      return x.toString();
    };
    let result = conv(entier) + ' euro' + (entier > 1 ? 's' : '');
    if (centimes > 0) result += ' et ' + conv(centimes) + ' centime' + (centimes > 1 ? 's' : '');
    return result;
  },

  genererTousRecus() {
    if (!this.interetGeneralActif()) { alert('⚠️ Activez la reconnaissance d\'intérêt général dans Paramètres.'); return; }
    const list = this.getAll().filter(d => d.recuDemande);
    if (list.length === 0) { alert('Aucun don avec reçu demandé.'); return; }
    if (!confirm(`Générer ${list.length} reçu(s) ?\n\nOuvrir dans de nouveaux onglets (autorisez les popups).`)) return;
    list.forEach((d, i) => setTimeout(() => this.genererRecu(d.id), i * 300));
  },

  exportCSV() {
    const list = this.getAll();
    if (list.length === 0) { alert('Aucun don.'); return; }
    const headers = ['Numéro donateur','Prénom','Nom','Email','Téléphone','Adresse','CP','Ville','Pays','Exercice','Campagne','Intervention','Nb versements','Montant total','Source','N° reçu','Compta','Détail versements'];
    let csv = headers.join(';') + '\n';
    list.forEach(d => {
      const detail = (d.versements || []).map(v => `${v.date} ${v.montant.toFixed(2)}€ ${v.mode}`).join(' | ');
      const row = [d.numeroDonateur || '', d.prenom, d.nom, d.email, d.tel, d.adresse, d.cp, d.ville, d.pays, d.exercice, d.campagne || '', d.interventionNumero || '', (d.versements || []).length, d.montantTotal.toFixed(2), d.source || 'manuelle', d.recuNumero || '', d.recetteGeneree ? 'Oui' : 'Non', detail]
        .map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(';');
      csv += row + '\n';
    });
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'dons_bricobol.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  },

  render() {
    const container = document.getElementById('donsListContainer');
    if (!container) return;
    const all = this.getAll();
    const year = parseInt(document.getElementById('donsFilterYear').value) || new Date().getFullYear();
    const q = (document.getElementById('donsSearch').value || '').toLowerCase();

    let list = all.filter(d => d.exercice === year);
    if (q) list = list.filter(d => `${d.prenom} ${d.nom} ${d.email}`.toLowerCase().includes(q));
    list.sort((a, b) => b.montantTotal - a.montantTotal);

    const total = all.filter(d => d.exercice === year).reduce((s, d) => s + d.montantTotal, 0);
    const nb = all.filter(d => d.exercice === year).length;
    const moyen = nb > 0 ? total / nb : 0;
    const aTransferer = all.filter(d => d.exercice === year && !d.recetteGeneree).length;

    const elTotal = document.getElementById('donsStatTotal');
    const elNb = document.getElementById('donsStatNb');
    const elMoyen = document.getElementById('donsStatMoyen');
    const elATransf = document.getElementById('donsStatATransferer');
    if (elTotal) elTotal.textContent = total.toFixed(2) + ' €';
    if (elNb) elNb.textContent = nb;
    if (elMoyen) elMoyen.textContent = moyen.toFixed(2) + ' €';
    if (elATransf) elATransf.textContent = aTransferer;

    if (list.length === 0) {
      container.innerHTML = '<div class="card"><div class="empty-state">Aucun don pour ' + year + '.</div></div>';
      return;
    }

    const ig = this.interetGeneralActif();

    container.innerHTML = list.map(d => {
      const adh = d.adherentId ? Storage.getAdherents().find(a => a.id === d.adherentId) : null;
      const adhLink = adh
        ? `<span class="badge badge-info" style="font-size:.65rem;">${Utils.escapeHtml(adh.numero)} · ${Utils.escapeHtml(adh.type)}</span>`
        : '';
      const comptaBadge = d.recetteGeneree
        ? `<span class="badge badge-success" style="font-size:.65rem;">💶 Compta</span>`
        : `<span class="badge badge-warning" style="font-size:.65rem;">À transférer</span>`;
      const recuBadge = d.recuGenere
        ? `<span class="badge badge-success" style="font-size:.65rem;">📄 ${Utils.escapeHtml(d.recuNumero || '')}</span>`
        : (d.recuDemande ? `<span class="badge badge-info" style="font-size:.65rem;">📄 Reçu à générer</span>` : '');
      const sourceBadge = d.source === 'import-yapla'
        ? `<span class="badge badge-info" style="font-size:.65rem;">Yapla</span>`
        : `<span class="badge badge-neutral" style="font-size:.65rem;">Manuel</span>`;
      const nbV = (d.versements || []).length;
      const interBadge = d.interventionNumero
        ? `<span class="badge" style="font-size:.65rem;background:#fef3c7;color:#92400e;">🛠️ ${Utils.escapeHtml(d.interventionNumero)}</span>` : '';
      const recuBtn = ig
        ? `<button class="btn" style="padding:8px 12px;font-size:.8rem;background:var(--purple);" onclick="Dons.genererRecu(${d.id})">📄</button>`
        : '';

      return `
        <div class="adh-card" style="border-left-color:var(--purple);">
          <div class="adh-card-info">
            <div class="adh-card-name">
              ${Utils.escapeHtml(d.prenom)} ${Utils.escapeHtml(d.nom)}
              <span style="float:right;color:var(--success);font-weight:800;">${d.montantTotal.toFixed(2)} €</span>
            </div>
            <div class="adh-card-details">
              ${nbV} versement${nbV > 1 ? 's' : ''} · ${Utils.escapeHtml(d.email || '—')}<br>
              ${d.campagne ? '📢 ' + Utils.escapeHtml(d.campagne) + ' ' : ''}${interBadge}<br>
              ${sourceBadge} ${adhLink} ${comptaBadge} ${recuBadge}
            </div>
          </div>
          <div class="adh-card-actions">
            ${recuBtn}
            <button class="adh-btn-edit" onclick="Dons.openForm(${d.id})">✏️</button>
            <button class="adh-btn-del" onclick="Dons.remove(${d.id})">🗑️</button>
          </div>
        </div>`;
    }).join('');
  },

  getViewHTML() {
    const currentYear = new Date().getFullYear();
    const years = [];
    for (let y = currentYear + 1; y >= currentYear - 5; y--) years.push(y);
    const optionsYears = years.map(y => `<option value="${y}" ${y === currentYear ? 'selected' : ''}>${y}</option>`).join('');

    return `
      <section class="view" id="view-dons">
        <div class="view-header" style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px;">
          <div><h1>Dons</h1><p>Campagne de dons et reçus fiscaux</p></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-ghost" onclick="Dons.openImport()">📂 Importer Yapla</button>
            <button class="btn btn-ghost" onclick="Dons.exportCSV()">📥 Export CSV</button>
            <button class="btn" onclick="Dons.openForm()">➕ Nouveau don</button>
          </div>
        </div>
        <div class="stats-grid">
          <div class="stat-card success"><div class="stat-label">Total ${currentYear}</div><div class="stat-value" id="donsStatTotal">0,00 €</div><div class="stat-sub">Dons reçus</div></div>
          <div class="stat-card"><div class="stat-label">Donateurs</div><div class="stat-value" id="donsStatNb">0</div><div class="stat-sub">Nombre</div></div>
          <div class="stat-card purple"><div class="stat-label">Don moyen</div><div class="stat-value" id="donsStatMoyen">0,00 €</div><div class="stat-sub">Moyenne</div></div>
          <div class="stat-card warning"><div class="stat-label">À transférer</div><div class="stat-value" id="donsStatATransferer">0</div><div class="stat-sub">En compta</div></div>
        </div>
        <div class="card" style="padding:14px;">
          <div style="display:grid;grid-template-columns:2fr 1fr;gap:8px;margin-bottom:8px;">
            <input type="text" id="donsSearch" placeholder="🔍 Rechercher" oninput="Dons.render()" style="padding:9px;border:1px solid var(--border);border-radius:8px;font-size:.88rem;">
            <select id="donsFilterYear" onchange="Dons.render()" style="padding:9px;border:1px solid var(--border);border-radius:8px;font-size:.88rem;">
              ${optionsYears}
            </select>
          </div>
          <button class="btn btn-success" style="width:100%;" onclick="Dons.genererRecettesCompta()">💰 Transférer les dons en comptabilité</button>
        </div>
        <div id="donsListContainer"></div>
      </section>`;
  },

  getModalsHTML() {
    return `
      <div class="modal" id="donsImportModal">
        <div class="modal-content" style="max-width:520px;">
          <div class="modal-header">
            <h2>Importer la liste des donateurs</h2>
            <button class="close-btn" onclick="Dons.closeImport()">&times;</button>
          </div>
          <div class="modal-body">
            <p style="margin-bottom:14px;color:var(--text-light);font-size:.88rem;">
              Export Yapla « Liste des donateurs » (.xlsx).
            </p>
            <input type="file" id="donsImportFile" accept=".xlsx, .xls">
            <div style="margin-top:14px;display:flex;gap:10px;">
              <button class="btn" style="flex:1;" onclick="Dons.importFromExcel()">📂 Lancer</button>
              <button class="btn btn-ghost" onclick="Dons.closeImport()">Annuler</button>
            </div>
          </div>
        </div>
      </div>

      <div class="modal" id="donFormModal">
        <div class="modal-content" style="max-width:640px;">
          <div class="modal-header">
            <h2 id="donFormTitle">Nouveau don</h2>
            <button class="close-btn" onclick="Dons.closeForm()">&times;</button>
          </div>
          <div class="modal-body">
            <form id="donForm" onsubmit="Dons.save(event)">
              <input type="hidden" id="donEditId">

              <div class="form-group">
                <label>Contact *</label>
                <select id="donContactMode" onchange="Dons.toggleContactMode()" style="margin-bottom:8px;">
                  <option value="existant">Contact existant</option>
                  <option value="nouveau">Nouveau contact</option>
                </select>
              </div>

              <div id="donContactExistantGroup">
                <div class="form-group">
                  <label>Sélectionner un contact</label>
                  <select id="donContactId"></select>
                </div>
              </div>

              <div id="donContactNouveauGroup" style="display:none;">
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                  <div class="form-group"><label>Prénom *</label><input type="text" id="donNewPrenom"></div>
                  <div class="form-group"><label>Nom *</label><input type="text" id="donNewNom"></div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                  <div class="form-group"><label>Email</label><input type="email" id="donNewEmail"></div>
                  <div class="form-group"><label>Téléphone</label><input type="tel" id="donNewTel"></div>
                </div>
              </div>

              <hr style="border:none;border-top:1px solid var(--border);margin:14px 0;">

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="form-group"><label>Exercice fiscal *</label><input type="number" id="donExercice" required></div>
                <div class="form-group">
                  <label>Campagne</label>
                  <select id="donCampagne"></select>
                </div>
              </div>

              <div class="form-group">
                <label>Intervention liée (optionnel)</label>
                <select id="donIntervention"></select>
              </div>

              <div class="form-group" style="margin-top:10px;">
                <label style="display:flex;justify-content:space-between;align-items:center;">
                  <span>Versements *</span>
                  <button type="button" class="btn btn-ghost" style="padding:6px 12px;font-size:.8rem;" onclick="Dons.addVersement()">➕ Ajouter</button>
                </label>
                <div id="donVersementsContainer" style="margin-top:8px;"></div>
                <div style="text-align:right;padding:10px;background:#f0fdf4;border-radius:8px;font-weight:700;color:#166534;">
                  Total : <span id="donTotalAffiche">0.00 €</span>
                </div>
              </div>

              <div class="form-group" id="donRecuGroup" style="padding:12px;background:#f0f9ff;border-radius:10px;border:1px solid #bfdbfe;">
                <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin:0;">
                  <input type="checkbox" id="donRecuFiscal" style="width:auto;">
                  <span><strong>Émettre un reçu fiscal Cerfa 11580</strong><br>
                  <small style="color:var(--text-light);font-weight:400;">Nécessite la reconnaissance d'intérêt général.</small></span>
                </label>
              </div>

              <div class="form-group"><label>Notes (optionnel)</label><textarea id="donNotes" rows="2"></textarea></div>

              <div style="display:flex;gap:10px;margin-top:14px;">
                <button type="submit" class="btn" style="flex:1;">💾 Enregistrer</button>
                <button type="button" class="btn btn-ghost" onclick="Dons.closeForm()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>`;
  },

  onShow() { this.render(); }
};

Router.register({
  view: 'dons',
  title: 'Dons',
  icon: '🎁',
  section: 'Activité',
  order: 4,
  getViewHTML: () => Dons.getViewHTML(),
  getModalsHTML: () => Dons.getModalsHTML(),
  onShow: (params) => Dons.onShow(params)
});
