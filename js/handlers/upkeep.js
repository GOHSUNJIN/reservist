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
};
