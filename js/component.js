window.makeAppComponent = function(DCLogic) {
class AppComponent extends DCLogic {
  state = makeInitialState();

  constructor(...args) {
    super(...args);
    this._touchStartX = null;
    for (const methods of [
      InitHandlers, AuthHandlers, CheckinHandlers,
      SignupHandlers, RequestHandlers,
      PeopleHandlers, MemberSearchHandlers, AdminMgmtHandlers,
      BatchHandlers, ExportHandlers,
      RosterHandlers, AccountHandlers, MiscHandlers, UpkeepHandlers, DepartmentHandlers,
      AuthBuilders, NavBuilders, CheckinBuilders, CalendarBuilders, BriefingsBuilders, AdminBuilders, AccountBuilders,
    ]) {
      for (const [key, fn] of Object.entries(methods)) {
        if (typeof fn === 'function') this[key] = fn.bind(this);
      }
    }
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  componentDidMount(){
    this._lastDate = Utils.dateKey(new Date());
    this._lastMinute = Utils.hhmm(new Date());
    this._t = setInterval(()=>{
      const newNow = new Date();
      const newDate = Utils.dateKey(newNow);
      const newMinute = Utils.hhmm(newNow);
      if(newDate !== this._lastDate){
        this._lastDate = newDate; this._lastMinute = newMinute;
        this.setState({now:newNow}); this._onDateChange(newDate);
      } else if(newMinute !== this._lastMinute){
        this._lastMinute = newMinute;
        this.setState({now:newNow});
      }
      if(this.state.role==='admin' && this.state.realtimeChannel){
        const live = this.state.realtimeChannel.state === 'joined';
        if(live !== this.state.realtimeLive) this.setState({realtimeLive:live});
      }
    }, 1000);
    try{ this._offlineQueues = JSON.parse(localStorage.getItem('offlineQ')||'[]'); }catch{ this._offlineQueues=[]; }
    if(this._offlineQueues.length) this.setState({offlinePending:true});
    const {detected, name} = this._detectInAppBrowser();
    if(detected) this.setState({isInAppBrowser:true, inAppBrowserName:name});
    if(localStorage.getItem('admin_notif')==='1') this.setState({adminNotifGranted:true});
    this._init();
    this._onOnline = async () => {
      this.setState({isOnline:true});
      const pending = this._offlineQueues;
      if(pending.length && !this.state.demo && this.state.authed !== false && this.state.me?.is_active !== false){
        const failed = [];
        const refused = [];
        for(const pend of pending){
          let ok = true;
          if(pend.type==='phase'){
            const res = await DB.attendance.logPhase(pend.id, pend.date, pend.key, pend.time, pend.dist, pend.bypassed||false).catch(()=>{ ok=false; return null; });
            const err = res?.error;
            // 'rejected:...' means the server refused it (too late, another day); retrying won't help
            if(typeof err==='string' && err.startsWith('rejected:')) refused.push(pend);
            else if(err) ok=false;
            if(ok && !err && pend.key==='p1' && pend.dinnerMode!=null) DB.attendance.setDinnerMode(pend.id, pend.date, pend.dinnerMode).catch(()=>{});
          } else if(pend.type==='audit_log'){
            await DB.audit.log(pend.entry).catch(()=>{ ok=false; });
          } else {
            await DB.attendance.upsert(pend.id, pend.date, pend.status, pend.extras).catch(()=>{ ok=false; });
          }
          if(!ok){
            const retries=(pend._retries||0)+1;
            if(retries<3) failed.push({...pend,_retries:retries});
          }
        }
        this._offlineQueues = failed;
        try{ localStorage.setItem('offlineQ', JSON.stringify(failed)); }catch{}
        if(!failed.length){ this.setState({offlinePending:false}); }
        if(refused.length){ this._toast(`${refused.length===1?'An offline check-in was':refused.length+' offline check-ins were'} not accepted (sent too late or on another day). Ask your admin to correct your times.`,'error'); }
        else if(failed.length){ this._toast('Some check-ins failed to sync. Tap Retry.','error'); }
      }
      if(this.state.authed && !this.state.demo){
        if(this._refreshDebounce) clearTimeout(this._refreshDebounce);
        this._refreshDebounce = setTimeout(()=>this.refreshPage().catch(()=>{}), 2000);
      }
    };
    this._onOffline = () => this.setState({isOnline:false});
    window.addEventListener('online', this._onOnline);
    window.addEventListener('offline', this._onOffline);
    if(this._offlineQueues.length && navigator.onLine) setTimeout(()=>this._onOnline(), 800);
    this._onActivity = () => { if(this.state.authed) this._resetIdleTimer(); };
    window.addEventListener('pointerdown', this._onActivity);
    window.addEventListener('keydown', this._onActivity);
    this._onVisibilityChange = () => {
      if(!document.hidden && this.state.authed && this._lastActiveAt){
        const elapsed = Date.now() - this._lastActiveAt;
        if(elapsed >= 20*60*1000){ this._toast('Logged out due to inactivity.'); this.logout(); return; }
        else if(elapsed >= 18*60*1000){ this.setState({idleWarning:true}); }
        const newDate = Utils.dateKey(new Date());
        if(newDate !== this._lastDate){ this._lastDate = newDate; this._onDateChange(newDate); }
        if(this._offlineQueues.length && navigator.onLine){ this._onOnline(); }
        else if(elapsed >= 5*60*1000 && navigator.onLine && !this.state.demo && !this.state.realtimeLive){ this.refreshPage().catch(()=>{}); }
      }
    };
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  componentWillUnmount(){
    ['_toastTimer','_sessionWarnTimer','_idleWarnTimer','_idleLogoutTimer','_refreshDebounce'].forEach(t=>{if(this[t])clearTimeout(this[t]);});
    clearInterval(this._t);
    this._unsubscribeRealtime();
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    window.removeEventListener('online', this._onOnline);
    window.removeEventListener('offline', this._onOffline);
    window.removeEventListener('pointerdown', this._onActivity);
    window.removeEventListener('keydown', this._onActivity);
  }

  // ── Audit logging ─────────────────────────────────────────────────────────
  _log(category, action, meta) {
    if (this.state.demo) return;
    const me = this.cur();
    if (!me) return;
    const entry = {
      actor_id: me.id,
      actor_name: me.name,
      actor_role: me.role || 'reservist',
      department: (meta && meta.department !== undefined) ? meta.department : this._myDept(),
      category,
      action,
      target_id: (meta && meta.target_id) || null,
      target_name: (meta && meta.target_name) || null,
      meta: null,
    };
    if (meta) {
      const m = { ...meta };
      delete m.target_id; delete m.target_name; delete m.department;
      if (Object.keys(m).length) entry.meta = m;
    }
    if (!this.state.isOnline) {
      this._queuePush({ type: 'audit_log', entry });
      return;
    }
    DB.audit.log(entry).catch(() => { this._queuePush({ type: 'audit_log', entry }); });
  }

  // ── Render ────────────────────────────────────────────────────────────────
  renderVals(){
    const s=this.state;
    const accent=this.props.accent||PAL.blue;
    const orgName=this.props.orgName||'ReservistGO';
    const hqName=s.demo?'HQ':(this._ds('hq_name')||this.props.hqName||'Bedok DHQ');
    return {
      accent, orgName, hqName,
      bgOuter:'#cdd2da',
      bgContent:'#f6f7f9',
      showToast:!!s.toast, toastMsg:s.toast?.msg||'', toastBg:s.toast?.type==='error'?PAL.red:PAL.green, toastBorder:s.toast?.type==='error'?'#f1d3cf':'#cfe6d8',
      dismissToast:this.dismissToast,
      sessionExpiring:s.sessionExpiring, refreshSessionNow:this.refreshSessionNow,
      idleWarning:s.idleWarning, stayActive:this.stayActive,
      showA2hs:s.showA2hs, a2hsIsIos:s.a2hsIsIos, dismissA2hs:this.dismissA2hs,
      ...this._buildAuth(s, accent),
      ...this._buildNav(s, accent, orgName),
      ...this._buildCheckin(s, accent, hqName),
      ...this._buildCalendar(s, accent),
      ...this._buildAttendance(s),
      ...this._buildBriefings(s, accent),
      ...this._buildAdmin(s, accent),
      ...this._buildAccount(s, accent),
    };
  }
}
return AppComponent;
};
