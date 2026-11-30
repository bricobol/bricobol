// ============================================================
// MODULE : BÉNÉVOLES & FRAIS — Déplacements & Consommables
// ============================================================

const Frais = {

  _fraisPage: 1,
  _sousOnglet: 'deplacements', // 'deplacements' | 'consommables'

  BAREME_DEFAUT: 0.40,
  repartitionTemp: [],
  calculEnCours: false,

  getAll() { return Storage.getDeplacements(); },
  saveAll(list) { Storage.saveDeplacements(list); },

  _getProprietaireId(nom) {
    if (!nom) return '';
    const adh = Storage.getAdherents().find(a => {
      const complet = ((a.prenom || '') + ' ' + (a.nom || '')).toLowerCase().trim();
      return complet === nom.toLowerCase().trim();
    });
    return adh ? String(adh.id) : '';
  },

  getBareme() {
    const p = Storage.getParametres();
    return p.baremeKm || this.BAREME_DEFAUT;
  },

  getCoefficient() {
    const p = (typeof Parametres !== 'undefined' && Parametres.getParam) ? Parametres.getParam() : Storage.getParametres();
    const c = parseFloat(p.coefficientKm);
    return (isNaN(c) || c < 1) ? 1 : c;
  },

  nextNumero() {
    let max = 0;
    this.getAll().forEach(d => {
      const m = /^DEP-(\d+)$/.exec(String(d.numero || ''));
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return 'DEP-' + String(max + 1).padStart(3, '0');
  },

  setSousOnglet(tab) {
    this._sousOnglet = tab;
    const btnDep = document.getElementById('fraisTabDeplacements');
    const btnConso = document.getElementById('fraisTabConsommables');
    if (btnDep) btnDep.classList.toggle('active', tab === 'deplacements');
    if (btnConso) btnConso.classList.toggle('active', tab === 'consommables');
    this.render();
  },

  // ============================================================
  // HELPERS FLUX CONSOMMABLES (SOURCE / REFACTURATION / COMPTA)
  // ============================================================

  _modeleConso(c) {
    if (!c) return { legacy: false, source: 'benevole', montant: 0, refacMode: 'non', refacMontant: 0 };
    if (!c.source) {
      const m = parseFloat(c.montant) || 0;
      if (c.payeur === 'asso') {
        return { legacy: true, source: 'stock', montant: 0, refacMode: 'reference', refacMontant: m };
      }
      return { legacy: true, source: 'benevole', montant: m, refacMode: 'non', refacMontant: 0 };
    }
    const source = (c.source === 'stock' || c.source === 'achat_asso' || c.source === 'benevole') ? c.source : 'benevole';
    const montant = parseFloat(c.montant) || 0;
    const refacMode = (c.refacMode === 'reference' || c.refacMode === 'libre' || c.refacMode === 'non') ? c.refacMode : 'non';
    const refacMontant = (refacMode === 'non') ? 0 : (parseFloat(c.refacMontant) || 0);
    return { legacy: false, source: source, montant: montant, refacMode: refacMode, refacMontant: refacMontant };
  },

  _flux(c) {
    const mod = this._modeleConso(c);
    const list = [];
    if (mod.legacy && c.payeur === 'asso') {
      if (mod.refacMontant > 0 || c.rembourse) {
        list.push({
          type: 'encaisser',
          montant: mod.refacMontant,
          fait: !!c.rembourse,
          date: c.dateRemboursement || '',
          mode: c.modeRemboursement || '',
          piece: c.comptaPiece || '',
          id: c.refacComptaId || c.comptaId || '',
          note: c.noteRemboursement || ''
        });
      }
      return list;
    }
    if (mod.source === 'benevole' && (mod.montant > 0 || c.rembourse)) {
      list.push({
        type: 'remb_benevole',
        montant: mod.montant,
        fait: !!c.rembourse,
        date: c.dateRemboursement || '',
        mode: c.modeRemboursement || '',
        piece: c.comptaPiece || '',
        id: c.comptaId || '',
        note: c.noteRemboursement || ''
      });
    } else if (mod.source === 'achat_asso' && (mod.montant > 0 || c.rembourse)) {
      list.push({
        type: 'achat_asso',
        montant: mod.montant,
        fait: !!c.rembourse,
        date: c.dateRemboursement || '',
        mode: c.modeRemboursement || '',
        piece: c.comptaPiece || '',
        id: c.comptaId || '',
        note: c.noteRemboursement || ''
      });
    }
    if (!mod.legacy && mod.refacMode !== 'non' && (mod.refacMontant > 0 || c.refacRecu)) {
      list.push({
        type: 'encaisser',
        montant: mod.refacMontant,
        fait: !!c.refacRecu,
        date: c.refacDate || '',
        mode: c.refacPaiement || '',
        piece: c.refacComptaPiece || '',
        id: c.refacComptaId || '',
        note: c.refacNote || ''
      });
    }
    return list;
  },

  _libelleSourceConso(c) {
    const mod = this._modeleConso(c);
    if (mod.source === 'stock') return '\uD83D\uDCE6 Stock association';
    if (mod.source === 'achat_asso') return '\uD83C\uDFE2 Achat direct asso';
    return '\uD83D\uDC64 Avanc\u00e9 par b\u00e9n\u00e9vole';
  },

  _libelleFluxAction(fluxType) {
    if (fluxType === 'remb_benevole') return '\u2705 Rembourser';
    if (fluxType === 'achat_asso') return '\uD83D\uDCB8 Enregistrer l\'achat';
    return '\uD83D\uDCB0 Re\u00e7u';
  },

  _libelleFluxTitre(fluxType) {
    if (fluxType === 'remb_benevole') return '\u2705 Rembourser le b\u00e9n\u00e9vole';
    if (fluxType === 'achat_asso') return '\uD83D\uDCB8 Enregistrer l\'achat association';
    return '\uD83D\uDCB0 Encaisser la refacturation adh\u00e9rent';
  },

  _libelleFluxStatut(flux, c) {
    if (flux.type === 'remb_benevole') {
      return flux.fait
        ? '\u2713 Rembours\u00e9' + (c && c.benevoleNom ? ' (' + c.benevoleNom + ')' : '')
        : '\u23F3 \u00C0 rembourser au b\u00e9n\u00e9vole';
    }
    if (flux.type === 'achat_asso') {
      return flux.fait ? '\u2713 Achat asso comptabilis\u00e9' : '\u23F3 Achat asso \u00e0 comptabiliser';
    }
    return flux.fait ? '\u2713 Refacturation re\u00e7ue' : '\u23F3 Refacturation \u00e0 encaisser';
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

  _indexEcriture(entries, id, piece) {
    const list = Array.isArray(entries) ? entries : [];
    if (id !== undefined && id !== null && String(id) !== '') {
      const idxById = list.findIndex(e => e && String(e.id) === String(id));
      if (idxById !== -1) return idxById;
    }
    if (piece) {
      const idxByPiece = list.findIndex(e => e && String(e.piece) === String(piece));
      if (idxByPiece !== -1) return idxByPiece;
    }
    return -1;
  },

  _migrerLigneLegacy(c) {
    if (!c || c.source) return false;
    const m = parseFloat(c.montant) || 0;
    if (c.payeur === 'asso') {
      c.source = 'stock';
      c.montant = 0;
      c.refacMode = 'reference';
      c.refacMontant = m;
      c.refacRecu = !!c.rembourse;
      c.refacDate = c.dateRemboursement || '';
      c.refacPaiement = c.modeRemboursement || '';
      c.refacComptaPiece = c.comptaPiece || '';
      c.refacComptaId = c.refacComptaId || c.comptaId || '';
      c.refacNote = c.noteRemboursement || '';
      c.rembourse = false;
      c.dateRemboursement = '';
      c.modeRemboursement = '';
      c.comptaPiece = '';
      c.comptaId = '';
      c.noteRemboursement = '';
    } else {
      c.source = 'benevole';
      c.payeur = 'benevole';
      c.refacMode = c.refacMode || 'non';
      c.refacMontant = parseFloat(c.refacMontant) || 0;
    }
    return true;
  },

  _majFluxLigne(c, fluxType, patch) {
    this._migrerLigneLegacy(c);
    if (fluxType === 'encaisser') {
      if (patch.fait !== undefined) c.refacRecu = !!patch.fait;
      if (patch.date !== undefined) c.refacDate = patch.date;
      if (patch.mode !== undefined) c.refacPaiement = patch.mode;
      if (patch.piece !== undefined) c.refacComptaPiece = patch.piece;
      if (patch.id !== undefined) c.refacComptaId = patch.id;
      if (patch.note !== undefined) c.refacNote = patch.note;
    } else {
      if (patch.fait !== undefined) c.rembourse = !!patch.fait;
      if (patch.date !== undefined) c.dateRemboursement = patch.date;
      if (patch.mode !== undefined) c.modeRemboursement = patch.mode;
      if (patch.piece !== undefined) c.comptaPiece = patch.piece;
      if (patch.id !== undefined) c.comptaId = patch.id;
      if (patch.note !== undefined) c.noteRemboursement = patch.note;
    }
  },

  _findConso(interventionId, consoId) {
    const inters = (typeof Storage !== 'undefined' && Storage.getInterventions) ? Storage.getInterventions() : [];
    const idxInter = inters.findIndex(i => String(i.id) === String(interventionId));
    if (idxInter === -1) return null;
    const inter = inters[idxInter];
    if (!Array.isArray(inter.fraisConsommables)) return null;
    const idxConso = inter.fraisConsommables.findIndex(c => String(c.id) === String(consoId));
    if (idxConso === -1) return null;
    return { inters: inters, idxInter: idxInter, inter: inter, idxConso: idxConso, c: inter.fraisConsommables[idxConso] };
  },

  _lireEntries() {
    if (typeof Compta !== 'undefined' && Compta.getAll) return Compta.getAll();
    if (typeof Storage !== 'undefined' && Storage.getEntries) return Storage.getEntries();
    return [];
  },

  _ecrireEntries(entries) {
    if (typeof Compta !== 'undefined' && Compta.saveAll) Compta.saveAll(entries);
    else if (typeof Storage !== 'undefined' && Storage.saveEntries) Storage.saveEntries(entries);
  },

  _rafraichirApresConso(avecInterventions) {
    if (typeof Compta !== 'undefined' && Compta.render) Compta.render();
    if (avecInterventions && typeof Interventions !== 'undefined' && Interventions.render) Interventions.render();
    if (typeof Dashboard !== 'undefined' && Dashboard.render) Dashboard.render();
    this.render();
    if (typeof BricoBol !== 'undefined' && BricoBol.updateStorageInfo) BricoBol.updateStorageInfo();
  },
  _enrichirTitresMois(htmlListe, statsParMois) {
    if (!htmlListe || !statsParMois) return htmlListe;
    const marker = '<span style="font-size:.78rem;font-weight:600;color:#64748b;background:#e2e8f0;padding:2px 8px;border-radius:12px;">';
    const sepStart = '<div class="titre-mois-separateur"';
    let pos = 0;
    let out = '';
    while (true) {
      const idxSep = htmlListe.indexOf(sepStart, pos);
      if (idxSep === -1) {
        out += htmlListe.slice(pos);
        break;
      }
      out += htmlListe.slice(pos, idxSep);
      const idxEndDiv = htmlListe.indexOf('</div>', idxSep);
      if (idxEndDiv === -1) {
        out += htmlListe.slice(idxSep);
        break;
      }
      let bloc = htmlListe.slice(idxSep, idxEndDiv + 6);
      let ymMatch = '';
      const keys = Object.keys(statsParMois);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const nomM = Utils.nomMois(k);
        if (nomM && bloc.indexOf(Utils.escapeHtml(nomM)) !== -1) {
          ymMatch = k;
          break;
        }
      }
      if (ymMatch && statsParMois[ymMatch]) {
        const idxBadge = bloc.indexOf(marker);
        if (idxBadge !== -1) {
          const idxBadgeEnd = bloc.indexOf('</span>', idxBadge);
          if (idxBadgeEnd !== -1) {
            bloc = bloc.slice(0, idxBadge) +
              '<span style="font-size:.76rem;font-weight:600;color:#334155;background:#e2e8f0;padding:2px 10px;border-radius:12px;">' +
              statsParMois[ymMatch] +
              '</span>' +
              bloc.slice(idxBadgeEnd + 7);
          }
        }
      }
      out += bloc;
      pos = idxEndDiv + 6;
    }
    return out;
  },
  getAllConsommables() {
    const inters = (typeof Storage !== 'undefined' && Storage.getInterventions) ? Storage.getInterventions() : [];
    const items = [];
    inters.forEach(inter => {
      if (Array.isArray(inter.fraisConsommables) && inter.fraisConsommables.length > 0) {
        inter.fraisConsommables.forEach(c => {
          items.push({
            ...c,
            interventionId: inter.id,
            interventionNumero: inter.numero || 'INT',
            demandeur: inter.demandeur || '',
            dateIntervention: inter.dateRealisee || inter.datePrevue || inter.dateCreation || ''
          });
        });
      }
    });
    return items;
  },

  getFilteredConsommables() {
    const q = (document.getElementById('fraisSearch') ? document.getElementById('fraisSearch').value : '').toLowerCase();
    const filtre = document.getElementById('fraisFilterStatut') ? document.getElementById('fraisFilterStatut').value : '';
    return this.getAllConsommables().filter(c => {
      const flux = this._flux(c);
      if (q) {
        const pieces = flux.map(fl => fl.piece).filter(Boolean).join(' ');
        const hay = [c.nom, c.typeChoisi, c.fournisseur, c.benevoleNom, c.interventionNumero, c.demandeur, c.comptaPiece, c.refacComptaPiece, pieces].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const hasAttente = flux.some(fl => !fl.fait);
      const hasBenevAttente = flux.some(fl => !fl.fait && fl.type === 'remb_benevole');
      const hasAssoAttente = flux.some(fl => !fl.fait && (fl.type === 'encaisser' || fl.type === 'achat_asso'));
      const allDone = flux.length > 0 && flux.every(fl => fl.fait);
      if (filtre === 'a_rembourser') {
        if (!hasAttente) return false;
      } else if (filtre === 'benevole_attente') {
        if (!hasBenevAttente) return false;
      } else if (filtre === 'asso_attente') {
        if (!hasAssoAttente) return false;
      } else if (filtre === 'rembourse') {
        if (!allDone) return false;
      }
      return true;
    });
  },
  getFiltered() {
    const q = (document.getElementById('fraisSearch') ? document.getElementById('fraisSearch').value : '').toLowerCase();
    const filtre = document.getElementById('fraisFilterStatut') ? document.getElementById('fraisFilterStatut').value : '';
    return this.getAll().filter(f => {
      if (q) {
        const hay = [f.numero, f.benevole, f.vehiculeProprietaireNom, f.motif, f.trajet].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filtre === 'a_rembourser' && f.rembourse) return false;
      if (filtre === 'rembourse' && !f.rembourse) return false;
      return true;
    });
  },

  render() {
    const container = document.getElementById('fraisListContainer');
    if (!container) return;

    // Badge en attente sur l'onglet Consommables
    const tousConsos = this.getAllConsommables();
    const nbConsoAttente = tousConsos.reduce((s, c) => s + this._flux(c).filter(fl => !fl.fait).length, 0);
    const badgeTab = document.getElementById('fraisBadgeConsoAttente');
    if (badgeTab) {
      if (nbConsoAttente > 0) {
        badgeTab.textContent = nbConsoAttente;
        badgeTab.style.display = 'inline-block';
      } else {
        badgeTab.style.display = 'none';
      }
    }

    const btnNouveau = document.getElementById('fraisBtnNouveauDeplacement');
    const btnAchatStock = document.getElementById('fraisBtnAchatStock');
    const btnAjoutConso = document.getElementById('fraisBtnAjoutConso');

    if (this._sousOnglet === 'consommables') {
      if (btnNouveau) btnNouveau.style.display = 'none';
      if (btnAchatStock) btnAchatStock.style.display = 'inline-block';
      if (btnAjoutConso) btnAjoutConso.style.display = 'inline-block';
      this._renderSousOngletConsommables(container, tousConsos);
    } else {
      if (btnNouveau) btnNouveau.style.display = 'inline-block';
      if (btnAchatStock) btnAchatStock.style.display = 'none';
      if (btnAjoutConso) btnAjoutConso.style.display = 'none';
      this._renderSousOngletDeplacements(container);
    }
  },

  _renderSousOngletDeplacements(container) {
    const all = this.getAll();
    const filteredStatut = this.getFiltered();

    const aRembourser = all.filter(f => !f.rembourse).reduce((s, f) => s + (f.montant || 0), 0);
    const totalKm = all.reduce((s, f) => s + (f.km || 0), 0);
    const totalRembourse = all.filter(f => f.rembourse).reduce((s, f) => s + (f.montant || 0), 0);

    const elStat1Label = document.getElementById('fraisStat1Label');
    const elStat1Val = document.getElementById('fraisStatARembourser');
    const elStat1Sub = document.getElementById('fraisStat1Sub');
    if (elStat1Label) elStat1Label.textContent = '\u00C0 rembourser';
    if (elStat1Val) elStat1Val.textContent = aRembourser.toFixed(2) + ' \u20ac';
    if (elStat1Sub) elStat1Sub.textContent = 'Total en attente';

    const elStat2Label = document.getElementById('fraisStat2Label');
    const elStat2Val = document.getElementById('fraisStatKm');
    const elStat2Sub = document.getElementById('fraisStat2Sub');
    if (elStat2Label) elStat2Label.textContent = 'Kilom\u00e9trage';
    if (elStat2Val) elStat2Val.textContent = totalKm.toFixed(0) + ' km';
    if (elStat2Sub) elStat2Sub.textContent = 'Total parcouru';

    const elStat3Label = document.getElementById('fraisStat3Label');
    const elStat3Val = document.getElementById('fraisStatNb');
    const elStat3Sub = document.getElementById('fraisStat3Sub');
    if (elStat3Label) elStat3Label.textContent = 'D\u00e9placements';
    if (elStat3Val) elStat3Val.textContent = all.length;
    if (elStat3Sub) elStat3Sub.textContent = 'Total enregistr\u00e9';

    const elStat4Label = document.getElementById('fraisStat4Label');
    const elStat4Val = document.getElementById('fraisStatTotal');
    const elStat4Sub = document.getElementById('fraisStat4Sub');
    if (elStat4Label) elStat4Label.textContent = 'D\u00e9j\u00e0 rembours\u00e9';
    if (elStat4Val) elStat4Val.textContent = totalRembourse.toFixed(2) + ' \u20ac';
    if (elStat4Sub) elStat4Sub.textContent = 'Cumul historique';

    const vue = 'frais_dep';
    const getDateDep = f => f.date || '';
    const barreHtml = Utils.barreListeHTML({
      vue: vue,
      list: filteredStatut,
      getDate: getDateDep,
      onchange: 'Frais.render()',
      defautTri: 'recent',
      avecMois: true
    });

    const filteredMois = Utils.filtrerParMois(filteredStatut, vue, getDateDep);
    const triees = Utils.trierListe(filteredMois, vue, f => f.date || '', 'recent');
    const pagin = Utils.paginerListe(triees, vue);

    const cnt = document.getElementById('fraisCount');
    if (cnt) cnt.textContent = filteredMois.length + ' d\u00e9placement' + (filteredMois.length > 1 ? 's' : '') + ' \u00b7 Bar\u00e8me : ' + this.getBareme().toFixed(2) + ' \u20ac/km';

    if (triees.length === 0) {
      container.innerHTML = '<div class="card" style="padding:12px;margin-bottom:10px;">' + barreHtml + '</div>' +
        '<div class="card"><div class="empty-state">Aucun d\u00e9placement. Cliquez sur \u00ab \u2795 Nouveau d\u00e9placement \u00bb.</div></div>';
      return;
    }

    const moisAgg = {};
    filteredMois.forEach(f => {
      const d = getDateDep(f);
      if (d && d.length >= 7) {
        const ym = d.substring(0, 7);
        if (!moisAgg[ym]) moisAgg[ym] = { nb: 0, remb: 0 };
        moisAgg[ym].nb += 1;
        if (!f.rembourse) {
          moisAgg[ym].remb += (parseFloat(f.montant) || 0);
        }
      }
    });

    const statsParMois = {};
    Object.keys(moisAgg).forEach(ym => {
      const st = moisAgg[ym];
      statsParMois[ym] = st.nb + ' d\u00e9p.' + (st.nb > 1 ? 's' : '') + ' \u00b7 \u00C0 rembourser : ' + st.remb.toFixed(2) + ' \u20ac';
    });

    const listeBrute = Utils.rendreListeAvecMois({
      pageItems: pagin.pageItems,
      allFilteredList: filteredMois,
      getDate: getDateDep,
      renderItem: f => this.renderCard(f),
      estTriParDate: true
    });

    const listeHtml = this._enrichirTitresMois(listeBrute, statsParMois);
    const bandeauHtml = Utils.paginationBandeauHTML(vue, pagin, 'Frais.render()');

    container.innerHTML = '<div class="card" style="padding:12px;margin-bottom:10px;">' + barreHtml + '</div>' +
      listeHtml +
      bandeauHtml;
  },  _renderSousOngletConsommables(container, tousConsos) {
    const filteredStatut = this.getFilteredConsommables();

    let benevolesAttente = 0;
    let achatsAssoAttente = 0;
    let aEncaisserAttente = 0;
    let totalValide = 0;

    filteredStatut.forEach(c => {
      this._flux(c).forEach(fl => {
        const m = parseFloat(fl.montant) || 0;
        if (fl.fait) {
          totalValide += m;
        } else if (fl.type === 'remb_benevole') {
          benevolesAttente += m;
        } else if (fl.type === 'achat_asso') {
          achatsAssoAttente += m;
        } else if (fl.type === 'encaisser') {
          aEncaisserAttente += m;
        }
      });
    });

    const elStat1Label = document.getElementById('fraisStat1Label');
    const elStat1Val = document.getElementById('fraisStatARembourser');
    const elStat1Sub = document.getElementById('fraisStat1Sub');
    if (elStat1Label) elStat1Label.textContent = '\uD83D\uDC64 B\u00e9n\u00e9voles \u00e0 rembourser';
    if (elStat1Val) elStat1Val.textContent = benevolesAttente.toFixed(2) + ' \u20ac';
    if (elStat1Sub) elStat1Sub.textContent = 'D\u00e9penses b\u00e9n\u00e9voles en attente';

    const elStat2Label = document.getElementById('fraisStat2Label');
    const elStat2Val = document.getElementById('fraisStatKm');
    const elStat2Sub = document.getElementById('fraisStat2Sub');
    if (elStat2Label) elStat2Label.textContent = '\uD83D\uDCB0 \u00C0 encaisser (adh\u00e9rents)';
    if (elStat2Val) elStat2Val.textContent = aEncaisserAttente.toFixed(2) + ' \u20ac';
    if (elStat2Sub) elStat2Sub.textContent = 'Refacturations en attente';

    const elStat3Label = document.getElementById('fraisStat3Label');
    const elStat3Val = document.getElementById('fraisStatNb');
    const elStat3Sub = document.getElementById('fraisStat3Sub');
    if (elStat3Label) elStat3Label.textContent = '\uD83C\uDFE2 Achats asso en attente';
    if (elStat3Val) elStat3Val.textContent = achatsAssoAttente.toFixed(2) + ' \u20ac';
    if (elStat3Sub) elStat3Sub.textContent = filteredStatut.length + ' article' + (filteredStatut.length > 1 ? 's' : '') + ' filtr\u00e9' + (filteredStatut.length > 1 ? 's' : '');

    const elStat4Label = document.getElementById('fraisStat4Label');
    const elStat4Val = document.getElementById('fraisStatTotal');
    const elStat4Sub = document.getElementById('fraisStat4Sub');
    if (elStat4Label) elStat4Label.textContent = '\u2705 D\u00e9j\u00e0 valid\u00e9 compta';
    if (elStat4Val) elStat4Val.textContent = totalValide.toFixed(2) + ' \u20ac';
    if (elStat4Sub) elStat4Sub.textContent = 'D\u00e9penses et recettes enregistr\u00e9es';

    const vue = 'frais_conso';
    const getDateConso = c => c.dateIntervention || '';
    const barreHtml = Utils.barreListeHTML({
      vue: vue,
      list: filteredStatut,
      getDate: getDateConso,
      onchange: 'Frais.render()',
      defautTri: 'recent',
      avecMois: true
    });

    const filteredMois = Utils.filtrerParMois(filteredStatut, vue, getDateConso);
    const triees = Utils.trierListe(filteredMois, vue, c => c.dateIntervention || '', 'recent');
    const pagin = Utils.paginerListe(triees, vue);

    const cnt = document.getElementById('fraisCount');
    if (cnt) cnt.textContent = filteredMois.length + ' article' + (filteredMois.length > 1 ? 's' : '') + ' consommable' + (filteredMois.length > 1 ? 's' : '');

    if (triees.length === 0) {
      container.innerHTML = '<div class="card" style="padding:12px;margin-bottom:10px;">' + barreHtml + '</div>' +
        '<div class="card"><div class="empty-state">Aucun consommable enregistr\u00e9. Les consommables sont saisis lors de la validation des interventions dans \u00ab Missions \u00bb.</div></div>';
      return;
    }

    const moisAgg = {};
    filteredMois.forEach(c => {
      const d = getDateConso(c);
      if (d && d.length >= 7) {
        const ym = d.substring(0, 7);
        if (!moisAgg[ym]) moisAgg[ym] = { nb: 0, cout: 0, refac: 0 };
        moisAgg[ym].nb += 1;
        const mod = this._modeleConso(c);
        const coutArticle = mod.montant > 0
          ? mod.montant
          : ((mod.source === 'stock' && mod.refacMontant > 0) ? mod.refacMontant : 0);
        moisAgg[ym].cout += coutArticle;
        if (mod.refacMode !== 'non') {
          moisAgg[ym].refac += mod.refacMontant;
        }
      }
    });

    const statsParMois = {};
    Object.keys(moisAgg).forEach(ym => {
      const st = moisAgg[ym];
      statsParMois[ym] = st.nb + ' art.' + (st.nb > 1 ? 's' : '') + ' \u00b7 Co\u00fbt : ' + st.cout.toFixed(2) + ' \u20ac \u00b7 \u00C0 refacturer : ' + st.refac.toFixed(2) + ' \u20ac';
    });

    const listeBrute = Utils.rendreListeAvecMois({
      pageItems: pagin.pageItems,
      allFilteredList: filteredMois,
      getDate: getDateConso,
      renderItem: c => this.renderConsommableCard(c),
      estTriParDate: true
    });

    const listeHtml = this._enrichirTitresMois(listeBrute, statsParMois);
    const bandeauHtml = Utils.paginationBandeauHTML(vue, pagin, 'Frais.render()');

    container.innerHTML = '<div class="card" style="padding:12px;margin-bottom:10px;">' + barreHtml + '</div>' +
      listeHtml +
      bandeauHtml;
  },  renderConsommableCard(c) {
    const mod = this._modeleConso(c);
    const flux = this._flux(c);
    const hasPending = flux.some(fl => !fl.fait);
    const allDone = flux.length > 0 && !hasPending;
    const statutClass = allDone ? 'success' : (hasPending ? 'warning' : 'neutral');
    const borderColor = allDone ? '#16a34a' : (hasPending ? '#f59e0b' : '#94a3b8');

    const sourceBadge = '<span class="badge" style="background:#e2e8f0;color:#1e293b;margin-right:4px;">' + Utils.escapeHtml(this._libelleSourceConso(c)) + '</span>';

    const fluxBadges = flux.length === 0
      ? '<span class="badge" style="background:#f1f5f9;color:#475569;">\u2139\uFE0F Aucun mouvement financier</span>'
      : flux.map(fl => {
          const stText = Utils.escapeHtml(this._libelleFluxStatut(fl, c)) + ' (' + fl.montant.toFixed(2) + ' \u20ac)';
          const piecePart = fl.piece ? ' \u00b7 ' + Utils.escapeHtml(fl.piece) : '';
          if (fl.fait) {
            return '<span class="badge badge-success" style="margin-right:4px;">' + stText + piecePart + '</span>';
          }
          const bg = fl.type === 'remb_benevole' ? '#fef3c7' : (fl.type === 'achat_asso' ? '#e0f2fe' : '#fed7aa');
          const fg = fl.type === 'remb_benevole' ? '#92400e' : (fl.type === 'achat_asso' ? '#075985' : '#9a3412');
          return '<span class="badge" style="background:' + bg + ';color:' + fg + ';margin-right:4px;">' + stText + '</span>';
        }).join('');

    const montantsHeader = [];
    if (mod.montant > 0) {
      const lblCo = mod.source === 'achat_asso' ? 'Co\u00fbt asso' : 'Avance b\u00e9n\u00e9vole';
      montantsHeader.push(lblCo + ' : <strong>' + mod.montant.toFixed(2) + ' \u20ac</strong>');
    }
    if (mod.refacMode !== 'non' && mod.refacMontant > 0) {
      montantsHeader.push('Refacturation : <strong>' + mod.refacMontant.toFixed(2) + ' \u20ac</strong>');
    }
    const headerAmountHtml = montantsHeader.length > 0
      ? montantsHeader.join(' <span style="color:var(--text-light);font-weight:400;">|</span> ')
      : '<span style="color:var(--text-light);font-size:.9rem;">0.00 \u20ac</span>';

    const tiersLine = mod.source === 'benevole'
      ? '\uD83D\uDC64 Avanc\u00e9 par : <strong>' + Utils.escapeHtml(c.benevoleNom || 'B\u00e9n\u00e9vole') + '</strong>'
      : (mod.source === 'achat_asso'
          ? '\uD83C\uDFE2 Achat direct par l\'association'
          : '\uD83D\uDCE6 Pr\u00e9lev\u00e9 sur stock association');

    const datesCompta = flux.filter(fl => fl.fait && fl.date).map(fl => {
      return '\uD83D\uDCC5 ' + Utils.escapeHtml(fl.piece || fl.type) + ' le ' + Utils.formatDate(fl.date) + (fl.mode ? ' (' + Utils.escapeHtml(fl.mode) + ')' : '');
    }).join(' \u00b7 ');

    const actionButtons = flux.map(fl => {
      if (!fl.fait) {
        const btnStyle = fl.type === 'remb_benevole'
          ? 'background:var(--success);color:#fff;'
          : (fl.type === 'achat_asso' ? 'background:#0284c7;color:#fff;' : 'background:#ea580c;color:#fff;');
        return '<button class="btn" style="' + btnStyle + 'font-size:.8rem;padding:6px 10px;white-space:nowrap;" onclick="event.stopPropagation();Frais.openRembourseConsommableModal(\'' + Utils.escapeHtml(String(c.interventionId)) + '\', \'' + Utils.escapeHtml(String(c.id)) + '\', \'' + fl.type + '\')">' +
          Utils.escapeHtml(this._libelleFluxAction(fl.type)) + ' (' + fl.montant.toFixed(2) + ' \u20ac)</button>';
      }
      const shortCancel = fl.type === 'remb_benevole' ? 'Annuler remb.' : (fl.type === 'achat_asso' ? 'Annuler achat' : 'Annuler re\u00e7u');
      return '<button class="btn btn-warning" style="font-size:.76rem;padding:5px 9px;white-space:nowrap;" onclick="event.stopPropagation();Frais.annulerRembourseConsommable(\'' + Utils.escapeHtml(String(c.interventionId)) + '\', \'' + Utils.escapeHtml(String(c.id)) + '\', \'' + fl.type + '\')" title="Annuler l\'\u00e9criture compta">' +
        '\u21A9\uFE0F ' + shortCancel + '</button>';
    }).join('');

    return '<div class="adh-card statut-' + statutClass + '" style="border-left:5px solid ' + borderColor + ';margin-bottom:8px;cursor:pointer;" onclick="Frais.openConsommableDetail(\'' + Utils.escapeHtml(String(c.interventionId)) + '\', \'' + Utils.escapeHtml(String(c.id)) + '\')">' +
      '<div class="adh-card-info">' +
        '<div class="adh-card-name" style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">' +
          '<div>' +
            '<span class="adh-card-numero" style="background:#f1f5f9;color:#0f172a;padding:2px 6px;border-radius:4px;font-size:.78rem;">\uD83E\uDDF0 ' + Utils.escapeHtml(c.interventionNumero || 'INT') + '</span> ' +
            '<strong>' + Utils.escapeHtml(c.nom || c.typeChoisi || 'Consommable') + '</strong>' +
            (c.quantite ? ' <small style="color:var(--text-light);">(\u00d7' + Utils.escapeHtml(String(c.quantite)) + ')</small>' : '') +
          '</div>' +
          '<div style="font-size:1.02rem;color:#0f172a;">' + headerAmountHtml + '</div>' +
        '</div>' +
        '<div class="adh-card-details" style="margin-top:6px;font-size:.85rem;line-height:1.55;">' +
          tiersLine + '<br>' +
          '\uD83D\uDEE0\uFE0F Intervention : <strong>' + Utils.escapeHtml(c.interventionNumero) + '</strong> \u2014 ' + Utils.escapeHtml(c.demandeur || 'Demandeur') + ' \u00b7 \uD83D\uDCC5 ' + Utils.formatDate(c.dateIntervention) + '<br>' +
          (c.fournisseur ? '\uD83C\uDFEA Fournisseur : <em>' + Utils.escapeHtml(c.fournisseur) + '</em><br>' : '') +
          '<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:4px;align-items:center;">' + sourceBadge + fluxBadges + '</div>' +
          (datesCompta ? '<div style="margin-top:3px;font-size:.8rem;color:var(--text-light);">' + datesCompta + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="adh-card-actions" style="display:flex;flex-direction:row;align-items:center;gap:6px;justify-content:flex-end;flex-wrap:wrap;">' +
        actionButtons +
        '<button class="adh-btn-edit" onclick="event.stopPropagation();Frais.openConsommableEditModal(\'' + Utils.escapeHtml(String(c.interventionId)) + '\', \'' + Utils.escapeHtml(String(c.id)) + '\')" title="Modifier le consommable">\u270F\uFE0F</button>' +
        '<button class="adh-btn-del" onclick="event.stopPropagation();Frais.supprimerConsommable(\'' + Utils.escapeHtml(String(c.interventionId)) + '\', \'' + Utils.escapeHtml(String(c.id)) + '\')" title="Supprimer">\uD83D\uDDD1\uFE0F</button>' +
      '</div>' +
    '</div>';
  },
  _trajetDetaille(f) {
    const inter = f.interventions || [];
    if (inter.length > 0 && typeof inter[0] === 'object' && inter[0].numero) {
      const morceaux = inter.map(r => {
        let s = Utils.escapeHtml(r.numero);
        let nom = r.nom;
        let type = r.type;
        if ((!nom || !type) && typeof Interventions !== 'undefined') {
          const info = Interventions.getAll().find(x => x.numero === r.numero);
          if (info) {
            if (!nom) nom = info.demandeur;
            if (!type) type = info.type;
          }
        }
        const details = [];
        if (nom) details.push(Utils.escapeHtml(nom));
        if (type) details.push(Utils.escapeHtml(type));
        if (details.length > 0) s += ' (' + details.join(' · ') + ')';
        return s;
      });
      return 'Domicile → ' + morceaux.join(' → ') + ' → Domicile';
    }
    return Utils.escapeHtml(f.trajet || '—');
  },

  renderCard(f) {
    const statut = f.rembourse ? 'success' : 'warning';
    const badge = f.rembourse ? '<span class="badge badge-success">Remboursé</span>' : '<span class="badge badge-warning">À rembourser</span>';
    const nbInter = (f.interventions || []).length;
    const infoInter = nbInter > 0 ? ` · <strong>${nbInter} intervention${nbInter > 1 ? 's' : ''}</strong>${nbInter > 1 ? ' (prorata)' : ''}` : '';
    const trajetAffiche = this._trajetDetaille(f);
    const _pVeh = (typeof Storage !== 'undefined' && Storage.getParametres) ? Storage.getParametres() : {};
    const _defVeh = _pVeh.vehiculeDefautNom || '';
    let _propVeh = f.vehiculeProprietaireNom || '';
    if ((!_propVeh || _propVeh === f.benevole) && _defVeh) _propVeh = _defVeh;
    return `
      <div class="adh-card statut-${statut}" onclick="Frais.openDetail(${f.id})">
        <div class="adh-card-info">
          <div class="adh-card-name">
            <span class="adh-card-numero">${Utils.escapeHtml(f.numero)}</span>
            ${_propVeh && _propVeh !== f.benevole ? '\uD83D\uDE97 <strong>' + Utils.escapeHtml(_propVeh) + '</strong> <small style="color:var(--text-light);font-weight:400;">\u2190 ' + Utils.escapeHtml(f.benevole || '\u2014') + '</small>' : '\uD83D\uDE97 <strong>' + Utils.escapeHtml(_propVeh || f.benevole || '\u2014') + '</strong>'} \u00b7 ${f.km} km
          </div>
          <div class="adh-card-details">
            📅 ${Utils.formatDate(f.date)} · 🚗 ${trajetAffiche}<br>
            💶 <strong>${(f.montant || 0).toFixed(2)} €</strong>${infoInter}<br>
            ${badge} ${f.motif ? '· ' + Utils.escapeHtml(f.motif) : ''}
            ${f.comptaPiece ? ' · 💰 ' + Utils.escapeHtml(f.comptaPiece) : ''}
          </div>
        </div>
        <div class="adh-card-actions">
          ${!f.rembourse ? `<button style="background:var(--success);color:#fff;border:none;border-radius:8px;padding:8px;cursor:pointer;min-width:36px;height:36px;" onclick="event.stopPropagation();Frais.openRembourseModal(${f.id})" title="Marquer remboursé">✅</button>` : ''}
          <button class="adh-btn-edit" onclick="event.stopPropagation();Frais.openForm(${f.id})" title="Modifier">✏️</button>
          <button class="adh-btn-del" onclick="event.stopPropagation();Frais.remove(${f.id})" title="Supprimer">🗑️</button>
        </div>
      </div>`;
  },

  openForm(id = null) {
    this._fraisPage = 1;
    const form = document.getElementById('fraisForm');
    form.reset();
    document.getElementById('fraisEditId').value = '';
    this.repartitionTemp = [];
    this.refreshBenevolesFraisList();
    this.refreshInterventionsList();

    const _pVeh = (typeof Storage !== 'undefined' && Storage.getParametres) ? Storage.getParametres() : {};
    const _champVehInit = document.getElementById('fraisVehiculeProprietaire');
    if (_champVehInit && !_champVehInit.value && _pVeh.vehiculeDefautNom) { _champVehInit.value = _pVeh.vehiculeDefautNom; }
    const baremeEl = document.getElementById('fraisBaremeAffiche');
    if (baremeEl) baremeEl.textContent = this.getBareme().toFixed(2);
    const statut = document.getElementById('fraisCalcStatut');
    if (statut) statut.innerHTML = '';

    if (id) {
      const f = this.getAll().find(x => x.id === id);
      if (!f) return;
      document.getElementById('fraisFormTitle').textContent = 'Modifier ' + f.numero;
      document.getElementById('fraisEditId').value = f.id;
      document.getElementById('fraisDate').value = f.date || '';
      document.getElementById('fraisBenevole').value = f.benevole || '';
      document.getElementById('fraisVehiculeProprietaire').value = f.vehiculeProprietaireNom || '';
      document.getElementById('fraisKm').value = f.km || '';
      document.getElementById('fraisTrajet').value = f.trajet || '';
      document.getElementById('fraisMotif').value = f.motif || '';
      document.getElementById('fraisNotes').value = f.notes || '';
      document.getElementById('fraisRembourse').checked = !!f.rembourse;
      if (Array.isArray(f.interventions) && f.interventions.length > 0 && typeof f.interventions[0] === 'object') {
        this.repartitionTemp = f.interventions.map(i => ({ ...i }));
      }
    } else {
      document.getElementById('fraisFormTitle').textContent = 'Nouveau déplacement';
      document.getElementById('fraisDate').value = Utils.todayISO();
    }
    this.renderRepartition();
    this.updateMontant();
    document.getElementById('fraisFormModal').classList.add('active');
  },

  closeForm() { document.getElementById('fraisFormModal').classList.remove('active'); },

  refreshBenevolesFraisList() {
    const dl = document.getElementById('benevolesFraisList');
    if (!dl) return;
    const list = Storage.getAdherents().filter(a => 
      a.type === 'Bénévole' || (a.type === 'Adhérent bénéficiaire' && a.aussiBenevole === true)
    );
    dl.innerHTML = list.map(b => `<option value="${Utils.escapeHtml(b.prenom + ' ' + b.nom)}"></option>`).join('');
  },

  refreshInterventionsList() {
    const sel = document.getElementById('fraisInterventions');
    if (!sel) return;
    if (typeof Interventions === 'undefined') return;
    const parPage = 10;
    const inter = Interventions.getAll().sort((a, b) => {
      const da = a.datePrevue || a.dateCreation || '9999-12-31';
      const db = b.datePrevue || b.dateCreation || '9999-12-31';
      return db.localeCompare(da);
    });
    const total = inter.length;
    const totalPages = Math.max(1, Math.ceil(total / parPage));
    if (this._fraisPage > totalPages) this._fraisPage = totalPages;
    if (this._fraisPage < 1) this._fraisPage = 1;
    const start = (this._fraisPage - 1) * parPage;
    const pageList = inter.slice(start, start + parPage);
    const selected = (this.repartitionTemp || []).map(r => r.numero);
    const adhs = (typeof Storage !== 'undefined' && Storage.getAdherents) ? Storage.getAdherents() : [];
    const getVille = (i) => {
      let adh = null;
      if (i.adherentId) adh = adhs.find(a => String(a.id) === String(i.adherentId));
      if (!adh && i.demandeur) {
        const nomC = i.demandeur.toLowerCase().trim();
        adh = adhs.find(a => {
          const t = ((a.prenom || '') + ' ' + (a.nom || '')).toLowerCase().trim();
          const t2 = ((a.nom || '') + ' ' + (a.prenom || '')).toLowerCase().trim();
          return t === nomC || t2 === nomC;
        });
      }
      if (!adh) return '';
      const v = (adh.ville || '').trim();
      const cp = (adh.cp || '').trim();
      const isNum = v !== '' && v.split('').every(ch => ch >= '0' && ch <= '9');
      if (v && !isNum) return v;
      if (cp) return cp;
      return v;
    };
    sel.innerHTML = pageList.map(i => {
      const dateStr = i.datePrevue ? (() => { const d = i.datePrevue.split('-'); return d[2] + '/' + d[1] + '/' + d[0].slice(2); })() : 'A pl.';
      const ville = getVille(i);
      const villeStr = ville ? ' - ' + ville : '';
      const numCourt = (i.numero || '').replace(/^INT-?/, '');
      const petit = window.innerWidth < 600;
      const mots = (i.demandeur || '').split(' ');
      const majs = mots.filter(w => w.length > 1 && w === w.toUpperCase());
      const pren = mots.filter(w => majs.indexOf(w) < 0);
      const nomAff = (petit && majs.length && pren.length) ? pren[0].charAt(0) + '. ' + majs.join(' ') : (i.demandeur || '');
      const villeAff = petit ? ville.replace(/^Saint-/, 'St-').replace(/^Sainte-/, 'Ste-') : ville;
      const dateAff = petit ? dateStr.replace(/\/\d\d$/, '') : dateStr;
      const isSel = selected.includes(i.numero) ? ' selected' : '';
      const t = (i.type || '');
      let typeAbbr = '';
      if (t.indexOf('Bricolage') >= 0) typeAbbr = 'PB';
      else if (t.indexOf('Entretien') >= 0) typeAbbr = 'Entr';
      else if (t.indexOf('Manutention') >= 0) typeAbbr = 'Manu';
      else if (t.indexOf('Num') >= 0) typeAbbr = 'Num';
      else if (t.indexOf('lectro') >= 0) typeAbbr = 'Elec';
      else if (t.indexOf('Cueillette') >= 0) typeAbbr = 'Cueil';
      const typeStr = typeAbbr ? ' (' + typeAbbr + ')' : '';
      const typeFull = typeAbbr ? ({PB:'Petit Bricolage',Entr:'Entretien',Manu:'Manutention',Num:'Numérique',Elec:'Électroménager',Cueil:'Cueillette'}[typeAbbr] || t) : t;
      const fraisI = (typeof Interventions !== 'undefined' && Interventions.getFraisForIntervention) ? Interventions.getFraisForIntervention(i.numero) : null;
      let indicateur = '';
      let titleIndic = '';
      if (fraisI && !fraisI.incomplet) { indicateur = '🚗 '; titleIndic = 'Frais de route créés'; }
      else if (i.statut === 'terminee' || i.statut === 'planifiee') { indicateur = '⚠️ '; titleIndic = 'Frais à créer'; }
      else { titleIndic = 'Pas de frais (demande)'; }
      const title = titleIndic + (typeFull ? ' | ' + typeFull : '') + (ville ? ' | ' + ville : '');
      return '<option value="' + Utils.escapeHtml(i.numero) + '"' + isSel + ' title="' + Utils.escapeHtml(title) + '">' + indicateur + Utils.escapeHtml(numCourt) + ' \u00B7 ' + Utils.escapeHtml(nomAff) + ' \u00B7 ' + dateAff + (typeAbbr ? ' \u00B7 ' + typeAbbr : '') + (villeAff ? ' \u00B7 ' + Utils.escapeHtml(villeAff) : '') + '</option>';
    }).join('');
    const info = document.getElementById('fraisInterventionsInfo');
    if (info) info.textContent = 'Page ' + this._fraisPage + ' / ' + totalPages + ' (' + total + ' interventions)';
  },

  _changerPage(delta) {
    this._fraisPage = (this._fraisPage || 1) + delta;
    this.refreshInterventionsList();
  },

  syncRepartitionFromSelect() {
    const sel = document.getElementById('fraisInterventions');
    if (!sel) return;
    const selected = Array.from(sel.selectedOptions).map(o => o.value);
    const pageActuelle = Array.from(sel.options).map(o => o.value);
    const anciens = new Set((this.repartitionTemp || []).map(r => r.numero));
    const resultat = new Set();
    for (const n of anciens) { if (!pageActuelle.includes(n)) resultat.add(n); }
    for (const n of selected) resultat.add(n);
    const newRep = Array.from(resultat).map(num => {
      const existing = this.repartitionTemp.find(r => r.numero === num);
      return existing || { numero: num, kmIndividuel: 0, part: 0 };
    });
    this.repartitionTemp = newRep;
    const _champVeh = document.getElementById('fraisVehiculeProprietaire');
    if (_champVeh && !_champVeh.value.trim()) {
      for (const _num of Array.from(resultat)) {
        const _inter = Interventions.getAll().find(x => x.numero === _num);
        if (_inter && _inter.vehiculeProprietaireNom) { _champVeh.value = _inter.vehiculeProprietaireNom; break; }
      }
    }
    this.renderRepartition();
    this.updateMontant();
    this._majDetail();
  },

  _majDetail() {
    const div = document.getElementById('fraisInterventionDetail');
    if (!div) return;
    const sel = document.getElementById('fraisInterventions');
    if (!sel) return;
    const nums = (this.repartitionTemp || []).map(r => r.numero);
    if (nums.length === 0) { div.style.display = 'none'; return; }
    const adhs = (typeof Storage !== 'undefined' && Storage.getAdherents) ? Storage.getAdherents() : [];
    const lignes = nums.map(num => {
      const i = Interventions.getAll().find(x => x.numero === num);
      if (!i) return num;
      let adh = null;
      if (i.adherentId) adh = adhs.find(a => String(a.id) === String(i.adherentId));
      if (!adh && i.demandeur) {
        const nomC = i.demandeur.toLowerCase().trim();
        adh = adhs.find(a => {
          const t = ((a.prenom || '') + ' ' + (a.nom || '')).toLowerCase().trim();
          const t2 = ((a.nom || '') + ' ' + (a.prenom || '')).toLowerCase().trim();
          return t === nomC || t2 === nomC;
        });
      }
      const ville = adh ? ((adh.ville || '').trim() || (adh.cp || '').trim()) : '';
      const dateStr = i.datePrevue ? Utils.formatDate(i.datePrevue) : 'a planifier';
      return '\uD83D\uDCCC ' + i.numero + ' \u00B7 ' + (i.demandeur || '') + ' \u00B7 ' + (i.type || '') + ' \u00B7 ' + dateStr + (ville ? ' \u00B7 ' + ville : '');
    });
    div.innerHTML = lignes.join('<br>');
    div.style.display = 'block';
  },

  renderRepartition() {
    const container = document.getElementById('fraisRepartitionContainer');
    if (!container) return;
    if (this.repartitionTemp.length === 0) {
      container.innerHTML = '<div style="padding:10px;color:var(--text-light);font-size:.85rem;text-align:center;border:1px dashed var(--border);border-radius:8px;">Sélectionnez au moins une intervention ci-dessus pour activer la répartition au prorata.</div>';
      return;
    }
    let html = '<div style="font-size:.8rem;color:var(--text-light);margin-bottom:8px;">Distance individuelle (si l\'intervention avait été seule).</div>';
    this.repartitionTemp.forEach((r, i) => {
      html += `
        <div style="display:grid;grid-template-columns:1fr 100px 90px;gap:8px;align-items:center;padding:8px;border:1px solid var(--border);border-radius:8px;margin-bottom:6px;background:var(--bg-alt);">
          <div style="font-size:.82rem;font-weight:600;">${Utils.escapeHtml(r.numero)}</div>
          <input type="number" step="0.1" min="0" placeholder="km seul" value="${r.kmIndividuel || ''}" oninput="Frais.setKmIndividuel(${i}, this.value)" style="padding:6px;border:1px solid var(--border);border-radius:6px;font-size:.85rem;">
          <div id="fraisPart_${i}" style="text-align:right;font-weight:700;font-size:.88rem;color:var(--accent);">${(r.part || 0).toFixed(2)} €</div>
        </div>`;
    });
    container.innerHTML = html;
  },

  setKmIndividuel(i, val) {
    this.repartitionTemp[i].kmIndividuel = parseFloat(val) || 0;
    this.updateMontant();
  },

  updateMontant() {
    const kmTotal = parseFloat(document.getElementById('fraisKm').value) || 0;
    const bareme = this.getBareme();
    const coutReel = kmTotal * bareme;
    const totalKmInd = this.repartitionTemp.reduce((s, r) => s + (r.kmIndividuel || 0), 0);

    if (totalKmInd > 0) {
      this.repartitionTemp.forEach(r => {
        r.part = (r.kmIndividuel / totalKmInd) * coutReel;
      });
    } else {
      this.repartitionTemp.forEach(r => { r.part = 0; });
    }

    const el = document.getElementById('fraisMontant');
    if (el) el.value = coutReel.toFixed(2) + ' €';

    this.repartitionTemp.forEach((r, i) => {
      const partEl = document.getElementById('fraisPart_' + i);
      if (partEl) partEl.textContent = (r.part || 0).toFixed(2) + ' €';
    });

    const rec = document.getElementById('fraisRecapProrata');
    if (rec) {
      if (this.repartitionTemp.length === 0) {
        rec.style.display = 'none';
      } else if (totalKmInd === 0) {
        rec.style.display = 'block';
        rec.innerHTML = `<div style="font-size:.82rem;color:var(--warning);">💡 Saisissez les distances individuelles pour calculer la répartition.</div>`;
      } else {
        rec.style.display = 'block';
        const sommeParts = this.repartitionTemp.reduce((s, r) => s + r.part, 0);
        const economie = totalKmInd * bareme - coutReel;
        const pctEco = (totalKmInd * bareme) > 0 ? ((economie / (totalKmInd * bareme)) * 100).toFixed(0) : 0;
        rec.innerHTML = `
          <div style="background:#f0f9ff;border:1px solid #bfdbfe;border-radius:10px;padding:12px;font-size:.82rem;">
            <div style="font-weight:700;margin-bottom:6px;color:#1e40af;">📊 Récapitulatif du prorata</div>
            <div>Coût réel de la tournée : <strong>${coutReel.toFixed(2)} €</strong> (${kmTotal} km × ${bareme.toFixed(2)} €)</div>
            <div>Total virtuel (si séparés) : <strong>${(totalKmInd * bareme).toFixed(2)} €</strong> (${totalKmInd} km)</div>
            <div style="margin-top:6px;padding-top:6px;border-top:1px solid #bfdbfe;">
              Économie totale : <strong style="color:var(--success);">${economie.toFixed(2)} €</strong> (${pctEco} %)
            </div>
            <div style="margin-top:6px;font-size:.78rem;color:var(--text-light);">
              Vérification : somme des parts = ${sommeParts.toFixed(2)} € ✓
            </div>
          </div>`;
      }
    }
  },

  async geocode(adresse) {
    if (!adresse) return null;
    try {
      const urlFR = `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(adresse)}&limit=1`;
      const resFR = await fetch(urlFR);
      if (resFR.ok) {
        const dataFR = await resFR.json();
        if (dataFR.features && dataFR.features.length > 0) {
          const coords = dataFR.features[0].geometry.coordinates;
          console.log('✅ BAN géocodé :', adresse, '→', coords);
          return [coords[0], coords[1]];
        }
      }
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(adresse)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data && data.length > 0) {
          console.log('✅ Nominatim géocodé :', adresse);
          return [parseFloat(data[0].lon), parseFloat(data[0].lat)];
        }
      }
      console.warn('❌ Adresse introuvable :', adresse);
      return null;
    } catch (e) {
      console.error('Geocode error:', adresse, e);
      return null;
    }
  },

  async routeDetail(points) {
    if (points.length < 2) return { kmBrut: 0, kmApplique: 0, coef: 1, dureeMin: 0 };
    try {
      const coords = points.map(p => `${p[0]},${p[1]}`).join(';');
      const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=false`;
      const res = await fetch(url);
      const data = await res.json();
      if (data && data.routes && data.routes[0]) {
        const kmBrut = data.routes[0].distance / 1000;
        const dureeMin = Math.round((data.routes[0].duration || 0) / 60);
        const coef = this.getCoefficient();
        const kmApplique = kmBrut * coef;
        return { kmBrut, kmApplique, coef, dureeMin };
      }
      return { kmBrut: 0, kmApplique: 0, coef: 1, dureeMin: 0 };
    } catch (e) {
      console.error('Route error:', e);
      return { kmBrut: 0, kmApplique: 0, coef: 1, dureeMin: 0 };
    }
  },

  async route(points) {
    const det = await this.routeDetail(points);
    return det.kmApplique;
  },

  async calculerDistances() {
    if (this.calculEnCours) return;
    const statut = document.getElementById('fraisCalcStatut');
    const setStatut = (msg, color = 'var(--text-light)') => {
      if (statut) statut.innerHTML = `<span style="color:${color};">${msg}</span>`;
    };

    const benevoleNom = document.getElementById('fraisBenevole').value.trim();
    if (!benevoleNom) { alert('Sélectionnez d\'abord un bénévole.'); return; }
    const benevole = Storage.getAdherents().find(a => 
      a.type === 'Bénévole' && 
      `${a.prenom} ${a.nom}`.toLowerCase() === benevoleNom.toLowerCase()
    );
    if (!benevole) { alert('Bénévole introuvable dans l\'annuaire.'); return; }

    const adresseDepart = benevole.adresseDepart || 
      [benevole.adresse, benevole.cp, benevole.ville, benevole.pays].filter(Boolean).join(', ');
    if (!adresseDepart) { alert('Le bénévole n\'a pas d\'adresse renseignée.'); return; }

    if (this.repartitionTemp.length === 0) {
      alert('Sélectionnez au moins une intervention.');
      return;
    }

    this.calculEnCours = true;
    setStatut('⏳ Géocodage de l\'adresse de départ...', 'var(--accent)');

    const coordsDepart = await this.geocode(adresseDepart);
    if (!coordsDepart) {
      setStatut('❌ Impossible de géocoder l\'adresse de départ : ' + adresseDepart, 'var(--danger)');
      this.calculEnCours = false;
      return;
    }

    const arrets = [];
    const problemes = [];

    for (let i = 0; i < this.repartitionTemp.length; i++) {
      const r = this.repartitionTemp[i];
      setStatut(`⏳ Géocodage ${i + 1}/${this.repartitionTemp.length} : ${r.numero}...`, 'var(--accent)');

      const inter = (typeof Interventions !== 'undefined')
        ? Interventions.getAll().find(x => x.numero === r.numero)
        : null;
      if (!inter) {
        arrets.push(null);
        problemes.push(`${r.numero} : intervention introuvable`);
        continue;
      }

      let adresseArret = null;
      let adh = null;

      if (inter.adherentId) {
        adh = Storage.getAdherents().find(a => a.id === inter.adherentId);
      }

      if (!adh && inter.demandeur) {
        const nomCherche = inter.demandeur.toLowerCase().trim();
        adh = Storage.getAdherents().find(a => {
          const nomComplet = `${a.prenom || ''} ${a.nom || ''}`.toLowerCase().trim();
          const nomInverse = `${a.nom || ''} ${a.prenom || ''}`.toLowerCase().trim();
          return nomComplet === nomCherche || nomInverse === nomCherche;
        });
        if (!adh) {
          const mots = nomCherche.split(/\s+/).filter(m => m.length > 1);
          if (mots.length >= 2) {
            adh = Storage.getAdherents().find(a => {
              const prenom = (a.prenom || '').toLowerCase();
              const nom = (a.nom || '').toLowerCase();
              return mots.every(m => prenom.includes(m) || nom.includes(m));
            });
          }
        }
      }

      if (adh) {
        adresseArret = [adh.adresse, adh.cp, adh.ville].filter(Boolean).join(', ');
      }

      if (!adresseArret && inter.description) {
        const match = inter.description.match(/Adresse\s*:\s*([^\n]+)/i);
        if (match && match[1]) adresseArret = match[1].trim();
      }

      if (!adresseArret) {
        arrets.push(null);
        problemes.push(`${r.numero} : adresse introuvable pour "${inter.demandeur}"`);
        continue;
      }

      await new Promise(resolve => setTimeout(resolve, 300));
      const coords = await this.geocode(adresseArret);
      arrets.push(coords);
      if (!coords) problemes.push(`${r.numero} : géocodage échoué (${adresseArret})`);
    }

    const pointsTournee = [coordsDepart, ...arrets.filter(Boolean), coordsDepart];
    setStatut('🚗 Calcul de l\'itinéraire complet...', 'var(--accent)');
    const detTournee = await this.routeDetail(pointsTournee);
    const kmTotal = Math.round(detTournee.kmApplique);

    for (let i = 0; i < arrets.length; i++) {
      if (!arrets[i]) { this.repartitionTemp[i].kmIndividuel = 0; continue; }
      setStatut(`🚗 Trajet individuel ${i + 1}/${arrets.length}...`, 'var(--accent)');
      await new Promise(resolve => setTimeout(resolve, 200));
      const kmInd = await this.route([coordsDepart, arrets[i], coordsDepart]);
      this.repartitionTemp[i].kmIndividuel = Math.round(kmInd);
    }

    document.getElementById('fraisKm').value = kmTotal;
    const _kmd = document.getElementById("fraisKmDetail");
    if (_kmd && detTournee) _kmd.textContent = "📐 Calcul brut : " + detTournee.kmBrut.toFixed(1) + " km · appliqué ×" + detTournee.coef.toFixed(2) + " = " + detTournee.kmApplique.toFixed(1) + " km · ⏱️ ≈ " + detTournee.dureeMin + " min";
    if (!document.getElementById('fraisTrajet').value) {
      document.getElementById('fraisTrajet').value = 'Départ → ' + this.repartitionTemp.map(r => r.numero).join(' → ') + ' → Retour';
    }
    this.renderRepartition();
    this.updateMontant();

    const nbManquants = arrets.filter(a => a === null).length;
    setStatut(
      `✅ Calcul terminé : ${kmTotal} km (${this.repartitionTemp.length} interventions)` +
      (nbManquants > 0 ? ` — ⚠️ ${nbManquants} adresse(s) introuvable(s)` : ''),
      nbManquants > 0 ? 'var(--warning)' : 'var(--success)'
    );

    if (problemes.length > 0) {
      setTimeout(() => {
        alert('⚠️ Problèmes détectés :\n\n' + problemes.join('\n'));
      }, 500);
    }

    this.calculEnCours = false;
  },

  save(event) {
    event.preventDefault();
    const id = document.getElementById('fraisEditId').value;
    const km = parseFloat(document.getElementById('fraisKm').value) || 0;
    const bareme = this.getBareme();
    const coutReel = km * bareme;

    const data = {
      date: document.getElementById('fraisDate').value,
      benevole: document.getElementById('fraisBenevole').value.trim(),
      vehiculeProprietaireId: this._getProprietaireId(document.getElementById('fraisVehiculeProprietaire').value.trim() || document.getElementById('fraisBenevole').value.trim()),
      vehiculeProprietaireNom: document.getElementById('fraisVehiculeProprietaire').value.trim() || document.getElementById('fraisBenevole').value.trim(),
      km,
      trajet: document.getElementById('fraisTrajet').value.trim(),
      motif: document.getElementById('fraisMotif').value.trim(),
      notes: document.getElementById('fraisNotes').value.trim(),
      rembourse: document.getElementById('fraisRembourse').checked,
      montant: coutReel,
      bareme,
      interventions: this.repartitionTemp.map(r => ({
        numero: r.numero,
        kmIndividuel: r.kmIndividuel || 0,
        part: r.part || 0
      }))
    };
    if (!data.benevole || km <= 0) { alert('Bénévole et kilométrage obligatoires.'); return; }

    const list = this.getAll();
    if (id) {
      const idx = list.findIndex(f => String(f.id) === String(id));
      if (idx !== -1) list[idx] = { ...list[idx], ...data };
    } else {
      list.push({ id: Date.now(), numero: this.nextNumero(), ...data });
    }
    this.saveAll(list);
    this.closeForm();
    this.render();
    if (typeof Dashboard !== 'undefined' && Dashboard.render) Dashboard.render();
    BricoBol.updateStorageInfo();
  },

  remove(id) {
    const f = this.getAll().find(x => x.id === id);
    if (!f) return;
    if (!confirm(`Supprimer le déplacement ${f.numero} ?`)) return;
    this.saveAll(this.getAll().filter(x => x.id !== id));
    this.render();
    this.closeDetail();
    BricoBol.updateStorageInfo();
  },

  // ============================================================
  // REMBOURSEMENT DÉPLACEMENT KILOMÉTRIQUE
  // ============================================================

  openRembourseModal(id) {
    const f = this.getAll().find(x => x.id === id);
    if (!f) return;

    if (f.rembourse) {
      alert(`ℹ️ Ce déplacement est déjà remboursé${f.dateRemboursement ? ' le ' + Utils.formatDate(f.dateRemboursement) : ''}.\n\nPour modifier, supprimez l'écriture comptable associée et annulez le remboursement manuellement.`);
      return;
    }

    document.getElementById('fraisRembId').value = id;
    document.getElementById('fraisRembBenevole').textContent = f.benevole;
    document.getElementById('fraisRembMontant').textContent = (f.montant || 0).toFixed(2) + ' €';
    document.getElementById('fraisRembDate').value = Utils.todayISO();
    document.getElementById('fraisRembMode').value = 'Espèces';
    document.getElementById('fraisRembNotes').value = '';

    document.getElementById('fraisRembourseModal').classList.add('active');
  },

  closeRembourseModal() {
    document.getElementById('fraisRembourseModal').classList.remove('active');
  },

  confirmerRembourse(event) {
    event.preventDefault();
    const id = parseInt(document.getElementById('fraisRembId').value);
    const f = this.getAll().find(x => x.id === id);
    if (!f) { alert('Déplacement introuvable.'); return; }
    if (f.rembourse) { alert('Ce déplacement est déjà remboursé.'); this.closeRembourseModal(); return; }

    const dateRemb = document.getElementById('fraisRembDate').value;
    const mode = document.getElementById('fraisRembMode').value;
    const note = document.getElementById('fraisRembNotes').value.trim();
    const montant = f.montant || 0;

    if (montant <= 0) { alert('Le montant du déplacement est nul, impossible de rembourser.'); return; }

    // 1) Créer l'écriture compta (dépense)
    const comptaList = (typeof Compta !== 'undefined') ? Compta.getAll() : Storage.getEntries();
    const comptaId = Date.now() + Math.random();
    const piece = this._prochainePiece(comptaList, 'DEP');

    const entry = {
      id: comptaId,
      type: 'depense',
      date: dateRemb,
      piece,
      yapla: '-',
      tiers: f.benevole,
      intervention: 'Aucune / Autre',
      paiement: mode,
      items: [{ name: '🚗 Remboursement frais de route', amount: montant, category: 'variable' }],
      total: montant,
      source: 'frais-remboursement',
      notes: note || ''
    };
    comptaList.push(entry);
    if (typeof Compta !== 'undefined') Compta.saveAll(comptaList);
    else Storage.saveEntries(comptaList);

    // 2) Marquer le déplacement comme remboursé
    const list = this.getAll();
    const idx = list.findIndex(x => x.id === id);
    if (idx !== -1) {
      list[idx].rembourse = true;
      list[idx].dateRemboursement = dateRemb;
      list[idx].modeRemboursement = mode;
      list[idx].noteRemboursement = note;
      list[idx].comptaId = comptaId;
      list[idx].comptaPiece = piece;
      this.saveAll(list);
    }

    // 3) Rafraîchir
    if (typeof Compta !== 'undefined') Compta.render();
    if (typeof Dashboard !== 'undefined' && Dashboard.render) Dashboard.render();
    this.render();
    this.closeRembourseModal();
    this.closeDetail();
    BricoBol.updateStorageInfo();

    alert(`✅ Remboursement enregistré.\n\n💶 ${montant.toFixed(2)} € — ${mode}\n💰 Écriture compta : ${piece}`);
  },

  // ============================================================
  // VALIDATION & REMBOURSEMENT CONSOMMABLES (POUR LA COMPTA)
  // ============================================================

  openRembourseConsommableModal(interventionId, consoId, fluxType) {
    const found = this._findConso(interventionId, consoId);
    if (!found) {
      alert('Intervention ou consommable introuvable.');
      return;
    }
    const inter = found.inter;
    const conso = found.c;
    const flux = this._flux(conso);
    let fl = fluxType ? flux.find(x => x.type === fluxType) : flux.find(x => !x.fait);
    if (!fl && flux.length > 0) fl = flux[0];
    if (!fl) {
      alert('Aucune op\u00e9ration comptable en attente sur cet article.');
      return;
    }
    if (fl.fait) {
      alert('Cette op\u00e9ration est d\u00e9j\u00e0 valid\u00e9e en comptabilit\u00e9 (' + (fl.piece || 'pi\u00e8ce enregistr\u00e9e') + ').');
      return;
    }

    document.getElementById('fraisConsoRembInterId').value = inter.id;
    document.getElementById('fraisConsoRembConsoId').value = conso.id;
    const fluxInput = document.getElementById('fraisConsoRembFlux');
    if (fluxInput) fluxInput.value = fl.type;

    document.getElementById('fraisConsoRembTitre').textContent = this._libelleFluxTitre(fl.type);

    if (fl.type === 'remb_benevole') {
      document.getElementById('fraisConsoRembSousTitre').textContent = 'Remboursement de frais avanc\u00e9s pour l\'intervention ' + (inter.numero || '');
      document.getElementById('fraisConsoRembBeneficiaire').textContent = conso.benevoleNom || 'B\u00e9n\u00e9vole';
      document.getElementById('fraisConsoRembMode').value = 'Virement';
    } else if (fl.type === 'achat_asso') {
      document.getElementById('fraisConsoRembSousTitre').textContent = 'Achat direct association pour l\'intervention ' + (inter.numero || '');
      document.getElementById('fraisConsoRembBeneficiaire').textContent = conso.fournisseur || 'Fournisseur / Association';
      document.getElementById('fraisConsoRembMode').value = 'CB';
    } else {
      document.getElementById('fraisConsoRembSousTitre').textContent = 'Encaissement refacturation adh\u00e9rent sur l\'intervention ' + (inter.numero || '');
      document.getElementById('fraisConsoRembBeneficiaire').textContent = (inter.demandeur || 'Adh\u00e9rent') + ' \u2192 Compte Association';
      document.getElementById('fraisConsoRembMode').value = 'Esp\u00e8ces';
    }

    document.getElementById('fraisConsoRembArticle').textContent = (conso.nom || conso.typeChoisi || 'Article') + (conso.fournisseur ? ' (' + conso.fournisseur + ')' : '');
    document.getElementById('fraisConsoRembMontant').textContent = (fl.montant || 0).toFixed(2) + ' \u20ac';
    document.getElementById('fraisConsoRembDate').value = Utils.todayISO();
    document.getElementById('fraisConsoRembNotes').value = '';

    const btn = document.getElementById('fraisConsoRembBtnValider');
    if (btn) {
      if (fl.type === 'remb_benevole') {
        btn.textContent = '\uD83D\uDCBE Valider et cr\u00e9er la d\u00e9pense (DEP)';
      } else if (fl.type === 'achat_asso') {
        btn.textContent = '\uD83D\uDCBE Enregistrer la d\u00e9pense asso (DEP)';
      } else {
        btn.textContent = '\uD83D\uDCBE Valider l\'encaissement (REC)';
      }
    }

    document.getElementById('fraisConsommableRembourseModal').classList.add('active');
  },

  closeRembourseConsommableModal() {
    const m = document.getElementById('fraisConsommableRembourseModal');
    if (m) m.classList.remove('active');
  },

  confirmerRembourseConsommable(event) {
    event.preventDefault();
    const interId = document.getElementById('fraisConsoRembInterId').value;
    const consoId = document.getElementById('fraisConsoRembConsoId').value;
    const fluxInput = document.getElementById('fraisConsoRembFlux');
    const requestedFlux = fluxInput ? fluxInput.value : '';
    const dateRemb = document.getElementById('fraisConsoRembDate').value;
    const mode = document.getElementById('fraisConsoRembMode').value;
    const note = document.getElementById('fraisConsoRembNotes').value.trim();

    const found = this._findConso(interId, consoId);
    if (!found) { alert('Intervention ou consommable introuvable.'); return; }

    const inters = found.inters;
    const inter = found.inter;
    const c = found.c;

    this._migrerLigneLegacy(c);

    const flux = this._flux(c);
    const fl = requestedFlux ? flux.find(x => x.type === requestedFlux) : flux.find(x => !x.fait);
    if (!fl) { alert('Op\u00e9ration comptable introuvable sur cet article.'); return; }
    if (fl.fait) { alert('Cette op\u00e9ration est d\u00e9j\u00e0 valid\u00e9e.'); this.closeRembourseConsommableModal(); return; }

    const montant = parseFloat(fl.montant) || 0;
    if (montant <= 0) { alert('Le montant est nul.'); return; }

    const comptaList = this._lireEntries();
    const comptaId = Date.now() + Math.random();
    const libArticle = (c.nom || c.typeChoisi || 'Consommable') + (c.fournisseur ? ' (' + c.fournisseur + ')' : '');

    let pieceNum = '';
    let entry = null;

    if (fl.type === 'remb_benevole') {
      pieceNum = this._prochainePiece(comptaList, 'DEP');
      entry = {
        id: comptaId,
        type: 'depense',
        date: dateRemb || Utils.todayISO(),
        piece: pieceNum,
        yapla: '-',
        tiers: c.benevoleNom || 'B\u00e9n\u00e9vole',
        intervention: inter.numero || 'Aucune',
        paiement: mode,
        items: [{
          name: '\uD83E\uDDF0 ' + libArticle,
          amount: montant,
          category: 'variable'
        }],
        total: montant,
        source: 'consommable-remboursement',
        notes: note || ('Remboursement consommable intervention ' + (inter.numero || ''))
      };
    } else if (fl.type === 'achat_asso') {
      pieceNum = this._prochainePiece(comptaList, 'DEP');
      entry = {
        id: comptaId,
        type: 'depense',
        date: dateRemb || Utils.todayISO(),
        piece: pieceNum,
        yapla: '-',
        tiers: c.fournisseur || 'Fournisseur',
        intervention: inter.numero || 'Aucune',
        paiement: mode,
        items: [{
          name: '\uD83E\uDDF0 Achat consommable : ' + libArticle,
          amount: montant,
          category: 'variable'
        }],
        total: montant,
        source: 'consommable-achat',
        notes: note || ('Achat consommable association intervention ' + (inter.numero || ''))
      };
    } else {
      pieceNum = this._prochainePiece(comptaList, 'REC');
      entry = {
        id: comptaId,
        type: 'recette',
        date: dateRemb || Utils.todayISO(),
        piece: pieceNum,
        yapla: '-',
        tiers: inter.demandeur || 'Association',
        intervention: inter.numero || 'Aucune',
        paiement: mode,
        items: [{
          name: '\uD83E\uDDF0 Fourniture mat\u00e9riel / consommable : ' + libArticle,
          amount: montant,
          category: 'vente'
        }],
        total: montant,
        source: 'consommable-recette',
        notes: note || ('Consommable refactur\u00e9 sur intervention ' + (inter.numero || ''))
      };
    }

    comptaList.push(entry);
    this._ecrireEntries(comptaList);

    this._majFluxLigne(c, fl.type, {
      fait: true,
      date: dateRemb || Utils.todayISO(),
      mode: mode,
      piece: pieceNum,
      id: comptaId,
      note: note
    });

    Storage.saveInterventions(inters);
    this.closeRembourseConsommableModal();
    this._rafraichirApresConso(true);

    const actionMsg = fl.type === 'remb_benevole'
      ? 'Remboursement b\u00e9n\u00e9vole valid\u00e9'
      : (fl.type === 'achat_asso' ? 'Achat association enregistr\u00e9' : 'Encaissement refacturation valid\u00e9');
    alert('\u2705 ' + actionMsg + '.\n\n\uD83D\uDCB6 ' + montant.toFixed(2) + ' \u20ac \u2014 ' + mode + '\n\uD83D\uDCB0 \u00C9criture compta : ' + pieceNum);
  },

  // ============================================================
  // FICHE DETAIL & GESTION DU CONSOMMABLE (MODIFIER / ANNULER / SUPPRIMER)
  // ============================================================

  openConsommableDetail(interventionId, consoId) {
    const found = this._findConso(interventionId, consoId);
    if (!found) return;
    const inter = found.inter;
    const c = found.c;
    const mod = this._modeleConso(c);
    const flux = this._flux(c);
    const hasPending = flux.some(fl => !fl.fait);
    const allDone = flux.length > 0 && !hasPending;

    const statutBadge = allDone
      ? '<span class="badge badge-success">\u2713 Tout valid\u00e9 compta</span>'
      : (hasPending
          ? '<span class="badge badge-warning">\u23F3 Op\u00e9ration(s) en attente</span>'
          : '<span class="badge" style="background:#f1f5f9;color:#475569;">\u2139\uFE0F Sans mouvement</span>');

    const body = document.getElementById('fraisConsommableDetailBody');
    if (!body) return;

    const fluxRowsHtml = flux.length === 0
      ? '<p style="font-size:.85rem;color:var(--text-light);">Aucun mouvement financier attendu pour cet article.</p>'
      : flux.map(fl => {
          const titreFl = fl.type === 'remb_benevole'
            ? '\uD83D\uDC64 Remboursement b\u00e9n\u00e9vole (' + Utils.escapeHtml(c.benevoleNom || 'B\u00e9n\u00e9vole') + ')'
            : (fl.type === 'achat_asso'
                ? '\uD83C\uDFE2 D\u00e9pense achat association'
                : '\uD83D\uDCB0 Encaissement refacturation adh\u00e9rent');
          if (fl.fait) {
            return '<div style="background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:10px;margin-bottom:8px;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
                '<strong style="color:#166534;">' + titreFl + '</strong>' +
                '<span class="badge badge-success">\u2713 ' + fl.montant.toFixed(2) + ' \u20ac</span>' +
              '</div>' +
              '<div style="font-size:.82rem;margin-top:4px;color:#14532d;">' +
                (fl.piece ? '\uD83D\uDCB0 Pi\u00e8ce : <strong>' + Utils.escapeHtml(fl.piece) + '</strong> \u00b7 ' : '') +
                (fl.date ? '\uD83D\uDCC5 ' + Utils.formatDate(fl.date) : '') +
                (fl.mode ? ' (' + Utils.escapeHtml(fl.mode) + ')' : '') +
              '</div>' +
              (fl.note ? '<div style="font-size:.8rem;margin-top:2px;color:#166534;">\uD83D\uDCDD ' + Utils.escapeHtml(fl.note) + '</div>' : '') +
              '<div style="margin-top:8px;">' +
                '<button class="btn btn-warning" style="font-size:.78rem;padding:5px 10px;" onclick="Frais.annulerRembourseConsommable(\'' + Utils.escapeHtml(String(inter.id)) + '\', \'' + Utils.escapeHtml(String(c.id)) + '\', \'' + fl.type + '\')">\u21A9\uFE0F Annuler cette \u00e9criture</button>' +
              '</div>' +
            '</div>';
          }
          const btnBg = fl.type === 'remb_benevole' ? 'background:var(--success);color:#fff;' : (fl.type === 'achat_asso' ? 'background:#0284c7;color:#fff;' : 'background:#ea580c;color:#fff;');
          return '<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:10px;margin-bottom:8px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<strong>' + titreFl + '</strong>' +
              '<span class="badge badge-warning">\u23F3 ' + fl.montant.toFixed(2) + ' \u20ac</span>' +
            '</div>' +
            '<div style="margin-top:8px;">' +
              '<button class="btn" style="' + btnBg + 'font-size:.82rem;padding:6px 12px;" onclick="Frais.closeConsommableDetail();Frais.openRembourseConsommableModal(\'' + Utils.escapeHtml(String(inter.id)) + '\', \'' + Utils.escapeHtml(String(c.id)) + '\', \'' + fl.type + '\')">' +
                Utils.escapeHtml(this._libelleFluxAction(fl.type)) + ' (' + fl.montant.toFixed(2) + ' \u20ac)</button>' +
            '</div>' +
          '</div>';
        }).join('');

    body.innerHTML =
      '<div style="padding-bottom:14px;border-bottom:1px solid var(--border);margin-bottom:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">' +
          '<div style="font-size:1.25rem;font-weight:800;">' + Utils.escapeHtml(c.nom || c.typeChoisi || 'Article') + '</div>' +
          statutBadge +
        '</div>' +
        '<div style="color:var(--text-light);font-size:.85rem;margin-top:4px;">Intervention : <strong>' + Utils.escapeHtml(inter.numero) + '</strong> \u2014 ' + Utils.escapeHtml(inter.demandeur || '\u2014') + '</div>' +
      '</div>' +

      '<div class="adh-detail-section">' +
        '<h4>Origine & Montants</h4>' +
        '<p>Origine : <strong>' + Utils.escapeHtml(this._libelleSourceConso(c)) + '</strong></p>' +
        (mod.source === 'benevole' ? '<p>\uD83D\uDC64 B\u00e9n\u00e9vole : <strong>' + Utils.escapeHtml(c.benevoleNom || 'Non pr\u00e9cis\u00e9') + '</strong></p>' : '') +
        (c.quantite ? '<p>\uD83D\uDD22 Quantit\u00e9 : <strong>' + Utils.escapeHtml(String(c.quantite)) + '</strong></p>' : '') +
        '<p>\uD83C\uDFEA Fournisseur : <strong>' + Utils.escapeHtml(c.fournisseur || 'Non pr\u00e9cis\u00e9') + '</strong></p>' +
        (mod.montant > 0 ? '<p>\uD83D\uDCB6 Co\u00fbt / Avance : <strong>' + mod.montant.toFixed(2) + ' \u20ac</strong></p>' : '') +
        (mod.refacMode !== 'non' && mod.refacMontant > 0 ? '<p>\uD83E\uDDFE Refacturation adh\u00e9rent : <strong>' + mod.refacMontant.toFixed(2) + ' \u20ac</strong></p>' : '') +
      '</div>' +

      '<div class="adh-detail-section">' +
        '<h4>Flux comptables</h4>' +
        fluxRowsHtml +
      '</div>' +

      '<div class="adh-detail-actions" style="margin-top:20px;display:flex;gap:8px;flex-wrap:wrap;">' +
        '<button class="btn btn-secondary" onclick="Frais.closeConsommableDetail();Frais.openConsommableEditModal(\'' + Utils.escapeHtml(String(inter.id)) + '\', \'' + Utils.escapeHtml(String(c.id)) + '\')">' +
          '\u270F\uFE0F Modifier' +
        '</button>' +
        '<button class="btn btn-danger" onclick="Frais.supprimerConsommable(\'' + Utils.escapeHtml(String(inter.id)) + '\', \'' + Utils.escapeHtml(String(c.id)) + '\')">' +
          '\uD83D\uDDD1\uFE0F Supprimer' +
        '</button>' +
      '</div>';

    document.getElementById('fraisConsommableDetailModal').classList.add('active');
  },

  closeConsommableDetail() {
    const m = document.getElementById('fraisConsommableDetailModal');
    if (m) m.classList.remove('active');
  },

  openConsommableEditModal(interventionId, consoId) {
    const found = this._findConso(interventionId, consoId);
    if (!found) return;
    const inter = found.inter;
    const c = found.c;
    const mod = this._modeleConso(c);

    document.getElementById('fraisConsoEditInterId').value = inter.id;
    document.getElementById('fraisConsoEditConsoId').value = c.id;
    document.getElementById('fraisConsoEditNom').value = c.nom || c.typeChoisi || '';
    document.getElementById('fraisConsoEditMontant').value = mod.legacy && c.payeur === 'asso'
      ? mod.refacMontant
      : ((c.montant !== undefined && c.montant !== null) ? c.montant : '');
    document.getElementById('fraisConsoEditFournisseur').value = c.fournisseur || '';

    const selBenev = document.getElementById('fraisConsoEditBenevole');
    if (selBenev && typeof Storage !== 'undefined' && Storage.getAdherents) {
      const benevoles = Storage.getAdherents()
        .filter(a => a.type === 'B\u00e9n\u00e9vole' || (a.type === 'Adh\u00e9rent b\u00e9n\u00e9ficiaire' && a.aussiBenevole))
        .map(a => ((a.prenom || '') + ' ' + (a.nom || '')).trim())
        .sort((a, b) => a.localeCompare(b));

      selBenev.innerHTML = benevoles.map(nom => '<option value="' + Utils.escapeHtml(nom) + '"' + (nom === (c.benevoleNom || '') ? ' selected' : '') + '>' + Utils.escapeHtml(nom) + '</option>').join('');
    }

    const payeurSel = document.getElementById('fraisConsoEditPayeur');
    if (payeurSel) {
      payeurSel.value = mod.source === 'benevole' ? 'benevole' : 'asso';
      this.togglePayeurEditConsommable(payeurSel.value);
    }

    document.getElementById('fraisConsommableEditModal').classList.add('active');
  },

  togglePayeurEditConsommable(val) {
    const divBenev = document.getElementById('fraisConsoEditBenevoleContainer');
    if (divBenev) {
      divBenev.style.display = val === 'benevole' ? 'block' : 'none';
    }
  },

  closeConsommableEditModal() {
    const m = document.getElementById('fraisConsommableEditModal');
    if (m) m.classList.remove('active');
  },

  saveConsommableEdit(event) {
    event.preventDefault();
    const interId = document.getElementById('fraisConsoEditInterId').value;
    const consoId = document.getElementById('fraisConsoEditConsoId').value;
    const nom = document.getElementById('fraisConsoEditNom').value.trim();
    const montantSaisi = parseFloat(document.getElementById('fraisConsoEditMontant').value) || 0;
    const fournisseur = document.getElementById('fraisConsoEditFournisseur').value.trim();
    const payeur = document.getElementById('fraisConsoEditPayeur').value;
    const selBenev = document.getElementById('fraisConsoEditBenevole');
    const benevoleNom = (payeur === 'benevole' && selBenev) ? selBenev.value : '';

    if (!nom) { alert('Pr\u00e9cisez le nom de l\'article.'); return; }
    if (montantSaisi < 0) { alert('Le montant ne peut pas \u00eatre n\u00e9gatif.'); return; }

    const found = this._findConso(interId, consoId);
    if (!found) { alert('Intervention ou consommable introuvable.'); return; }

    const inters = found.inters;
    const inter = found.inter;
    const c = found.c;

    this._migrerLigneLegacy(c);

    const fluxAvant = this._flux(c);
    const fluxFaits = fluxAvant.filter(fl => fl.fait);
    const oldIsBenevole = c.source === 'benevole';
    const newIsBenevole = payeur === 'benevole';

    if (fluxFaits.length > 0) {
      if (oldIsBenevole !== newIsBenevole) {
        alert('Impossible de changer la prise en charge car une \u00e9criture comptable est d\u00e9j\u00e0 valid\u00e9e. Annulez d\'abord le r\u00e8glement en compta.');
        return;
      }
      if (montantSaisi <= 0) {
        alert('Impossible de mettre le montant \u00e0 0 car une \u00e9criture comptable est d\u00e9j\u00e0 valid\u00e9e. Annulez d\'abord le r\u00e8glement en compta.');
        return;
      }
    }

    c.nom = nom;
    c.fournisseur = fournisseur;
    c.payeur = payeur;
    c.benevoleNom = benevoleNom;

    if (newIsBenevole) {
      c.source = 'benevole';
      c.montant = montantSaisi;
      if (c.refacMode === 'reference') {
        c.refacMontant = montantSaisi;
      }
    } else {
      if (c.source === 'benevole') {
        c.source = 'stock';
      }
      if (c.source === 'achat_asso') {
        c.montant = montantSaisi;
        if (c.refacMode === 'reference') {
          c.refacMontant = montantSaisi;
        }
      } else {
        c.source = 'stock';
        c.montant = 0;
        if (montantSaisi > 0) {
          if (!c.refacMode || c.refacMode === 'non') c.refacMode = 'reference';
          c.refacMontant = montantSaisi;
        } else {
          c.refacMode = 'non';
          c.refacMontant = 0;
        }
      }
    }

    const libArticle = nom + (fournisseur ? ' (' + fournisseur + ')' : '');
    const entries = this._lireEntries();
    let comptaModifiee = false;

    this._flux(c).filter(fl => fl.fait).forEach(fl => {
      const idxEntry = this._indexEcriture(entries, fl.id, fl.piece);
      if (idxEntry === -1) return;
      const e = entries[idxEntry];
      e.total = fl.montant;
      if (Array.isArray(e.items) && e.items[0]) {
        e.items[0].amount = fl.montant;
        if (fl.type === 'remb_benevole') {
          e.items[0].name = '\uD83E\uDDF0 ' + libArticle;
        } else if (fl.type === 'achat_asso') {
          e.items[0].name = '\uD83E\uDDF0 Achat consommable : ' + libArticle;
        } else {
          e.items[0].name = '\uD83E\uDDF0 Fourniture mat\u00e9riel / consommable : ' + libArticle;
        }
      }
      if (fl.type === 'remb_benevole') {
        e.tiers = benevoleNom || 'B\u00e9n\u00e9vole';
      } else if (fl.type === 'achat_asso') {
        e.tiers = fournisseur || 'Fournisseur';
      } else {
        e.tiers = inter.demandeur || 'Association';
      }
      comptaModifiee = true;
    });

    if (comptaModifiee) {
      this._ecrireEntries(entries);
    }

    Storage.saveInterventions(inters);
    this.closeConsommableEditModal();
    this._rafraichirApresConso(true);

    alert('\u2705 Consommable mis \u00e0 jour avec succ\u00e8s.');
  },

  annulerRembourseConsommable(interventionId, consoId, fluxType) {
    const found = this._findConso(interventionId, consoId);
    if (!found) return;
    const inters = found.inters;
    const c = found.c;

    this._migrerLigneLegacy(c);

    const flux = this._flux(c);
    const fl = fluxType ? flux.find(x => x.type === fluxType) : flux.find(x => x.fait);
    if (!fl || !fl.fait) return;

    const pieceMsg = fl.piece ? '\n\n\uD83D\uDCB0 L\'\u00e9criture comptable ' + fl.piece + ' sera \u00e9galement supprim\u00e9e du grand livre.' : '';
    if (!confirm('Annuler cette validation pour "' + (c.nom || c.typeChoisi || 'Article') + '" (' + (fl.montant || 0).toFixed(2) + ' \u20ac) ?' + pieceMsg + '\n\nL\'op\u00e9ration repassera en attente.')) return;

    const entries = this._lireEntries();
    const idxEntry = this._indexEcriture(entries, fl.id, fl.piece);
    if (idxEntry !== -1) {
      entries.splice(idxEntry, 1);
      this._ecrireEntries(entries);
    }

    this._majFluxLigne(c, fl.type, {
      fait: false,
      date: '',
      mode: '',
      piece: '',
      id: '',
      note: ''
    });

    Storage.saveInterventions(inters);
    this.closeConsommableDetail();
    this._rafraichirApresConso(true);

    alert('\u2705 Validation annul\u00e9e. L\'article est de nouveau en attente dans B\u00e9n\u00e9voles & Frais.');
  },

  supprimerConsommable(interventionId, consoId) {
    const found = this._findConso(interventionId, consoId);
    if (!found) return;
    const inters = found.inters;
    const inter = found.inter;
    const c = found.c;

    const flux = this._flux(c);
    const pieces = flux.map(fl => fl.piece).filter(Boolean);
    const pieceMsg = pieces.length > 0
      ? '\n\n\u26A0\uFE0F Les \u00e9critures comptables li\u00e9es (' + pieces.join(', ') + ') seront aussi retir\u00e9es de la compta.'
      : '';
    const refMontant = flux.length > 0 ? flux[0].montant : (parseFloat(c.montant) || 0);
    if (!confirm('Supprimer d\u00e9finitivement l\'article "' + (c.nom || c.typeChoisi || 'Article') + '" (' + refMontant.toFixed(2) + ' \u20ac) de l\'intervention ' + (inter.numero || '') + ' ?' + pieceMsg)) return;

    const entries = this._lireEntries();
    let changed = false;
    flux.forEach(fl => {
      if (!fl.id && !fl.piece) return;
      const idxEntry = this._indexEcriture(entries, fl.id, fl.piece);
      if (idxEntry !== -1) {
        entries.splice(idxEntry, 1);
        changed = true;
      }
    });
    if (changed) {
      this._ecrireEntries(entries);
    }

    inter.fraisConsommables = inter.fraisConsommables.filter(x => String(x.id) !== String(consoId));

    Storage.saveInterventions(inters);
    this.closeConsommableDetail();
    this._rafraichirApresConso(true);

    alert('\u2705 Consommable supprim\u00e9.');
  },
  // ============================================================
  // ACHAT DE STOCK & AJOUT MANUEL D'UN CONSOMMABLE (LOT 2)
  // ============================================================

  openAchatStockModal() {
    const m = document.getElementById('fraisAchatStockModal');
    if (!m) return;
    const f = document.getElementById('fraisAchatStockForm');
    if (f) f.reset();
    const elDate = document.getElementById('fraisAchatStockDate');
    if (elDate) elDate.value = Utils.todayISO();
    const elMode = document.getElementById('fraisAchatStockMode');
    if (elMode) elMode.value = 'CB';
    m.classList.add('active');
  },

  closeAchatStockModal() {
    const m = document.getElementById('fraisAchatStockModal');
    if (m) m.classList.remove('active');
  },

  confirmerAchatStock(event) {
    event.preventDefault();
    const date = (document.getElementById('fraisAchatStockDate') ? document.getElementById('fraisAchatStockDate').value : '') || Utils.todayISO();
    const fournisseur = (document.getElementById('fraisAchatStockFournisseur') ? document.getElementById('fraisAchatStockFournisseur').value : '').trim();
    const designation = (document.getElementById('fraisAchatStockDesignation') ? document.getElementById('fraisAchatStockDesignation').value : '').trim();
    const montant = parseFloat(document.getElementById('fraisAchatStockMontant') ? document.getElementById('fraisAchatStockMontant').value : '0') || 0;
    const mode = (document.getElementById('fraisAchatStockMode') ? document.getElementById('fraisAchatStockMode').value : '') || 'CB';
    const note = (document.getElementById('fraisAchatStockNote') ? document.getElementById('fraisAchatStockNote').value : '').trim();

    if (!fournisseur) {
      alert('Veuillez renseigner le fournisseur.');
      return;
    }
    if (!designation) {
      alert('Veuillez renseigner la d\u00e9signation de l\'achat.');
      return;
    }
    if (montant <= 0) {
      alert('Le montant doit \u00eatre sup\u00e9rieur \u00e0 0.');
      return;
    }

    const entries = this._lireEntries();
    const piece = this._prochainePiece(entries, 'DEP');
    const comptaId = Date.now() + Math.random();

    const entry = {
      id: comptaId,
      type: 'depense',
      date: date,
      piece: piece,
      yapla: '-',
      tiers: fournisseur,
      intervention: 'Aucune',
      paiement: mode,
      items: [{
        name: 'Achat stock : ' + designation,
        amount: montant,
        category: 'variable'
      }],
      total: montant,
      source: 'consommable-stock',
      notes: note || ('Achat de stock chez ' + fournisseur)
    };

    entries.push(entry);
    this._ecrireEntries(entries);

    this.closeAchatStockModal();
    this._rafraichirApresConso(false);

    alert('\u2705 Achat de stock enregistr\u00e9 en comptabilit\u00e9.\n\n\uD83D\uDCB6 ' + montant.toFixed(2) + ' \u20ac \u2014 ' + mode + '\n\uD83D\uDCB0 Pi\u00e8ce comptable : ' + piece);
  },

  _catalogueConsommables() {
    const p = (typeof Parametres !== 'undefined' && Parametres.getParam)
      ? Parametres.getParam()
      : ((typeof Storage !== 'undefined' && Storage.getParametres) ? Storage.getParametres() : {});
    const rawCat = p && p.consommables ? p.consommables : [];
    const items = [];
    if (Array.isArray(rawCat)) {
      rawCat.forEach(entry => {
        if (typeof entry === 'string') {
          const v = entry.trim();
          if (v) items.push({ categorie: '', nom: v, prix: 0 });
        } else if (entry && typeof entry === 'object') {
          if (Array.isArray(entry.articles) || Array.isArray(entry.items)) {
            const catNom = (entry.categorie || entry.nom || entry.label || '').trim();
            const sub = entry.articles || entry.items;
            sub.forEach(art => {
              if (typeof art === 'string') {
                const n = art.trim();
                if (n) items.push({ categorie: catNom, nom: n, prix: 0 });
              } else if (art && typeof art === 'object') {
                const n = (art.nom || art.label || art.name || '').trim();
                const px = parseFloat(art.prix || art.prixUnit || art.tarif || art.montant) || 0;
                if (n) items.push({ categorie: catNom, nom: n, prix: px });
              }
            });
          } else {
            const n = (entry.nom || entry.label || entry.name || '').trim();
            const catNom = (entry.categorie || entry.type || '').trim();
            const px = parseFloat(entry.prix || entry.prixUnit || entry.tarif || entry.montant) || 0;
            if (n) items.push({ categorie: catNom, nom: n, prix: px });
          }
        }
      });
    } else if (rawCat && typeof rawCat === 'object') {
      Object.keys(rawCat).forEach(catKey => {
        const arr = rawCat[catKey];
        if (Array.isArray(arr)) {
          arr.forEach(art => {
            if (typeof art === 'string') {
              const n = art.trim();
              if (n) items.push({ categorie: catKey, nom: n, prix: 0 });
            } else if (art && typeof art === 'object') {
              const n = (art.nom || art.label || art.name || '').trim();
              const px = parseFloat(art.prix || art.prixUnit || art.tarif || art.montant) || 0;
              if (n) items.push({ categorie: catKey, nom: n, prix: px });
            }
          });
        }
      });
    }
    return items;
  },

  openAjoutConsommableModal() {
    const m = document.getElementById('fraisAjoutConsoModal');
    if (!m) return;
    const form = document.getElementById('fraisAjoutConsoForm');
    if (form) form.reset();

    // 1) Liste des interventions triees par date decroissante
    const selInter = document.getElementById('fraisAjoutConsoInterId');
    if (selInter) {
      const inters = (typeof Storage !== 'undefined' && Storage.getInterventions) ? Storage.getInterventions().slice() : [];
      inters.sort((a, b) => {
        const da = a.dateRealisee || a.datePrevue || a.dateCreation || '';
        const db = b.dateRealisee || b.datePrevue || b.dateCreation || '';
        return String(db).localeCompare(String(da));
      });
      if (inters.length === 0) {
        selInter.innerHTML = '<option value="">Aucune intervention disponible</option>';
      } else {
        selInter.innerHTML = inters.map(i => {
          const dIso = i.dateRealisee || i.datePrevue || i.dateCreation || '';
          const dAff = dIso ? Utils.formatDate(dIso) : 'Sans date';
          const lbl = (i.numero || 'INT') + ' - ' + (i.demandeur || 'Demandeur') + ' - ' + dAff;
          return '<option value="' + Utils.escapeHtml(String(i.id)) + '">' + Utils.escapeHtml(lbl) + '</option>';
        }).join('');
      }
    }

    // 2) Catalogue d'articles depuis Parametres.getParam().consommables
    const selCat = document.getElementById('fraisAjoutConsoArticleSelect');
    const catalogue = this._catalogueConsommables();
    if (selCat) {
      let opts = '<option value="__libre__">-- Saisie libre ci-dessous --</option>';
      const groupes = {};
      const sansGroupe = [];
      catalogue.forEach((it, idx) => {
        const val = String(idx);
        const labelArt = it.nom + (it.prix > 0 ? ' (' + it.prix.toFixed(2) + ' \u20ac)' : '');
        const optHtml = '<option value="' + val + '" data-nom="' + Utils.escapeHtml(it.nom) + '" data-cat="' + Utils.escapeHtml(it.categorie) + '" data-prix="' + it.prix + '">' + Utils.escapeHtml(labelArt) + '</option>';
        if (it.categorie) {
          if (!groupes[it.categorie]) groupes[it.categorie] = [];
          groupes[it.categorie].push(optHtml);
        } else {
          sansGroupe.push(optHtml);
        }
      });
      opts += sansGroupe.join('');
      Object.keys(groupes).forEach(g => {
        opts += '<optgroup label="' + Utils.escapeHtml(g) + '">' + groupes[g].join('') + '</optgroup>';
      });
      selCat.innerHTML = opts;
      selCat.value = '__libre__';
    }

    // 3) Liste des benevoles
    const selBenev = document.getElementById('fraisAjoutConsoBenevole');
    if (selBenev && typeof Storage !== 'undefined' && Storage.getAdherents) {
      const benevoles = Storage.getAdherents()
        .filter(a => a.type === 'B\u00e9n\u00e9vole' || (a.type === 'Adh\u00e9rent b\u00e9n\u00e9ficiaire' && a.aussiBenevole))
        .map(a => ((a.prenom || '') + ' ' + (a.nom || '')).trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));
      selBenev.innerHTML = benevoles.length > 0
        ? benevoles.map(nom => '<option value="' + Utils.escapeHtml(nom) + '">' + Utils.escapeHtml(nom) + '</option>').join('')
        : '<option value="">Aucun b\u00e9n\u00e9vole enregistr\u00e9</option>';
    }

    const elQte = document.getElementById('fraisAjoutConsoQuantite');
    if (elQte) elQte.value = '1';
    const elMontant = document.getElementById('fraisAjoutConsoMontant');
    if (elMontant) elMontant.value = '0';
    const elSource = document.getElementById('fraisAjoutConsoSource');
    if (elSource) elSource.value = 'benevole';
    const elRefacMode = document.getElementById('fraisAjoutConsoRefacMode');
    if (elRefacMode) elRefacMode.value = 'reference';

    this.onAjoutConsoSourceChange();
    this.onAjoutConsoRefacChange();
    m.classList.add('active');
  },

  closeAjoutConsommableModal() {
    const m = document.getElementById('fraisAjoutConsoModal');
    if (m) m.classList.remove('active');
  },

  onAjoutConsoArticleSelect() {
    const sel = document.getElementById('fraisAjoutConsoArticleSelect');
    if (!sel) return;
    const opt = sel.options[sel.selectedIndex];
    const elNom = document.getElementById('fraisAjoutConsoNom');
    const elCat = document.getElementById('fraisAjoutConsoCategorie');
    const elQte = document.getElementById('fraisAjoutConsoQuantite');
    const elMontant = document.getElementById('fraisAjoutConsoMontant');
    if (!opt || sel.value === '__libre__') {
      if (elCat) elCat.value = '';
      return;
    }
    const nom = opt.getAttribute('data-nom') || '';
    const cat = opt.getAttribute('data-cat') || '';
    const prix = parseFloat(opt.getAttribute('data-prix') || '0') || 0;
    const qte = parseFloat(elQte ? elQte.value : '1') || 1;
    if (elNom) elNom.value = nom;
    if (elCat) elCat.value = cat;
    if (prix > 0 && elMontant) {
      elMontant.value = (prix * qte).toFixed(2);
    }
    this.onAjoutConsoRefacChange();
  },

  onAjoutConsoSourceChange() {
    const src = document.getElementById('fraisAjoutConsoSource') ? document.getElementById('fraisAjoutConsoSource').value : 'benevole';
    const divBenev = document.getElementById('fraisAjoutConsoBenevoleGroup');
    if (divBenev) {
      divBenev.style.display = (src === 'benevole') ? 'block' : 'none';
    }
    const lblMontant = document.getElementById('fraisAjoutConsoMontantLabel');
    if (lblMontant) {
      if (src === 'stock') {
        lblMontant.textContent = 'Valeur r\u00e9f\u00e9rence stock (\u20ac)';
      } else if (src === 'achat_asso') {
        lblMontant.textContent = 'Montant achat association (\u20ac) *';
      } else {
        lblMontant.textContent = 'Montant avanc\u00e9 par le b\u00e9n\u00e9vole (\u20ac) *';
      }
    }
    this.onAjoutConsoRefacChange();
  },

  onAjoutConsoRefacChange() {
    const mode = document.getElementById('fraisAjoutConsoRefacMode') ? document.getElementById('fraisAjoutConsoRefacMode').value : 'non';
    const montantBase = parseFloat(document.getElementById('fraisAjoutConsoMontant') ? document.getElementById('fraisAjoutConsoMontant').value : '0') || 0;
    const divRefacVal = document.getElementById('fraisAjoutConsoRefacMontantGroup');
    const elRefacMontant = document.getElementById('fraisAjoutConsoRefacMontant');
    if (divRefacVal) {
      divRefacVal.style.display = (mode === 'non') ? 'none' : 'block';
    }
    if (elRefacMontant) {
      if (mode === 'reference') {
        elRefacMontant.value = montantBase.toFixed(2);
        elRefacMontant.readOnly = true;
        elRefacMontant.style.background = 'var(--bg)';
      } else if (mode === 'libre') {
        elRefacMontant.readOnly = false;
        elRefacMontant.style.background = '#fff';
      } else {
        elRefacMontant.value = '0';
      }
    }
  },

  confirmerAjoutConsommable(event) {
    event.preventDefault();
    const interId = document.getElementById('fraisAjoutConsoInterId') ? document.getElementById('fraisAjoutConsoInterId').value : '';
    const selCat = document.getElementById('fraisAjoutConsoArticleSelect');
    const nomSaisi = (document.getElementById('fraisAjoutConsoNom') ? document.getElementById('fraisAjoutConsoNom').value : '').trim();
    const categorie = (document.getElementById('fraisAjoutConsoCategorie') ? document.getElementById('fraisAjoutConsoCategorie').value : '').trim();
    const quantite = parseFloat(document.getElementById('fraisAjoutConsoQuantite') ? document.getElementById('fraisAjoutConsoQuantite').value : '1') || 1;
    const montantSaisi = parseFloat(document.getElementById('fraisAjoutConsoMontant') ? document.getElementById('fraisAjoutConsoMontant').value : '0') || 0;
    const fournisseur = (document.getElementById('fraisAjoutConsoFournisseur') ? document.getElementById('fraisAjoutConsoFournisseur').value : '').trim();
    const source = (document.getElementById('fraisAjoutConsoSource') ? document.getElementById('fraisAjoutConsoSource').value : '') || 'benevole';
    const selBenev = document.getElementById('fraisAjoutConsoBenevole');
    const benevoleNom = (source === 'benevole' && selBenev) ? selBenev.value : '';
    const refacMode = (document.getElementById('fraisAjoutConsoRefacMode') ? document.getElementById('fraisAjoutConsoRefacMode').value : '') || 'non';
    const refacMontantSaisi = parseFloat(document.getElementById('fraisAjoutConsoRefacMontant') ? document.getElementById('fraisAjoutConsoRefacMontant').value : '0') || 0;

    if (!interId) {
      alert('Veuillez s\u00e9lectionner une intervention.');
      return;
    }
    if (!nomSaisi) {
      alert('Veuillez pr\u00e9ciser la d\u00e9signation de l\'article.');
      return;
    }
    if (quantite <= 0) {
      alert('La quantit\u00e9 doit \u00eatre sup\u00e9rieure \u00e0 0.');
      return;
    }
    if (montantSaisi < 0 || refacMontantSaisi < 0) {
      alert('Les montants ne peuvent pas \u00eatre n\u00e9gatifs.');
      return;
    }
    if (source === 'benevole' && !benevoleNom) {
      alert('Veuillez s\u00e9lectionner le b\u00e9n\u00e9vole qui a avanc\u00e9 les frais.');
      return;
    }

    const inters = (typeof Storage !== 'undefined' && Storage.getInterventions) ? Storage.getInterventions() : [];
    const idxInter = inters.findIndex(i => String(i.id) === String(interId));
    if (idxInter === -1) {
      alert('Intervention introuvable.');
      return;
    }

    const inter = inters[idxInter];
    if (!Array.isArray(inter.fraisConsommables)) {
      inter.fraisConsommables = [];
    }

    const typeChoisi = (selCat && selCat.value !== '__libre__' && selCat.options[selCat.selectedIndex])
      ? (selCat.options[selCat.selectedIndex].getAttribute('data-nom') || nomSaisi)
      : nomSaisi;

    const montantLigne = (source === 'stock') ? 0 : montantSaisi;
    const refacMontantFinal = (refacMode === 'non')
      ? 0
      : ((refacMode === 'reference') ? montantSaisi : refacMontantSaisi);
    const basePrix = montantLigne > 0 ? montantLigne : refacMontantFinal;
    const prixUnit = quantite > 0 ? Math.round((basePrix / quantite) * 100) / 100 : 0;

    const ligne = {
      id: Date.now() + Math.random(),
      nom: nomSaisi,
      typeChoisi: typeChoisi,
      categorie: categorie,
      quantite: quantite,
      prixUnit: prixUnit,
      montant: montantLigne,
      fournisseur: fournisseur,
      source: source,
      payeur: (source === 'benevole') ? 'benevole' : 'asso',
      benevoleNom: benevoleNom,
      refacMode: refacMode,
      refacMontant: refacMontantFinal,
      rembourse: false,
      dateRemboursement: '',
      modeRemboursement: '',
      comptaPiece: '',
      comptaId: '',
      refacRecu: false,
      refacDate: '',
      refacPaiement: '',
      refacComptaPiece: '',
      refacComptaId: '',
      refacNote: ''
    };

    inter.fraisConsommables.push(ligne);
    Storage.saveInterventions(inters);

    this.closeAjoutConsommableModal();
    this._rafraichirApresConso(true);

    alert('\u2705 Consommable ajout\u00e9 \u00e0 l\'intervention ' + (inter.numero || '') + '.');
  },
  openDetail(id) {
    const f = this.getAll().find(x => x.id === id);
    if (!f) return;
    const statut = f.rembourse ? '<span class="badge badge-success">Remboursé</span>' : '<span class="badge badge-warning">À rembourser</span>';
    const _pVeh = (typeof Storage !== 'undefined' && Storage.getParametres) ? Storage.getParametres() : {};
    const _defVeh = _pVeh.vehiculeDefautNom || '';
    let _propVeh = f.vehiculeProprietaireNom || '';
    if ((!_propVeh || _propVeh === f.benevole) && _defVeh) _propVeh = _defVeh;

    let repartitionHTML = '';
    const inter = f.interventions || [];
    if (inter.length === 1 && typeof inter[0] === 'object' && inter[0].part !== undefined) {
      const r = inter[0];
      repartitionHTML = `
        <div class="adh-detail-section" style="background:#eff6ff;border:1px solid #bfdbfe;">
          <h4 style="color:#1e40af;">🚗 Trajet</h4>
          <div style="padding:3px 0;font-size:.88rem;">Domicile → ${Utils.escapeHtml(r.numero)}${r.nom ? ' · ' + Utils.escapeHtml(r.nom) : ''} → Domicile</div>
          ${r.type ? `<div style="font-size:.78rem;color:var(--text-light);margin-top:2px;">${Utils.escapeHtml(r.type)}</div>` : ''}
          <div style="display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid #bfdbfe;margin-top:6px;font-size:.88rem;">
            <span>📍 ${f.km} km × ${(f.bareme || 0.40).toFixed(2)} €</span>
            <strong style="color:#1e40af;">${(f.montant || 0).toFixed(2)} €</strong>
          </div>
          <div style="display:flex;justify-content:space-between;padding:10px 0 0;border-top:2px solid #1e40af;margin-top:6px;">
            <span style="color:#166534;font-weight:800;">💵 À REMBOURSER AU PROPRIÉTAIRE DU VÉHICULE</span>
            <strong style="color:#166534;font-size:1.15rem;">${(f.montant || 0).toFixed(2)} €</strong>
          </div>
        </div>`;
    } else if (inter.length > 1 && typeof inter[0] === 'object' && inter[0].part !== undefined) {
      const totalKmInd = inter.reduce((s, r) => s + (r.kmIndividuel || 0), 0);
      const totalVirtuel = totalKmInd * (f.bareme || 0.40);
      const economie = totalVirtuel - (f.montant || 0);
      repartitionHTML = `
        <div class="adh-detail-section">
          <h4>Répartition au prorata (${inter.length} interventions)</h4>
          <table style="width:100%;font-size:.85rem;border-collapse:collapse;margin-top:6px;">
            <thead>
              <tr style="border-bottom:1px solid var(--border);">
                <th style="text-align:left;padding:6px 4px;">Intervention</th>
                <th style="text-align:right;padding:6px 4px;">Km seul</th>
                <th style="text-align:right;padding:6px 4px;">Prix seul</th>
                <th style="text-align:right;padding:6px 4px;">Part</th>
              </tr>
            </thead>
            <tbody>
              ${inter.map(r => {
                const nom = r.nom || '';
                const typ = r.type || '';
                return `
                  <tr style="border-bottom:1px solid var(--border);">
                    <td style="padding:6px 4px;font-weight:600;font-size:.82rem;">${Utils.escapeHtml(r.numero)}${nom ? ' · ' + Utils.escapeHtml(nom) : ''}${typ ? '<br><span style="font-weight:400;color:var(--text-light);">' + Utils.escapeHtml(typ) + '</span>' : ''}</td>
                    <td style="text-align:right;padding:6px 4px;">${r.kmIndividuel || 0} km</td>
                    <td style="text-align:right;padding:6px 4px;color:var(--text-light);">${((r.kmIndividuel || 0) * (f.bareme || 0.40)).toFixed(2)} €</td>
                    <td style="text-align:right;padding:6px 4px;color:var(--accent);font-weight:700;">${(r.part || 0).toFixed(2)} €</td>
                  </tr>`;
              }).join('')}
            </tbody>
            <tfoot>
              <tr style="border-top:2px solid var(--border);font-weight:700;">
                <td style="padding:6px 4px;">TOTAL</td>
                <td style="text-align:right;padding:6px 4px;">${totalKmInd} km</td>
                <td style="text-align:right;padding:6px 4px;color:var(--text-light);">${totalVirtuel.toFixed(2)} €</td>
                <td style="text-align:right;padding:6px 4px;color:var(--success);">${(f.montant || 0).toFixed(2)} €</td>
              </tr>
            </tfoot>
          </table>
          <div style="margin-top:10px;font-size:.8rem;color:var(--text-light);">
            💡 Sans tournée groupée, coût virtuel = <strong>${totalVirtuel.toFixed(2)} €</strong><br>
            💰 Économie réalisée = <strong style="color:var(--success);">${economie.toFixed(2)} €</strong>
          </div>
          <div style="display:flex;justify-content:space-between;padding:10px 0 0;border-top:2px solid var(--success);margin-top:8px;">
            <span style="color:#166534;font-weight:800;">💵 À REMBOURSER AU PROPRIÉTAIRE DU VÉHICULE</span>
            <strong style="color:#166534;font-size:1.15rem;">${(f.montant || 0).toFixed(2)} €</strong>
          </div>
        </div>`;
    } else if (inter.length > 0) {
      repartitionHTML = `<div class="adh-detail-section"><h4>Interventions liées</h4>${inter.map(n => {
        const num = typeof n === 'string' ? n : n.numero;
        const info = Interventions.getAll().find(x => x.numero === num);
        const nom = info ? info.demandeur : '';
        const typ = info ? info.type : '';
        return `<p>🛠️ <strong>${Utils.escapeHtml(num)}</strong>${nom ? ' · ' + Utils.escapeHtml(nom) : ''}${typ ? ' — ' + Utils.escapeHtml(typ) : ''}</p>`;
      }).join('')}</div>`;
    }

    let rembHTML = '';
    if (f.rembourse) {
      rembHTML = `
        <div class="adh-detail-section" style="background:#f0fdf4;border:1px solid #86efac;">
          <h4 style="color:#166534;">✅ Remboursement</h4>
          <p style="font-size:.88rem;">📅 Le <strong>${Utils.formatDate(f.dateRemboursement)}</strong></p>
          ${f.modeRemboursement ? `<p style="font-size:.88rem;">💳 Mode : ${Utils.escapeHtml(f.modeRemboursement)}</p>` : ''}
          ${f.comptaPiece ? `<p style="font-size:.88rem;">💰 Écriture compta : <strong>${Utils.escapeHtml(f.comptaPiece)}</strong></p>` : ''}
          ${f.noteRemboursement ? `<p style="font-size:.88rem;">📝 ${Utils.escapeHtml(f.noteRemboursement)}</p>` : ''}
        </div>`;
    }

    document.getElementById('fraisDetailBody').innerHTML = `
      <div style="padding-bottom:14px;border-bottom:1px solid var(--border);margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div style="font-size:1.25rem;font-weight:800;">${Utils.escapeHtml(f.numero)}</div>
          ${statut}
        </div>
        <div style="color:var(--text-light);font-size:.85rem;margin-top:4px;">${Utils.formatDate(f.date)}</div>
      </div>
      <div class="adh-detail-section">
        <h4>Bénévole</h4>
        <p>👤 ${Utils.escapeHtml(f.benevole)}</p>
      </div>
      <div class="adh-detail-section">
        <h4>Propriétaire du véhicule (à rembourser)</h4>
        <p>🚗 ${_propVeh && _propVeh !== f.benevole ? Utils.escapeHtml(_propVeh) : Utils.escapeHtml(f.benevole) + ' <em style="color:var(--text-light);font-size:.8rem;">(même que le bénévole)</em>'}</p>
      </div>
      <div class="adh-detail-section">
        <h4>Trajet global</h4>
        <p>🚗 ${Utils.escapeHtml(f.trajet || '—')}</p>
        <p>📍 ${f.km} km × ${(f.bareme || 0.40).toFixed(2)} € = <strong>${(f.montant || 0).toFixed(2)} €</strong></p>
      </div>
      ${f.motif ? `<div class="adh-detail-section"><h4>Motif</h4><p>${Utils.escapeHtml(f.motif)}</p></div>` : ''}
      ${repartitionHTML}
      ${rembHTML}
      ${f.notes ? `<div class="adh-detail-section"><h4>Notes</h4><p>${Utils.escapeHtml(f.notes)}</p></div>` : ''}
      <div class="adh-detail-actions">
        ${!f.rembourse ? `<button class="btn btn-success" onclick="Frais.closeDetail();Frais.openRembourseModal(${f.id});">✅ Marquer remboursé</button>` : ''}
        <button class="btn btn-secondary" onclick="Frais.closeDetail();Frais.openForm(${f.id});">✏️ Modifier</button>
        <button class="btn btn-danger" onclick="Frais.remove(${f.id})">🗑️ Supprimer</button>
      </div>`;
    document.getElementById('fraisDetailModal').classList.add('active');
  },

  openARembourserModal() {
    this._openFraisModal('a_rembourser', '💶 À rembourser', '#8b5cf6', '#faf5ff', '#c4b5fd');
  },

  openRemboursesModal() {
    this._openFraisModal('rembourse', '✅ Déjà remboursés', '#16a34a', '#f0fdf4', '#86efac');
  },

  openKmModal() {
    this._openFraisModal('all', '🚗 Kilométrage total', '#0ea5e9', '#f0f9ff', '#bfdbfe');
  },

  openDeplacementsModal() {
    this._openFraisModal('all', '📦 Tous les déplacements', '#f97316', '#fff7ed', '#fdba74');
  },

  _openFraisModal(filtre, titre, color, bg, border) {
    let list = this.getAll();
    if (filtre === 'a_rembourser') list = list.filter(f => !f.rembourse);
    else if (filtre === 'rembourse') list = list.filter(f => f.rembourse);
    list.sort((a, b) => new Date(b.date) - new Date(a.date));

    const totalMontant = list.reduce((s, f) => s + (f.montant || 0), 0);
    const totalKm = list.reduce((s, f) => s + (f.km || 0), 0);

    document.getElementById('fraisModalTitle').textContent = titre;
    document.getElementById('fraisModalBody').innerHTML = `
      <div style="background:${bg};border:1px solid ${border};border-radius:10px;padding:16px;margin-bottom:16px;display:grid;grid-template-columns:1fr 1fr;gap:12px;text-align:center;">
        <div>
          <div style="font-size:.72rem;color:${color};text-transform:uppercase;font-weight:700;">Montant</div>
          <div style="font-size:1.6rem;font-weight:800;color:${color};">${totalMontant.toFixed(2)} €</div>
        </div>
        <div>
          <div style="font-size:.72rem;color:${color};text-transform:uppercase;font-weight:700;">Kilométrage</div>
          <div style="font-size:1.6rem;font-weight:800;color:${color};">${totalKm} km</div>
        </div>
      </div>
      <div style="text-align:center;font-size:.82rem;color:var(--text-light);margin-bottom:16px;">
        ${list.length} déplacement${list.length > 1 ? 's' : ''}
      </div>

      ${list.length === 0
        ? '<div class="empty-state">Aucun déplacement.</div>'
        : `<div style="max-height:420px;overflow-y:auto;">
            ${list.map(f => `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:#fff;border:1px solid var(--border);border-left:4px solid ${f.rembourse ? '#16a34a' : '#f59e0b'};border-radius:8px;margin-bottom:6px;cursor:pointer;"
                   onclick="Frais.closeFraisModal();Frais.openDetail(${f.id});">
                <div style="flex:1;min-width:0;">
                  <div style="font-weight:700;font-size:.88rem;">
                    <span style="color:var(--accent);font-size:.72rem;">${Utils.escapeHtml(f.numero)}</span>
                    ${Utils.escapeHtml(f.benevole)}
                  </div>
                  <div style="font-size:.76rem;color:var(--text-light);margin-top:2px;">
                    📅 ${Utils.formatDate(f.date)} · 🚗 ${f.km} km<br>
                    ${Utils.escapeHtml(f.trajet || '—')}
                  </div>
                </div>
                <div style="text-align:right;flex-shrink:0;margin-left:8px;">
                  <div style="font-weight:800;color:var(--text);font-size:.95rem;">${(f.montant || 0).toFixed(2)} €</div>
                  <div style="font-size:.68rem;color:${f.rembourse ? 'var(--success)' : 'var(--warning)'};font-weight:700;">
                    ${f.rembourse ? '✓ Remboursé' : '⏳ À rembourser'}
                  </div>
                </div>
              </div>`).join('')}
          </div>`}
    `;
    document.getElementById('fraisModal').classList.add('active');
  },

  closeFraisModal() {
    document.getElementById('fraisModal').classList.remove('active');
  },

  closeDetail() { document.getElementById('fraisDetailModal').classList.remove('active'); },

  exportCSV() {
    if (this._sousOnglet === 'consommables') {
      const list = this.getFilteredConsommables();
      if (list.length === 0) { alert('Aucun consommable.'); return; }
      const headers = ['Intervention','Demandeur','Date','Article','Fournisseur','Montant','Payeur','Bénévole','Remboursé/Crédité','Date règlement','Mode','Compta'];
      let csv = headers.join(';') + '\n';
      list.forEach(c => {
        const row = [
          c.interventionNumero, c.demandeur, c.dateIntervention, c.nom || c.typeChoisi, c.fournisseur, (c.montant || 0).toFixed(2),
          c.payeur === 'asso' ? 'Association' : 'Bénévole', c.benevoleNom || '', c.rembourse ? 'Oui' : 'Non',
          c.dateRemboursement || '', c.modeRemboursement || '', c.comptaPiece || ''
        ].map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(';');
        csv += row + '\n';
      });
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'consommables_bricobol.csv';
      link.click();
      URL.revokeObjectURL(link.href);
      return;
    }

    const list = this.getAll();
    if (list.length === 0) { alert('Aucun déplacement.'); return; }
    const headers = ['Numéro','Date','Bénévole','Trajet','Motif','Km total','Barème','Coût réel','Remboursé','Date remboursement','Mode','Compta','Répartition'];
    let csv = headers.join(';') + '\n';
    list.forEach(f => {
      const rep = (f.interventions || []).map(r => typeof r === 'string' ? r : `${r.numero} (${r.kmIndividuel}km→${(r.part||0).toFixed(2)}€)`).join(' | ');
      const row = [
        f.numero, f.date, f.benevole, f.trajet, f.motif, f.km, f.bareme, (f.montant || 0).toFixed(2),
        f.rembourse ? 'Oui' : 'Non', f.dateRemboursement || '', f.modeRemboursement || '', f.comptaPiece || '', rep
      ].map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(';');
      csv += row + '\n';
    });
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'frais_bricobol.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  },

  getViewHTML() {
    return `
      <section class="view" id="view-frais">
        <div class="view-header" style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px;">
          <div><h1>Bénévoles & Frais</h1><p>Déplacements kilométriques, consommables et remboursements compta</p></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-ghost" onclick="Frais.exportCSV()">📥 Export CSV</button>
            <button class="btn" id="fraisBtnNouveauDeplacement" onclick="Frais.openForm()">➕ Nouveau déplacement</button>
            <button class="btn btn-secondary" id="fraisBtnAchatStock" style="display:none;" onclick="Frais.openAchatStockModal()">\uD83D\uDED2 Achat de stock</button>
            <button class="btn" id="fraisBtnAjoutConso" style="display:none;" onclick="Frais.openAjoutConsommableModal()">\u2795 Ajouter un consommable</button>
          </div>
        </div>

        <!-- Sous-onglets Déplacements / Consommables -->
        <div class="param-tabs" style="margin-bottom:16px;">
          <button type="button" class="param-tab active" id="fraisTabDeplacements" onclick="Frais.setSousOnglet('deplacements')">
            🚗 Déplacements kilométriques
          </button>
          <button type="button" class="param-tab" id="fraisTabConsommables" onclick="Frais.setSousOnglet('consommables')">
            🧰 Consommables & Matériel <span id="fraisBadgeConsoAttente" class="badge badge-warning" style="display:none;margin-left:6px;font-size:.7rem;padding:2px 6px;">0</span>
          </button>
        </div>

        <div class="stats-grid">
          <div class="stat-card warning clickable" onclick="Frais.openARembourserModal()" title="Voir les éléments en attente">
            <div class="stat-label" id="fraisStat1Label">À rembourser</div>
            <div class="stat-value" id="fraisStatARembourser">0,00 €</div>
            <div class="stat-sub" id="fraisStat1Sub">Total en attente</div>
          </div>
          <div class="stat-card clickable" onclick="Frais.openKmModal()" title="Voir le détail">
            <div class="stat-label" id="fraisStat2Label">Kilométrage</div>
            <div class="stat-value" id="fraisStatKm">0 km</div>
            <div class="stat-sub" id="fraisStat2Sub">Total parcouru</div>
          </div>
          <div class="stat-card orange clickable" onclick="Frais.openDeplacementsModal()" title="Voir tous les enregistrements">
            <div class="stat-label" id="fraisStat3Label">Déplacements</div>
            <div class="stat-value" id="fraisStatNb">0</div>
            <div class="stat-sub" id="fraisStat3Sub">Total enregistré</div>
          </div>
          <div class="stat-card success clickable" onclick="Frais.openRemboursesModal()" title="Voir les éléments validés">
            <div class="stat-label" id="fraisStat4Label">Déjà remboursé</div>
            <div class="stat-value" id="fraisStatTotal">0,00 €</div>
            <div class="stat-sub" id="fraisStat4Sub">Cumul historique</div>
          </div>
        </div>

        <div class="card" style="padding:14px;">
          <input type="text" id="fraisSearch" placeholder="🔍 Rechercher (bénévole, trajet, article, motif, demandeur)" oninput="Utils.setPage(\x27frais_conso\x27, 1);Utils.setPage(\x27frais_dep\x27, 1);Frais.render()" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;font-size:.92rem;">
          <div style="margin-top:10px;">
            <select id="fraisFilterStatut" onchange="Utils.setPage(\x27frais_conso\x27, 1);Utils.setPage(\x27frais_dep\x27, 1);Frais.render()" style="padding:9px;border:1px solid var(--border);border-radius:8px;font-size:.88rem;width:100%;">
              <option value="">Tous les statuts</option>
              <option value="a_rembourser">⏳ Tous en attente (à rembourser ou à créditer)</option>
              <option value="benevole_attente">👤 Bénévoles uniquement (à rembourser)</option>
              <option value="asso_attente">🏢 Association uniquement (à créditer)</option>
              <option value="rembourse">✅ Déjà réglés / validés compta</option>
            </select>
          </div>
          <div style="margin-top:10px;font-size:.82rem;color:var(--text-light);" id="fraisCount">0 déplacement</div>
        </div>

        <div id="fraisListContainer"></div>
      </section>`;
  },

  getModalsHTML() {
    return `
      <div class="modal" id="fraisFormModal">
        <div class="modal-content">
          <div class="modal-header">
            <h2 id="fraisFormTitle">Nouveau déplacement</h2>
            <button class="close-btn" onclick="Frais.closeForm()">&times;</button>
          </div>
          <div class="modal-body">
            <form id="fraisForm" onsubmit="Frais.save(event)">
              <input type="hidden" id="fraisEditId">

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="form-group"><label>Date *</label><input type="date" id="fraisDate" required></div>
                <div class="form-group"><label>Bénévole *</label><input type="text" id="fraisBenevole" list="benevolesFraisList" placeholder="Nom du bénévole" required><datalist id="benevolesFraisList"></datalist></div>
              </div>
              <div class="form-group">
                <label>Propriétaire du véhicule (à rembourser)</label>
                <input type="text" id="fraisVehiculeProprietaire" list="benevolesFraisList" placeholder="Vide = même que le bénévole">
                <small style="color:var(--text-light);font-size:.72rem;">Vide si le bénévole est aussi le propriétaire du véhicule.</small>
              </div>

              <div class="form-group">
                <label>Interventions de la tournée <small style="color:var(--text-light);font-weight:400;">(Ctrl+clic / Cmd+clic pour plusieurs)</small></label>
                <select id="fraisInterventions" multiple style="min-height:120px;font-size:0.85rem;" onchange="Frais.syncRepartitionFromSelect()"></select>
                <div style="display:flex;gap:6px;align-items:center;margin-top:6px;">
                  <button type="button" class="btn btn-ghost" style="padding:6px 10px;font-size:.8rem;" onclick="Frais._changerPage(-1)">◀</button>
                  <div id="fraisInterventionsInfo" style="flex:1;text-align:center;font-size:.8rem;color:var(--text-light);"></div>
                  <button type="button" class="btn btn-ghost" style="padding:6px 10px;font-size:.8rem;" onclick="Frais._changerPage(1)">▶</button>
                </div>
                <div id="fraisInterventionDetail" style="margin-top:8px;font-size:.8rem;padding:8px 10px;background:#eff6ff;border-radius:6px;border:1px solid #bfdbfe;color:#1e40af;display:none;"></div>
                <div style="margin-top:6px;font-size:.72rem;color:var(--text-light);line-height:1.5;background:#f8fafc;padding:6px 8px;border-radius:6px;border:1px solid var(--border);">
                  <span title="Intervention déjà remboursée">🚗 = frais créés</span> ·
                  <span title="Intervention terminée sans frais">⚠️ = frais à créer</span> ·
                  <span title="Petit Bricolage (PB) · Entretien (Entr) · Manutention (Manu) · Numérique (Num) · Électroménager (Elec) · Cueillette (Cueil)">ℹ️ abréviations</span>
                </div>
              </div>

              <div style="margin-bottom:14px;">
                <button type="button" class="btn" style="width:100%;background:var(--accent);" onclick="Frais.calculerDistances()">
                  🔍 Calculer les distances automatiquement
                </button>
                <div id="fraisCalcStatut" style="font-size:.82rem;margin-top:6px;min-height:18px;text-align:center;"></div>
              </div>

              <div class="form-group">
                <label>Distance totale de la tournée (km) * <small style="color:var(--text-light);font-weight:400;">— compteur réel ou calcul auto</small></label>
                <input type="number" step="0.1" min="0" id="fraisKm" placeholder="Ex : 12.3" oninput="Frais.updateMontant()" required>
              </div>
              <div style="font-size:.8rem;color:var(--text-light);margin-top:-8px;margin-bottom:12px;">Barème : <span id="fraisBaremeAffiche">0.40</span> €/km</div>
              <div id="fraisKmDetail" style="font-size:.8rem;color:#0ea5e9;margin-top:-4px;margin-bottom:12px;"></div>

              <div class="form-group"><label>Trajet</label><input type="text" id="fraisTrajet" placeholder="Ex : Saint-Saud → A → B → C → Saint-Saud"></div>
              <div class="form-group"><label>Motif</label><input type="text" id="fraisMotif" placeholder="Ex : Tournée groupée 3 interventions"></div>

              <div class="form-group" id="fraisRepartitionContainer"></div>
              <div id="fraisRecapProrata" style="display:none;margin-bottom:14px;"></div>

              <div class="form-group">
                <label>Coût réel remboursé au bénévole</label>
                <input type="text" id="fraisMontant" readonly style="background:var(--bg);font-weight:700;color:var(--success);font-size:1.1rem;">
              </div>

              <div class="form-group"><label>Notes</label><textarea id="fraisNotes" rows="2"></textarea></div>

              <div class="form-group" style="display:flex;align-items:center;gap:8px;">
                <input type="checkbox" id="fraisRembourse" style="width:auto;">
                <label for="fraisRembourse" style="margin:0;">Déjà remboursé</label>
              </div>

              <div style="display:flex;gap:10px;margin-top:14px;">
                <button type="submit" class="btn" style="flex:1;">💾 Enregistrer</button>
                <button type="button" class="btn btn-ghost" onclick="Frais.closeForm()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div class="modal" id="fraisDetailModal">
        <div class="modal-content">
          <div class="modal-header">
            <h2>Fiche déplacement</h2>
            <button class="close-btn" onclick="Frais.closeDetail()">&times;</button>
          </div>
          <div class="modal-body" id="fraisDetailBody"></div>
        </div>
      </div>

      <div class="modal" id="fraisModal">
        <div class="modal-content" style="max-width:640px;">
          <div class="modal-header">
            <h2 id="fraisModalTitle">Détail</h2>
            <button class="close-btn" onclick="Frais.closeFraisModal()">&times;</button>
          </div>
          <div class="modal-body" id="fraisModalBody"></div>
        </div>
      </div>

      <!-- Modale de remboursement déplacement -->
      <div class="modal" id="fraisRembourseModal">
        <div class="modal-content" style="max-width:500px;">
          <div class="modal-header">
            <h2>✅ Rembourser frais de route</h2>
            <button class="close-btn" onclick="Frais.closeRembourseModal()">&times;</button>
          </div>
          <div class="modal-body">
            <form onsubmit="Frais.confirmerRembourse(event)">
              <input type="hidden" id="fraisRembId">
              <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:10px;padding:14px;margin-bottom:16px;">
                <div style="font-size:.75rem;color:var(--text-light);text-transform:uppercase;">Bénévole</div>
                <div style="font-size:1.1rem;font-weight:800;" id="fraisRembBenevole">—</div>
                <div style="margin-top:6px;font-size:.85rem;color:#166534;">
                  Montant à rembourser : <strong id="fraisRembMontant">0,00 €</strong>
                </div>
              </div>

              <div class="form-group">
                <label>Date de remboursement *</label>
                <input type="date" id="fraisRembDate" required>
              </div>

              <div class="form-group">
                <label>Mode de paiement *</label>
                <select id="fraisRembMode" required>
                  <option value="Espèces">Espèces</option>
                  <option value="Virement">Virement</option>
                  <option value="CB">CB</option>
                  <option value="Chèque">Chèque</option>
                </select>
              </div>

              <div class="form-group">
                <label>Notes (optionnel)</label>
                <textarea id="fraisRembNotes" rows="2" placeholder="Ex : remis en main propre"></textarea>
              </div>

              <div style="background:#f0f9ff;border:1px solid #bfdbfe;border-radius:10px;padding:12px;margin-bottom:16px;font-size:.82rem;">
                ℹ️ Une écriture comptable (dépense) sera créée automatiquement dans le grand livre.
              </div>

              <div style="display:flex;gap:10px;">
                <button type="submit" class="btn btn-success" style="flex:1;">💾 Valider et créer la dépense</button>
                <button type="button" class="btn btn-ghost" onclick="Frais.closeRembourseModal()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <!-- Modale de validation & remboursement consommable -->
      <div class="modal" id="fraisConsommableRembourseModal">
        <div class="modal-content" style="max-width:520px;">
          <div class="modal-header">
            <h2 id="fraisConsoRembTitre">✅ Validation Consommable & Comptabilité</h2>
            <button class="close-btn" onclick="Frais.closeRembourseConsommableModal()">&times;</button>
          </div>
          <div class="modal-body">
            <form onsubmit="Frais.confirmerRembourseConsommable(event)">
              <input type="hidden" id="fraisConsoRembInterId">
              <input type="hidden" id="fraisConsoRembConsoId">
              <input type="hidden" id="fraisConsoRembFlux">

              <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:10px;padding:14px;margin-bottom:16px;">
                <div style="font-size:.78rem;color:var(--text-light);" id="fraisConsoRembSousTitre">Règlement consommables</div>
                <div style="font-size:1.15rem;font-weight:800;margin-top:4px;" id="fraisConsoRembBeneficiaire">—</div>
                <div style="margin-top:6px;font-size:.88rem;color:#1e293b;">
                  Article : <strong id="fraisConsoRembArticle">—</strong>
                </div>
                <div style="margin-top:6px;font-size:1.1rem;color:#166534;font-weight:800;">
                  Montant : <span id="fraisConsoRembMontant">0,00 €</span>
                </div>
              </div>

              <div class="form-group">
                <label>Date de l'opération *</label>
                <input type="date" id="fraisConsoRembDate" required>
              </div>

              <div class="form-group">
                <label>Mode de règlement *</label>
                <select id="fraisConsoRembMode" required>
                  <option value="Virement">Virement</option>
                  <option value="Espèces">Espèces</option>
                  <option value="CB">CB</option>
                  <option value="Chèque">Chèque</option>
                </select>
              </div>

              <div class="form-group">
                <label>Notes (optionnel)</label>
                <textarea id="fraisConsoRembNotes" rows="2" placeholder="Ex : virement bancaire effectué / espèces encaissées"></textarea>
              </div>

              <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:12px;margin-bottom:16px;font-size:.82rem;color:#1e40af;">
                ℹ️ Cette validation crée automatiquement l'écriture dans le grand livre de comptabilité (dépense pour le bénévole ou recette pour le compte de l'asso).
              </div>

              <div style="display:flex;gap:10px;">
                <button type="submit" id="fraisConsoRembBtnValider" class="btn btn-success" style="flex:1;">💾 Valider pour la compta</button>
                <button type="button" class="btn btn-ghost" onclick="Frais.closeRembourseConsommableModal()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <!-- Modale Fiche Détail Consommable -->
      <div class="modal" id="fraisConsommableDetailModal">
        <div class="modal-content" style="max-width:540px;">
          <div class="modal-header">
            <h2>Fiche consommable</h2>
            <button class="close-btn" onclick="Frais.closeConsommableDetail()">&times;</button>
          </div>
          <div class="modal-body" id="fraisConsommableDetailBody"></div>
        </div>
      </div>


      <!-- Modale Achat de stock -->
      <div class="modal" id="fraisAchatStockModal">
        <div class="modal-content" style="max-width:520px;">
          <div class="modal-header">
            <h2>\uD83D\uDED2 Achat de stock (Comptabilit\u00e9)</h2>
            <button class="close-btn" onclick="Frais.closeAchatStockModal()">&times;</button>
          </div>
          <div class="modal-body">
            <form id="fraisAchatStockForm" onsubmit="Frais.confirmerAchatStock(event)">
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="form-group">
                  <label>Date de l'achat *</label>
                  <input type="date" id="fraisAchatStockDate" required>
                </div>
                <div class="form-group">
                  <label>Montant (\u20ac) *</label>
                  <input type="number" step="0.01" min="0.01" id="fraisAchatStockMontant" required placeholder="0.00">
                </div>
              </div>

              <div class="form-group">
                <label>Fournisseur *</label>
                <input type="text" id="fraisAchatStockFournisseur" required placeholder="Ex : Leroy Merlin, Bricomarch\u00e9...">
              </div>

              <div class="form-group">
                <label>D\u00e9signation *</label>
                <input type="text" id="fraisAchatStockDesignation" required placeholder="Ex : Bo\u00eete de vis, chevilles, joints assortis">
              </div>

              <div class="form-group">
                <label>Mode de paiement *</label>
                <select id="fraisAchatStockMode" required>
                  <option value="Virement">Virement</option>
                  <option value="Esp\u00e8ces">Esp\u00e8ces</option>
                  <option value="CB" selected>CB</option>
                  <option value="Ch\u00e8que">Ch\u00e8que</option>
                </select>
              </div>

              <div class="form-group">
                <label>Note (optionnel)</label>
                <textarea id="fraisAchatStockNote" rows="2" placeholder="Ex : R\u00e9approvisionnement caisse atelier"></textarea>
              </div>

              <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:12px;margin-bottom:16px;font-size:.82rem;color:#1e40af;">
                \u2139\uFE0F Cr\u00e9e directement une d\u00e9pense (DEP) dans le grand livre sans rattacher d'article \u00e0 une intervention.
              </div>

              <div style="display:flex;gap:10px;">
                <button type="submit" class="btn btn-success" style="flex:1;">\uD83D\uDCBE Enregistrer la d\u00e9pense</button>
                <button type="button" class="btn btn-ghost" onclick="Frais.closeAchatStockModal()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <!-- Modale Ajout Consommable sur Intervention -->
      <div class="modal" id="fraisAjoutConsoModal">
        <div class="modal-content" style="max-width:560px;">
          <div class="modal-header">
            <h2>\u2795 Ajouter un consommable</h2>
            <button class="close-btn" onclick="Frais.closeAjoutConsommableModal()">&times;</button>
          </div>
          <div class="modal-body">
            <form id="fraisAjoutConsoForm" onsubmit="Frais.confirmerAjoutConsommable(event)">
              <input type="hidden" id="fraisAjoutConsoCategorie">

              <div class="form-group">
                <label>Intervention concern\u00e9e *</label>
                <select id="fraisAjoutConsoInterId" required style="width:100%;"></select>
              </div>

              <div class="form-group">
                <label>Catalogue articles (Param\u00e8tres)</label>
                <select id="fraisAjoutConsoArticleSelect" onchange="Frais.onAjoutConsoArticleSelect()" style="width:100%;"></select>
              </div>

              <div class="form-group">
                <label>D\u00e9signation de l'article *</label>
                <input type="text" id="fraisAjoutConsoNom" required placeholder="Ex : Serrure, ampoule LED, siphon...">
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="form-group">
                  <label>Quantit\u00e9 *</label>
                  <input type="number" step="0.01" min="0.01" id="fraisAjoutConsoQuantite" value="1" oninput="Frais.onAjoutConsoArticleSelect()" required>
                </div>
                <div class="form-group">
                  <label id="fraisAjoutConsoMontantLabel">Montant avanc\u00e9 (\u20ac) *</label>
                  <input type="number" step="0.01" min="0" id="fraisAjoutConsoMontant" value="0" oninput="Frais.onAjoutConsoRefacChange()" required>
                </div>
              </div>

              <div class="form-group">
                <label>Fournisseur (optionnel)</label>
                <input type="text" id="fraisAjoutConsoFournisseur" placeholder="Ex : Leroy Merlin, Stock atelier...">
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="form-group">
                  <label>Origine / Prise en charge *</label>
                  <select id="fraisAjoutConsoSource" onchange="Frais.onAjoutConsoSourceChange()" required>
                    <option value="benevole">\uD83D\uDC64 Avanc\u00e9 par un b\u00e9n\u00e9vole</option>
                    <option value="achat_asso">\uD83C\uDFE2 Achat direct association</option>
                    <option value="stock">\uD83D\uDCE6 Pr\u00e9lev\u00e9 sur stock asso</option>
                  </select>
                </div>
                <div class="form-group" id="fraisAjoutConsoBenevoleGroup">
                  <label>B\u00e9n\u00e9vole *</label>
                  <select id="fraisAjoutConsoBenevole" style="width:100%;"></select>
                </div>
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="form-group">
                  <label>Refacturation adh\u00e9rent *</label>
                  <select id="fraisAjoutConsoRefacMode" onchange="Frais.onAjoutConsoRefacChange()" required>
                    <option value="reference">Identique au montant</option>
                    <option value="libre">Montant libre</option>
                    <option value="non">Non refactur\u00e9</option>
                  </select>
                </div>
                <div class="form-group" id="fraisAjoutConsoRefacMontantGroup">
                  <label>Montant \u00e0 refacturer (\u20ac)</label>
                  <input type="number" step="0.01" min="0" id="fraisAjoutConsoRefacMontant" value="0">
                </div>
              </div>

              <div style="display:flex;gap:10px;margin-top:16px;">
                <button type="submit" class="btn btn-success" style="flex:1;">\uD83D\uDCBE Ajouter le consommable</button>
                <button type="button" class="btn btn-ghost" onclick="Frais.closeAjoutConsommableModal()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>
      <!-- Modale Modification Consommable -->
      <div class="modal" id="fraisConsommableEditModal">
        <div class="modal-content" style="max-width:520px;">
          <div class="modal-header">
            <h2>✏️ Modifier le consommable</h2>
            <button class="close-btn" onclick="Frais.closeConsommableEditModal()">&times;</button>
          </div>
          <div class="modal-body">
            <form onsubmit="Frais.saveConsommableEdit(event)">
              <input type="hidden" id="fraisConsoEditInterId">
              <input type="hidden" id="fraisConsoEditConsoId">

              <div class="form-group">
                <label>Article / Description *</label>
                <input type="text" id="fraisConsoEditNom" required placeholder="Ex : 🔩 Visserie et chevilles">
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="form-group">
                  <label>Montant (€) *</label>
                  <input type="number" step="0.01" min="0" id="fraisConsoEditMontant" required placeholder="0.00">
                </div>
                <div class="form-group">
                  <label>Fournisseur (opt.)</label>
                  <input type="text" id="fraisConsoEditFournisseur" placeholder="Ex : Leroy Merlin">
                </div>
              </div>

              <div class="form-group">
                <label>Qui a avancé / Qui règle ? *</label>
                <select id="fraisConsoEditPayeur" onchange="Frais.togglePayeurEditConsommable(this.value)" required>
                  <option value="benevole">🤝 Avancé par un bénévole (à rembourser)</option>
                  <option value="asso">🏢 Fourni par l'association / Réglé par adhérent</option>
                </select>
              </div>

              <div class="form-group" id="fraisConsoEditBenevoleContainer">
                <label>Bénévole concerné *</label>
                <select id="fraisConsoEditBenevole" style="width:100%;"></select>
              </div>

              <div style="display:flex;gap:10px;margin-top:16px;">
                <button type="submit" class="btn btn-success" style="flex:1;">💾 Enregistrer</button>
                <button type="button" class="btn btn-ghost" onclick="Frais.closeConsommableEditModal()">Annuler</button>
              </div>
            </form>
          </div>
        </div>
      </div>`;
  },

  onShow(params) {
    if (params && (params.tab === 'consommables' || params.sousOnglet === 'consommables')) {
      this.setSousOnglet('consommables');
      return;
    }
    if (params && (params.tab === 'deplacements' || params.sousOnglet === 'deplacements')) {
      this.setSousOnglet('deplacements');
      return;
    }
    this.render();
  }
};

Router.register({
  view: 'frais',
  title: 'Bénévoles & Frais',
  icon: '🚗',
  section: 'Activité',
  order: 3,
  getViewHTML: () => Frais.getViewHTML(),
  getModalsHTML: () => Frais.getModalsHTML(),
  onShow: (params) => Frais.onShow(params)
});
