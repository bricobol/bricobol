// ============================================================
// MODULE : UTILS — Fonctions utilitaires
// ============================================================
// Dates, formatage, échappement HTML, calculs de statuts.

const Utils = {

  // --- Dates ---
  todayISO() {
    return new Date().toISOString().split('T')[0];
  },

  addOneYear(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().split('T')[0];
  },

  formatDate(iso) {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  },

  daysUntil(iso) {
    if (!iso) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const exp = new Date(iso); exp.setHours(0, 0, 0, 0);
    return Math.ceil((exp - today) / (1000 * 60 * 60 * 24));
  },

  // --- Statut adhérent (actif / bientôt / expiré) ---
  statutAdherent(dateExpiration) {
    const d = this.daysUntil(dateExpiration);
    if (d === null) return 'actif';
    if (d < 0) return 'expire';
    if (d <= 60) return 'bientot';
    return 'actif';
  },

  statutLabel(s) {
    return { actif: 'À jour', bientot: 'Expire bientôt', expire: 'Expiré' }[s] || s;
  },

  statutBadge(s) {
    const map = { actif: 'badge-success', bientot: 'badge-warning', expire: 'badge-danger' };
    return `<span class="badge ${map[s] || 'badge-neutral'}">${this.statutLabel(s)}</span>`;
  },

  // --- Sécurité HTML ---
  escapeHtml(str) {
    if (str == null) return '';
    return String(str).replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  },

  // --- Formatage monétaire ---
  formatEuro(n) {
    if (n == null || isNaN(n)) return '0,00 €';
    return Number(n).toFixed(2).replace('.', ',') + ' €';
  },

  // --- Formatage kilométrique ---
  formatKm(n) {
    if (n == null || isNaN(n)) return '0 km';
    return Number(n).toFixed(1).replace('.', ',') + ' km';
  },

  // --- Tri commun : preference memorisee par liste (localStorage) ---
  // vue = identifiant de la liste, ex: 'interventions' ; valeurs : 'recent' ou 'ancien'
  getTri(vue, defaut) {
    try {
      const v = localStorage.getItem('bricobol_tri_' + vue);
      if (v === 'recent' || v === 'ancien') return v;
    } catch (e) { /* stockage indisponible */ }
    return defaut === 'ancien' ? 'ancien' : 'recent';
  },

  setTri(vue, valeur) {
    try { localStorage.setItem('bricobol_tri_' + vue, valeur); } catch (e) { /* ignore */ }
  },

  // Renvoie une COPIE triee. getKey(item) = chaine triable (ex: date ISO + heure).
  trierListe(list, vue, getKey, defaut) {
    const sens = this.getTri(vue, defaut) === 'ancien' ? 1 : -1;
    return list.slice().sort((a, b) => sens * String(getKey(a) || '').localeCompare(String(getKey(b) || '')));
  },

  // Liste deroulante de tri. onchange = code JS lance apres le choix (sans guillemets doubles).
  triSelectHTML(vue, onchange, defaut) {
    const cur = this.getTri(vue, defaut);
    return '<select onchange="Utils.setTri(\'' + vue + '\', this.value);' + (onchange || '') + '" style="padding:8px;border:1px solid var(--border);border-radius:8px;font-size:.85rem;background:#fff;">'
      + '<option value="recent"' + (cur === 'recent' ? ' selected' : '') + '>\u2193 Plus r\u00E9cents en haut</option>'
      + '<option value="ancien"' + (cur === 'ancien' ? ' selected' : '') + '>\u2191 Plus anciens en haut</option>'
      + '</select>';
  },

  // --- Gestion des mois ---
  MOIS_FR: ['Janvier', 'F\u00e9vrier', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Ao\u00fbt', 'Septembre', 'Octobre', 'Novembre', 'D\u00e9cembre'],

  nomMois(ym) {
    if (!ym || ym.length < 7) return '';
    const parts = ym.split('-');
    const y = parts[0];
    const m = parseInt(parts[1], 10) - 1;
    if (isNaN(m) || m < 0 || m > 11) return ym;
    return this.MOIS_FR[m] + ' ' + y;
  },

  _filtresMois: {},

  getMoisFiltre(vue) {
    return this._filtresMois[vue] || '';
  },

  setMoisFiltre(vue, m) {
    this._filtresMois[vue] = m || '';
  },

  extraireMoisListe(list, getDate) {
    const counts = {};
    (list || []).forEach(item => {
      const d = typeof getDate === 'function' ? getDate(item) : '';
      if (d && d.length >= 7) {
        const ym = d.substring(0, 7);
        counts[ym] = (counts[ym] || 0) + 1;
      }
    });
    return Object.keys(counts).sort((a, b) => b.localeCompare(a)).map(ym => ({
      key: ym,
      label: this.nomMois(ym) + ' (' + counts[ym] + ')',
      count: counts[ym]
    }));
  },

  filtrerParMois(list, vue, getDate) {
    const cur = this.getMoisFiltre(vue);
    if (!cur || typeof getDate !== 'function') return list;
    return list.filter(item => {
      const d = getDate(item);
      return d && d.startsWith(cur);
    });
  },

  moisSelectHTML(vue, list, getDate, onchange) {
    const cur = this.getMoisFiltre(vue);
    const mois = this.extraireMoisListe(list, getDate);
    let html = '<select onchange="Utils.setMoisFiltre(\'' + vue + '\', this.value); Utils.setPage(\'' + vue + '\', 1); ' + (onchange || '') + '" style="padding:8px;border:1px solid var(--border);border-radius:8px;font-size:.85rem;background:#fff;">';
    html += '<option value=""' + (!cur ? ' selected' : '') + '>Tous les mois</option>';
    mois.forEach(m => {
      html += '<option value="' + m.key + '"' + (cur === m.key ? ' selected' : '') + '>' + Utils.escapeHtml(m.label) + '</option>';
    });
    html += '</select>';
    return html;
  },

  // --- Pagination ---
  _pages: {},

  getPage(vue) {
    return this._pages[vue] || 1;
  },

  setPage(vue, p) {
    this._pages[vue] = Math.max(1, parseInt(p, 10) || 1);
  },

  getTaillePage(vue) {
    try {
      const v = localStorage.getItem('bricobol_taille_' + vue);
      if (v === 'tout' || v === '0') return 0;
      const n = parseInt(v, 10);
      if ([15, 30, 50].includes(n)) return n;
    } catch (e) {}
    return 15;
  },

  setTaillePage(vue, t) {
    try {
      localStorage.setItem('bricobol_taille_' + vue, String(t));
    } catch (e) {}
  },

  tailleSelectHTML(vue, onchange) {
    const cur = this.getTaillePage(vue);
    return '<select onchange="Utils.setTaillePage(\'' + vue + '\', this.value); Utils.setPage(\'' + vue + '\', 1); ' + (onchange || '') + '" style="padding:8px;border:1px solid var(--border);border-radius:8px;font-size:.85rem;background:#fff;">'
      + '<option value="15"' + (cur === 15 ? ' selected' : '') + '>15 par page</option>'
      + '<option value="30"' + (cur === 30 ? ' selected' : '') + '>30 par page</option>'
      + '<option value="50"' + (cur === 50 ? ' selected' : '') + '>50 par page</option>'
      + '<option value="tout"' + (cur === 0 ? ' selected' : '') + '>Tout afficher</option>'
      + '</select>';
  },

  paginerListe(list, vue) {
    const taille = this.getTaillePage(vue);
    const totalItems = (list || []).length;
    if (taille === 0 || totalItems === 0) {
      this.setPage(vue, 1);
      return {
        pageItems: list || [],
        page: 1,
        totalPages: 1,
        totalItems,
        taille: 0,
        debut: 0,
        fin: totalItems
      };
    }
    const totalPages = Math.max(1, Math.ceil(totalItems / taille));
    let page = this.getPage(vue);
    if (page > totalPages) page = totalPages;
    if (page < 1) page = 1;
    this.setPage(vue, page);

    const debut = (page - 1) * taille;
    const fin = Math.min(debut + taille, totalItems);
    const pageItems = list.slice(debut, fin);
    return {
      pageItems,
      page,
      totalPages,
      totalItems,
      taille,
      debut,
      fin
    };
  },

  paginationBandeauHTML(vue, pagin, onchange) {
    if (!pagin || pagin.totalPages <= 1) return '';
    const prevDisabled = pagin.page <= 1;
    const nextDisabled = pagin.page >= pagin.totalPages;
    return '<div class="pagination-bandeau" style="display:flex;justify-content:center;align-items:center;gap:12px;margin-top:16px;padding:12px;background:#fff;border:1px solid var(--border);border-radius:8px;font-size:.88rem;">'
      + '<button type="button" class="btn btn-ghost" style="padding:6px 12px;font-size:.85rem;cursor:' + (prevDisabled ? 'not-allowed' : 'pointer') + ';opacity:' + (prevDisabled ? '0.4' : '1') + ';" ' + (prevDisabled ? 'disabled' : 'onclick="Utils.setPage(\'' + vue + '\', ' + (pagin.page - 1) + '); ' + onchange + '"') + '>\u2039 Pr\u00e9c\u00e9dent</button>'
      + '<span style="font-weight:600;color:var(--text);">Page ' + pagin.page + ' sur ' + pagin.totalPages + '</span>'
      + '<button type="button" class="btn btn-ghost" style="padding:6px 12px;font-size:.85rem;cursor:' + (nextDisabled ? 'not-allowed' : 'pointer') + ';opacity:' + (nextDisabled ? '0.4' : '1') + ';" ' + (nextDisabled ? 'disabled' : 'onclick="Utils.setPage(\'' + vue + '\', ' + (pagin.page + 1) + '); ' + onchange + '"') + '>Suivant \u203a</button>'
      + '</div>';
  },

  // --- Barre unifiee au-dessus de chaque liste ---
  // [Tous les mois v] [v Plus recents en haut v] [15 par page v]
  barreListeHTML(opts) {
    const vue = opts.vue;
    const list = opts.list || [];
    const getDate = opts.getDate;
    const onchange = opts.onchange || '';
    const defautTri = opts.defautTri || 'recent';
    const avecMois = opts.avecMois !== false;

    let html = '<div class="barre-liste-outils" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">';
    if (avecMois && typeof getDate === 'function') {
      html += this.moisSelectHTML(vue, list, getDate, onchange);
    }
    html += this.triSelectHTML(vue, 'Utils.setPage(\'' + vue + '\', 1); ' + onchange, defautTri);
    html += this.tailleSelectHTML(vue, onchange);
    html += '</div>';
    return html;
  },

  // --- Titres de mois dans la liste ---
  rendreListeAvecMois(opts) {
    const pageItems = opts.pageItems || [];
    const allFilteredList = opts.allFilteredList || pageItems;
    const getDate = opts.getDate;
    const renderItem = opts.renderItem;
    const estTriParDate = opts.estTriParDate !== false;

    if (pageItems.length === 0) return '';
    if (!estTriParDate || typeof getDate !== 'function' || typeof renderItem !== 'function') {
      return pageItems.map(renderItem).join('');
    }

    // Calcul du total d'elements par mois sur la liste complete filtree
    const counts = {};
    allFilteredList.forEach(item => {
      const d = getDate(item);
      if (d && d.length >= 7) {
        const ym = d.substring(0, 7);
        counts[ym] = (counts[ym] || 0) + 1;
      }
    });

    let out = '';
    let moisEnCours = null;
    pageItems.forEach(item => {
      const d = getDate(item);
      const ym = (d && d.length >= 7) ? d.substring(0, 7) : '';
      if (ym && ym !== moisEnCours) {
        moisEnCours = ym;
        const nom = this.nomMois(ym);
        const nbMois = counts[ym] || 0;
        out += '<div class="titre-mois-separateur" style="padding:8px 12px;margin:12px 0 6px;background:#f8fafc;border-left:4px solid var(--accent);border-radius:4px;font-weight:700;font-size:.85rem;color:var(--text);display:flex;justify-content:space-between;align-items:center;">'
          + '<span>\uD83D\uDCC5 ' + Utils.escapeHtml(nom) + '</span>'
          + '<span style="font-size:.78rem;font-weight:600;color:#64748b;background:#e2e8f0;padding:2px 8px;border-radius:12px;">' + nbMois + '</span>'
          + '</div>';
      }
      out += renderItem(item);
    });
    return out;
  },

  // --- ID unique simple ---
  uid() {
    return Date.now() + Math.random();
  }
};
