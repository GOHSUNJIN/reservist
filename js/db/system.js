// ── Upkeep: holidays, photo clean-up, backups, health ───────────────────────
// Server functions come from scripts/sql/2026-12-02_10_self_maintaining.sql.
// Every call fails quietly if that update has not been run yet.
const DB_System = {
  async listHolidays(from, to) {
    const { data, error } = await _db.rpc('list_public_holidays', { p_from: from, p_to: to });
    if (error) throw error;
    return data || [];
  },

  async addHolidays(days) {
    const { data, error } = await _db.rpc('add_public_holidays', { p_days: days });
    if (error) throw error;
    return data || 0;
  },

  async stalePhotoIds() {
    const { data, error } = await _db.rpc('stale_photo_ids');
    if (error) throw error;
    return (data || []).map(r => typeof r === 'string' ? r : (r.stale_photo_ids || Object.values(r)[0]));
  },

  async status() {
    const { data, error } = await _db.rpc('system_status');
    if (error) throw error;
    return data || null;
  },

  async latestBackup() {
    const { data, error } = await _db.rpc('latest_backup');
    if (error) throw error;
    return data || null;
  },

  async deptSettings() {
    const { data, error } = await _db.from('department_settings').select('*');
    if (error) throw error;
    return data || [];
  },

  async saveDeptSettings(dept, settings) {
    const { error } = await _db.rpc('save_department_settings', { p_dept: dept, p: settings });
    if (error) throw error;
  },
};
