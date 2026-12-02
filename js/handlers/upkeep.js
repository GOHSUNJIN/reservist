// ── Upkeep that runs by itself while admins use the app ─────────────────────
// No developer needed: once a day, the first admin to open the app copies
// newly published public holidays into the database (so the nightly
// auto-absent job keeps skipping them) and clears old photos.
const UpkeepHandlers = {

  // Everyone: the database holiday list backs up the public feed
  _loadDbHolidays: function() {
    const y = new Date().getFullYear();
    DB.system.listHolidays(`${y-1}-01-01`, `${y+2}-12-31`).then(rows=>{
      let added = false;
      for(const r of rows){ if(r.day && !Utils.SG_HOLIDAYS[r.day]){ Utils.SG_HOLIDAYS[r.day] = r.name; added = true; } }
      if(added) this.setState({});
    }).catch(()=>{});
  },

  _adminUpkeep: function() {
    const today = Utils.dateKey(this.baseDate());
    let last = null;
    try { last = localStorage.getItem('upkeep_day'); } catch {}
    if(last === today || this.state.demo) return;
    try { localStorage.setItem('upkeep_day', today); } catch {}
    setTimeout(async ()=>{
      await this._syncHolidays().catch(()=>{});
      await this._cleanupPhotos().catch(()=>{});
    }, 4000);
  },

  _syncHolidays: async function() {
    await (Utils._phLoad || Promise.resolve());
    const today = Utils.dateKey(this.baseDate());
    const days = Object.entries(Utils._phFeed || {})
      .filter(([d]) => d >= today)
      .map(([date, name]) => ({ date, name }))
      .slice(0, 80);
    if(!days.length) return 0;
    return DB.system.addHolidays(days);
  },

  // Photos of reservists who left more than 30 days ago
  _cleanupPhotos: async function() {
    const stale = await DB.system.stalePhotoIds();
    if(!stale.length) return 0;
    const existing = await DB.storage.listAvatarIds();
    const toDelete = stale.filter(id => existing.has(id));
    if(!toDelete.length) return 0;
    const n = await DB.storage.removeAvatars(toDelete);
    if(n) this._log('admin', 'photos.cleaned', { target_name: n + ' old photos removed' });
    return n;
  },

  // Masters: App Health card on People > Team
  _loadSystemStatus: async function() {
    try {
      const st = await DB.system.status();
      this.setState({ systemStatus: st, systemStatusMissing: false });
    } catch(e) {
      this.setState({ systemStatus: null, systemStatusMissing: true });
    }
  },

  downloadBackup: async function() {
    if(!this.state.isMaster || this.state.backupDownloading) return;
    this.setState({ backupDownloading: true });
    try {
      const b = await DB.system.latestBackup();
      if(!b){ this._toast('No backup yet. One is taken automatically within a day.', 'error'); return; }
      const day = String(b.taken_at || '').slice(0, 10) || Utils.dateKey(new Date());
      const blob = new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'reservistgo-backup-' + day + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      this._toast('Backup downloaded. Keep it somewhere safe; it holds personal data.');
      this._log('admin', 'backup.downloaded', { target_name: 'Backup ' + day });
    } catch(e) {
      this._toast('Could not download the backup. Try again.', 'error');
    } finally {
      this.setState({ backupDownloading: false });
    }
  },

  // ── Department settings (Info tab content, HQ and group chat) ─────────────
  // Blank values fall back to the built-in text in the builders.
  _ds: function(key, dept) {
    const row = (this.state.deptSettings || {})[dept || this._myDept()];
    if(!row) return null;
    const v = row[key];
    if(v === null || v === undefined || v === '') return null;
    if(Array.isArray(v) && !v.length) return null;
    return v;
  },

  _loadDeptSettings: async function() {
    try {
      const rows = await DB.system.deptSettings();
      const map = {};
      for(const r of rows) map[r.department] = r;
      this.setState({ deptSettings: map });
    } catch {}
  },

  openInfoSettings: function() {
    const dept = this._myDept();
    const r = (this.state.deptSettings || {})[dept] || {};
    const f = (k) => (r[k] === null || r[k] === undefined) ? '' : String(r[k]);
    this.setState({ infoSettingsOpen: true, infoSaving: false, infoForm: {
      role_title: f('role_title'), report_location: f('report_location'), report_days: f('report_days'),
      shift_window: f('shift_window'), attire: f('attire'), transport: f('transport'),
      group_chat_link: f('group_chat_link'),
      duties: (Array.isArray(r.duties) ? r.duties : []).join('\n'),
      dekit_steps: (Array.isArray(r.dekit_steps) ? r.dekit_steps : []).join('\n'),
      hq_name: f('hq_name'), hq_lat: f('hq_lat'), hq_lon: f('hq_lon'), hq_range_m: f('hq_range_m'),
    }});
  },
  closeInfoSettings: function() { this.setState({ infoSettingsOpen: false }); },
  onInfoField: function(key) { return (e) => { const v = e.target.value; this.setState(s => ({ infoForm: { ...s.infoForm, [key]: v } })); }; },

  infoUseMyLocation: function() {
    if(!navigator.geolocation){ this._toast('Location is not available on this device.', 'error'); return; }
    this.setState({ infoLocating: true });
    navigator.geolocation.getCurrentPosition(pos => {
      this.setState(s => ({ infoLocating: false, infoForm: { ...s.infoForm,
        hq_lat: pos.coords.latitude.toFixed(6), hq_lon: pos.coords.longitude.toFixed(6) } }));
      this._toast('Location filled in. Save to use it for check-in.');
    }, () => { this.setState({ infoLocating: false }); this._toast('Could not get your location. Allow location access and try again.', 'error'); },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  },

  saveInfoSettings: async function() {
    if(this.state.infoSaving) return;
    const f = this.state.infoForm || {};
    const lines = (t) => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
    const payload = { ...f, duties: lines(f.duties), dekit_steps: lines(f.dekit_steps) };
    const dept = this._myDept();
    this.setState({ infoSaving: true });
    try {
      if(!this.state.demo) await DB.system.saveDeptSettings(dept, payload);
      await this._loadDeptSettings();
      this.setState({ infoSettingsOpen: false, infoSaving: false });
      this._toast('Info and location saved for ' + Utils.deptLabel(dept) + '.');
    } catch(e) {
      const msg = String(e && e.message || '');
      this.setState({ infoSaving: false });
      this._toast(/function|schema cache|does not exist/i.test(msg) ? 'Run the latest database update first.' : (msg || 'Could not save. Try again.'), 'error');
    }
  },
};
