const DB_Storage = {
  async uploadAvatar(userId, file) {
    const ext = (file.name||'').split('.').pop().toLowerCase();
    const contentType = file.type || (ext==='png'?'image/png':ext==='webp'?'image/webp':'image/jpeg');
    const { data, error } = await _db.storage.from('avatars').upload(userId, file, { upsert: true, contentType });
    return { path: data?.path || userId, error };
  },

  getAvatarUrl(userId) {
    const { data } = _db.storage.from('avatars').getPublicUrl(userId);
    return data?.publicUrl || null;
  },

  async deleteAvatar(userId) {
    const { error } = await _db.storage.from('avatars').remove([userId]);
    return { error };
  },

  getAvatarUrls(ids) {
    const result = {};
    for(const id of ids){
      const { data } = _db.storage.from('avatars').getPublicUrl(id);
      if(data?.publicUrl) result[id] = data.publicUrl;
    }
    return result;
  },

  // Reads every photo name, 1,000 at a time (the storage API returns at most 1,000 per call)
  async listAvatarIds() {
    const ids = new Set();
    for (let page = 0; page < 50; page++) {
      const { data, error } = await _db.storage.from('avatars').list(undefined, { limit: 1000, offset: page * 1000, sortBy: { column: 'name', order: 'asc' } });
      if (error) { if (page === 0) throw error; break; }
      (data || []).forEach(f => ids.add(f.name));
      if (!data || data.length < 1000) break;
    }
    return ids;
  },

  async removeAvatars(ids) {
    let removed = 0;
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { error } = await _db.storage.from('avatars').remove(chunk);
      if (!error) removed += chunk.length;
    }
    return removed;
  },
};
