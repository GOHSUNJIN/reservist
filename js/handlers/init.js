// ── Init and lifecycle handlers ───────────────────────────────────────────
const InitHandlers = {

  // Department names, codes and check-in styles. Keeps the built-in three if the
  // departments update has not been run yet or the request fails.
  _loadDepartments: async function() {
    try { Utils.setDepartments(await DB.system.listDepartments()); this.setState({deptsVersion:(this.state.deptsVersion||0)+1}); } catch(e) {}
  },

  _init: async function() {
    const y = new Date().getFullYear();
    Utils._phLoad = Utils.loadHolidays(y-1, y, y+1, y+2).catch(()=>{});
    const [batches, user] = await Promise.all([
      DB.batches.list().catch(()=>[]),
      DB.auth.session(),
      this._loadDepartments(),
    ]);
    if(batches.length){
      const liveIdx = batches.findIndex(b=>b.is_live);
      const activeBatchIdx = liveIdx>=0?liveIdx:0;
      const personnel = await DB.personnel.list().catch(()=>[]);
      this.setState({batches, activeBatchIdx, personnel});
    }
    if(user) await this._afterLogin(user, batches);
  },

  // Runs after a successful auth session is established; loads all user data and sets up realtime.
  _afterLogin: async function(user, prefetchedBatches) {
    const me = await DB.personnel.get(user.id).catch(()=>null);
    if(!me){
      const req = await DB.signupRequests.getByAuthId(user.id).catch(()=>null);
      if(req?.status==='rejected'){
        // Stay logged in on the declined screen so they can apply again.
        this.setState({authed:false,loading:false,authError:'',signupPending:false,authMode:'rejected',rejectedReq:req});
        return;
      }
      if(req?.status==='pending'){
        // Stay signed in on a calm status screen that explains what happens next.
        const open = await DB.batches.listOpenForSignup(req.department).catch(()=>[]);
        const intake = (open||[]).find(b=>b.id===req.batch_id);
        this.setState({authed:false,loading:false,authError:'',signupPending:false,authMode:'pending',pendingReq:{...req, intakeLabel:intake?.label||''}});
        return;
      }
      await DB.auth.logout();
      if(req?.status==='approved'){
        this.setState({authed:false,loading:false,authError:'Your signup was approved but your account setup is incomplete. Please contact your supervisor to fix this.'});
      } else {
        this.setState({authed:false,loading:false,authError:'Account setup incomplete. Please sign up again.'});
      }
      return;
    }
    const dept = me.department || 'ops_security';
    if(!me.is_active){
      const existingReq = await DB.signupRequests.getByAuthId(user.id).catch(()=>null)
        || await DB.signupRequests.getByContact(me.contact).catch(()=>null);
      // Re-enrolment declined after they became inactive: same declined screen
      const _declinedAt = existingReq?.reviewed_at || existingReq?.created_at;
      if(existingReq?.status==='rejected' && !existingReq.superseded_by
         && (!me.deactivated_at || (_declinedAt && new Date(_declinedAt) > new Date(me.deactivated_at)))){
        this.setState({authed:false,loading:false,authError:'',signupPending:false,authMode:'rejected',rejectedReq:existingReq});
        return;
      }
      if(existingReq?.status==='pending'){
        await DB.auth.logout();
        this.setState({authed:false,loading:false,authError:'Your re-enrollment request is pending supervisor approval. You will be notified once it is approved.'});
        return;
      }
      const deptBatches = await DB.batches.list(dept).catch(()=>[]);
      const liveBatch = deptBatches.find(b=>b.is_live);
      if(liveBatch){
        const {error:reqErr}=await DB.signupRequests.create({authId:user.id, name:me.name, contact:me.contact, batchId:liveBatch.id, department:dept}).catch(()=>({error:true}));
        await DB.auth.logout();
        if(reqErr){
          this.setState({authed:false,loading:false,authError:'Your account is inactive. We could not send a re-enrollment request automatically. Please contact your supervisor directly.'});
        } else {
          this.setState({authed:false,loading:false,authError:'Your account is inactive for this cycle. A re-enrollment request has been sent to your supervisor. If you need to change departments, sign up again and select the correct department.'});
        }
      } else {
        await DB.auth.logout();
        this.setState({authed:false,loading:false,authError:'Your account is inactive and there is no active cycle to enroll into. Please contact your supervisor.'});
      }
      return;
    }
    if(me.must_change_password && !this.state.demo){
      // Account created or reset by a supervisor: set a private password first
      this.setState({authed:false,loading:false,authError:'',authMode:'setpw',pwSetUser:user,setPwNew:'',setPwConfirm:'',showSetPw:false});
      return;
    }
    const _raw = localStorage.getItem('avatar_'+me.id);
    const _valid = _raw && _raw !== 'REMOVED' && (_raw.startsWith('http') || _raw.startsWith('data:'));
    const _invalid = _raw && _raw !== 'REMOVED' && !_valid;
    if(_invalid) localStorage.removeItem('avatar_'+me.id);
    if(_valid){
      this.setState(s=>({avatars:{...s.avatars,[me.id]:_raw}}));
      DB.storage.listAvatarIds().then(ids=>{
        if(!ids.has(me.id)){
          localStorage.removeItem('avatar_'+me.id);
          this.setState(s=>{const av={...s.avatars};delete av[me.id];return{avatars:av};});
        }
      }).catch(()=>{});
    } else if(!_raw || _invalid){
      DB.storage.listAvatarIds().then(ids=>{
        if(ids.has(me.id)){
          const url=DB.storage.getAvatarUrl(me.id);
          if(url){ this.setState(s=>({avatars:{...s.avatars,[me.id]:url}})); localStorage.setItem('avatar_'+me.id,url); }
        }
      }).catch(()=>{});
    }
    const isMaster = me.role === 'master';
    const role = (me.role === 'master' || me.role === 'admin') ? 'admin' : me.role || 'reservist';
    const today = Utils.dateKey(this.baseDate());

    let batches;
    if(prefetchedBatches?.length){
      const strict=prefetchedBatches.filter(b=>b.department===dept);
      batches=strict.length?strict:prefetchedBatches.filter(b=>!b.department);
    } else {
      batches=await DB.batches.list(dept).catch(()=>[]);
    }
    if(!batches.length) batches = await DB.batches.list(dept).catch(()=>[]);
    if(role==='admin'){
      batches = await this._ensureLiveBatch(batches, null, dept);
      batches = await this._ensureForwardBatches(batches, 8, dept);
    }
    this._loadDbHolidays();
    this._loadDeptSettings();
    if(role==='admin') this._adminUpkeep();
    if(isMaster) this._loadSystemStatus();

    const liveIdx = batches.findIndex(b=>b.is_live);
    const activeBatchIdx = liveIdx>=0?liveIdx:0;
    const activeBatch = batches[activeBatchIdx];

    if(role==='reservist'){
      const myBatch = batches.find(b=>b.id===me.batch_id);
      if(myBatch?.dekit_date && today > myBatch.dekit_date){
        const {error:deactivateErr} = await DB.personnel.deactivate(me.id).catch(()=>({error:true}));
        DB.leaves.cancelAllPendingByPerson(me.id).catch(()=>{});
        await DB.auth.logout();
        if(deactivateErr){
          this.setState({authed:false,role:null,authMode:'login',loading:false,authError:'Your cycle has ended but we could not fully deactivate your account. Please contact your supervisor.'});
        } else {
          this.setState({authed:false,role:null,authMode:'login',loading:false,accountDeleted:true});
        }
        return;
      }
    }

    const [personnel, attendance, approvedLeaves, noReportDays, history] = await Promise.all([
      DB.personnel.list(null, true, dept),
      DB.attendance.getForDate(today),
      DB.leaves.listApprovedForDate(today).catch(()=>[]),
      activeBatch ? DB.noReportDays.list(activeBatch.start_date, activeBatch.dekit_date||activeBatch.end_date, dept) : Promise.resolve(new Set()),
      DB.attendance.getHistory(me.id),
    ]);
    const _alMap={};
    for(const l of approvedLeaves) _alMap[l.personnel_id]={type:l.type,reason:l.reason||''};

    const _myPersonnelIds = new Set(personnel.map(p=>p.id));
    const _filteredAtt = role==='admin'
      ? Utils.filterByIds(attendance, _myPersonnelIds)
      : (attendance[me.id] !== undefined ? {[me.id]: attendance[me.id]} : {});
    this.setState({
      authed:true, role,
      tab: role==='admin'?'overview':'checkin',
      currentUserId: me.id,
      me, personnel, batches, activeBatchIdx,
      attendance: _filteredAtt, noReportDays, history, attendanceDate: today, historyLoaded: true,
      authError:'', loading:false, accountDeleted:false, demo:false, isMaster,
      adminDeptFilter: dept,
      approvedLeavesCache: {[today]: _alMap},
    });
    if(role==='admin'){
      this._subscribeRealtime(today);
      setTimeout(()=>Promise.all([
        this.loadRosterAvatars(),
        this.loadPendingLeaves(),
        this.loadPendingSignups(),
        this.loadApprovedSignups(),
        this.loadRejectedSignups(),
      ]), 0);
      this._subscribeAdminRequests();
      this._personnelDeactivationChannel = DB.realtime.subscribePersonnelDeactivations((row) => {
        if(!this.state.personnel.some(p=>p.id===row.id)) return;
        this._toast((row.name||'A reservist')+' has self-deactivated.');
        this.setState(s=>({personnel:s.personnel.filter(p=>p.id!==row.id)}));
      });
      if(typeof Notification !== 'undefined' && Notification.permission !== 'granted'){
        localStorage.removeItem('admin_notif');
        this.setState({adminNotifGranted:false});
      }
      setTimeout(()=>this.loadAdmins(), 0);
    }
    if(role==='reservist'){
      DB.leaves.myPending(me.id).then(reqs=>{this.setState({myPendingRequests:reqs});}).catch(()=>{});
      DB.leaves.myHistory(me.id).then(hist=>{this.setState({myLeaveHistory:hist,myLeaveHistoryLoaded:true});}).catch(()=>{this.setState({myLeaveHistoryLoaded:true});});
      setTimeout(()=>this.loadRosterAvatars(), 0);
      this._myPersonnelChannel = DB.realtime.subscribePersonnelStatus(me.id, (row) => {
        if(row.is_active === false){
          this._toast('Your account has been deactivated. Please contact your supervisor.','error');
          setTimeout(()=>this.logout(), 2500);
        }
      });
      this._myAttendanceChannel = DB.realtime.subscribeMyAttendance(me.id, (row) => {
        const todayKey = Utils.dateKey(this.baseDate());
        if(row.date === todayKey){
          this.setState(s=>{
            const existing=s.attendance[s.currentUserId]||{};
            const incoming=DB.attendance._toEntry(row);
            const merged={};
            for(const k of Object.keys(incoming)) merged[k]=incoming[k]??existing[k];
            return {attendance:{...s.attendance,[s.currentUserId]:merged}};
          });
        } else if(row.date < todayKey){
          const entry={date:row.date,...DB.attendance._toEntry(row)};
          this.setState(s=>{
            const exists=s.history.some(r=>r.date===row.date);
            const history=exists
              ? s.history.map(r=>r.date===row.date?entry:r)
              : [...s.history,entry].sort((a,b)=>b.date.localeCompare(a.date));
            return {history};
          });
        }
      });
      this._myLeaveChannel = DB.realtime.subscribeLeaveStatus(me.id, async (row) => {
        if(row.status !== 'pending'){
          this.setState(s=>({myPendingRequests:s.myPendingRequests.filter(r=>r.id!==row.id)}));
          if(row.status === 'rejected'){
            this._toast('Your leave request was declined.');
            DB.leaves.myHistory(me.id).then(hist=>this.setState({myLeaveHistory:hist,myLeaveHistoryLoaded:true})).catch(()=>{});
          }
          if(row.status === 'approved'){
            this._toast('Your leave request was approved.');
            const att = await DB.attendance.getForDate(Utils.dateKey(this.baseDate())).catch(()=>this.state.attendance);
            this.setState({attendance:att});
            DB.leaves.myHistory(me.id).then(hist=>this.setState({myLeaveHistory:hist,myLeaveHistoryLoaded:true})).catch(()=>{});
          }
          if(row.status === 'cancelled'){
            DB.leaves.myHistory(me.id).then(hist=>this.setState({myLeaveHistory:hist,myLeaveHistoryLoaded:true})).catch(()=>{});
          }
        }
      });
    }
    if(!this.state.demo) DB.auth.syncDisplayName(me.name).catch(()=>{});
    if(this._sessionWarnTimer) clearTimeout(this._sessionWarnTimer);
    this._sessionWarnTimer = setTimeout(()=>{ if(this.state.authed) this.setState({sessionExpiring:true}); }, 55*60*1000);
    setTimeout(()=>{ if(this._shouldShowA2hs()){ localStorage.setItem('a2hs_seen',Date.now().toString()); this.setState({showA2hs:true, a2hsIsIos:/iP(hone|od|ad)/.test(navigator.userAgent||'')}); } }, 30000);
    this._resetIdleTimer();
  },

  // Triggered when the calendar date rolls over midnight; auto-marks yesterday's pending as absent and reloads attendance.
  _onDateChange: async function(newDate) {
    if(!this.state.authed || this.state.demo) return;
    const dept = this._myDept();
    if(this.state.role==='admin'){
      const {attendanceDate:yesterday, attendance:yesterdayAtt, personnel, noReportDays} = this.state;
      const _batchForYesterday=this.state.batches.find(b=>b.start_date<=yesterday&&yesterday<=(b.dekit_date||b.end_date));
      if(yesterday && _batchForYesterday && Utils.isReportDay(new Date(yesterday+'T00:00:00'), dept) && !noReportDays.has(yesterday) && !Utils.holidayName(new Date(yesterday+'T00:00:00'))){
        const [approvedLeaves, freshPendingLeaves] = await Promise.all([
          DB.leaves.listApprovedForDate(yesterday).catch(()=>[]),
          DB.leaves.listPending(dept).catch(()=>[]),
        ]);
        const approvedLeaveIds = new Set(approvedLeaves.map(l=>l.personnel_id));
        const pendingLeavesForYesterday = freshPendingLeaves.filter(l=>l.date===yesterday);
        const pending = personnel.filter(p=>{
          const r = yesterdayAtt[p.id];
          if(p.role !== 'reservist') return false;
          // Only inside the person's own cycle (same rule as the nightly job)
          const pb = this.state.batches.find(b=>b.id===p.batch_id);
          if(!pb || yesterday < pb.start_date || yesterday > pb.end_date) return false;
          if(r && r.status !== 'pending') return false;
          if(approvedLeaveIds.has(p.id)) return false;
          return !pendingLeavesForYesterday.some(l => l.personnel_id === p.id);
        });
        if(pending.length) await Promise.all(pending.map(p=>DB.attendance.upsert(p.id, yesterday, 'absent', {}).catch(()=>{})));
      }
      let batches = await DB.batches.list(dept).catch(()=>this.state.batches);
      batches = await this._ensureLiveBatch(batches, newDate, dept);
      const liveIdx = batches.findIndex(b=>b.is_live);
      const activeBatch = batches[liveIdx>=0?liveIdx:0];
      const [att, nrd, newDateLeaves] = await Promise.all([
        DB.attendance.getForDate(newDate).catch(()=>({})),
        activeBatch ? DB.noReportDays.list(activeBatch.start_date, activeBatch.dekit_date||activeBatch.end_date, dept).catch(()=>new Set()) : Promise.resolve(new Set()),
        DB.leaves.listApprovedForDate(newDate).catch(()=>[]),
      ]);
      const _ndAlMap={};
      for(const l of newDateLeaves) _ndAlMap[l.personnel_id]={type:l.type,reason:l.reason||''};
      const _ndPersonnelIds=new Set(this.state.personnel.map(p=>p.id));
      const _ndFilteredAtt=Utils.filterByIds(att, _ndPersonnelIds);
      this._unsubscribeRealtime();
      this._subscribeRealtime(newDate);
      this.setState({batches, activeBatchIdx:liveIdx>=0?liveIdx:0, attendance:_ndFilteredAtt, attendanceDate:newDate, noReportDays:nrd, viewOffset:0, attendanceCache:{}, approvedLeavesCache:{[newDate]:_ndAlMap}, confirmMarkAllAbsent:false, lateAlertDismissedCount:0});
    } else if(this.state.role==='reservist'){
      const myBatch=this.state.batches.find(b=>b.id===this.state.me?.batch_id);
      if(myBatch?.dekit_date && newDate>myBatch.dekit_date){
        const {error:deactivateErr}=await DB.personnel.deactivate(this.state.me.id).catch(()=>({error:true}));
        await DB.auth.logout();
        if(deactivateErr){
          this.setState({authed:false,role:null,authMode:'login',loading:false,authError:'Your cycle has ended but we could not fully deactivate your account. Please contact your supervisor.'});
        } else {
          this.setState({authed:false,role:null,authMode:'login',loading:false,accountDeleted:true});
        }
        return;
      }
      const meId = this.state.currentUserId;
      const [att, hist, pendingReqs, leaveHist] = await Promise.all([
        DB.attendance.getForDate(newDate).catch(()=>({})),
        DB.attendance.getHistory(meId).catch(()=>[]),
        DB.leaves.myPending(meId).catch(()=>this.state.myPendingRequests),
        DB.leaves.myHistory(meId).catch(()=>this.state.myLeaveHistory),
      ]);
      this.setState({attendance:att, attendanceDate:newDate, history:hist, historyLoaded:true, myPendingRequests:pendingReqs, myLeaveHistory:leaveHist, myLeaveHistoryLoaded:true});
    }
  },

  // Activates a batch if none is live for today's date; creates new batches as needed to cover the current date.
  _ensureLiveBatch: async function(batches, overrideDate, dept) {
    if(this._ensureLiveBatchRunning) return DB.batches.list(dept).catch(()=>batches);
    this._ensureLiveBatchRunning = true;
    try {
      const today = overrideDate || Utils.dateKey(this.baseDate());
      const live = batches.find(b=>b.is_live);
      if(live && live.start_date<=today && live.end_date && today<=live.end_date){ return batches; }
      const current = batches.find(b=>b.start_date<=today && today<=b.end_date);
      if(current){
        await DB.batches.activate(current.id, dept).catch(()=>{});
        return await DB.batches.list(dept).catch(()=>batches);
      }
      let sorted = [...batches].sort((a,b)=>a.start_date>b.start_date?1:-1);
      // If today falls before all existing batches (e.g. dept deployed mid-cycle with a 1-day gap),
      // activate the nearest upcoming batch instead of creating more batches further in the future.
      if(sorted.length && sorted[0].start_date>today){
        await DB.batches.activate(sorted[0].id, dept).catch(()=>{});
        return await DB.batches.list(dept).catch(()=>batches);
      }
      const allBatches = await DB.batches.list().catch(()=>[]);
      for(let attempt=0; attempt<6; attempt++){
        const lastBatch = sorted[sorted.length-1];
        const fromDate = lastBatch?.end_date
          ? Utils.addDays(new Date(lastBatch.end_date+'T00:00:00'), 1)
          : new Date(today+'T00:00:00');
        const nextStart = Utils.deptKind(dept)==='lnf' ? Utils.nextBatchMonday(fromDate) : Utils.nextBatchTuesday(fromDate);
        const {start,end,dekit} = Utils.deptKind(dept)==='lnf' ? Utils.lnfBatchDatesFrom(nextStart) : Utils.batchDatesFrom(nextStart);
        const startStr=Utils.dateKey(start), endStr=Utils.dateKey(end), dekitStr=Utils.dateKey(dekit);
        const sameYear = [...allBatches, ...sorted].filter(b=>b.start_date.slice(0,4)===startStr.slice(0,4));
        const maxNum = sameYear.reduce((m,b)=>Math.max(m,parseInt((b.label||'').match(/^Cycle (\d+)\//)?.[1]||0, 10)),0);
        const sameDateBatch = allBatches.find(b=>b.start_date===startStr&&b.department!==dept);
        const sameDateCycleNum = sameDateBatch ? (parseInt((sameDateBatch.label||'').match(/^Cycle (\d+)\//)?.[1]||0,10)||0) : 0;
        const cycleNum = sameDateCycleNum || maxNum + 1;
        const label = Utils.batchLabel(startStr, endStr, cycleNum);
        const {data} = await DB.batches.create(label, startStr, endStr, dekitStr, dept).catch(()=>({}));
        if(data){ sorted.push(data); }
        if(startStr<=today && today<=dekitStr){
          if(data?.id) await DB.personnel.assignBatch(data.id, dept).catch(()=>{});
          break;
        }
        if(startStr>today) break;
      }
      return await DB.batches.list(dept).catch(()=>sorted);
    } finally {
      this._ensureLiveBatchRunning = false;
    }
  },

  // Pre-creates upcoming batches so admins can navigate forward without gaps.
  _ensureForwardBatches: async function(batches, ahead=3, dept) {
    const today = Utils.dateKey(this.baseDate());
    let sorted = [...batches].sort((a,b)=>a.start_date>b.start_date?1:-1);
    const futureBatches = sorted.filter(b=>b.start_date>today);
    const needed = ahead-futureBatches.length;
    if(needed<=0) return batches;
    const prevLiveId = sorted.find(b=>b.is_live)?.id;
    const allBatches = await DB.batches.list().catch(()=>[]);
    for(let i=0; i<needed; i++){
      const lastBatch = sorted[sorted.length-1];
      const fromDate = lastBatch?.end_date
        ? Utils.addDays(new Date(lastBatch.end_date+'T00:00:00'), 1)
        : new Date(today+'T00:00:00');
      const nextStart = Utils.deptKind(dept)==='lnf' ? Utils.nextBatchMonday(fromDate) : Utils.nextBatchTuesday(fromDate);
      const {start,end,dekit} = Utils.deptKind(dept)==='lnf' ? Utils.lnfBatchDatesFrom(nextStart) : Utils.batchDatesFrom(nextStart);
      const startStr=Utils.dateKey(start), endStr=Utils.dateKey(end), dekitStr=Utils.dateKey(dekit);
      const sameYear = [...allBatches, ...sorted].filter(b=>b.start_date.slice(0,4)===startStr.slice(0,4));
      const maxNum = sameYear.reduce((m,b)=>Math.max(m,parseInt((b.label||'').match(/^Cycle (\d+)\//)?.[1]||0, 10)),0);
      const sameDateBatch = allBatches.find(b=>b.start_date===startStr&&b.department!==dept);
      const sameDateCycleNum = sameDateBatch ? (parseInt((sameDateBatch.label||'').match(/^Cycle (\d+)\//)?.[1]||0,10)||0) : 0;
      const cycleNum = sameDateCycleNum || maxNum + 1;
      const label = Utils.batchLabel(startStr, endStr, cycleNum);
      const {data} = await DB.batches.create(label, startStr, endStr, dekitStr, dept).catch(()=>({}));
      if(data) sorted.push(data); else break;
    }
    if(prevLiveId){
      await DB.batches.activate(prevLiveId, dept).catch(()=>{});
    } else {
      const fresh = await DB.batches.list(dept).catch(()=>sorted);
      return this._ensureLiveBatch(fresh, null, dept);
    }
    return DB.batches.list(dept).catch(()=>sorted);
  },

  // Fetches and caches attendance for a given day offset if not already cached.
  _loadDateAttendance: async function(off) {
    if(off===0) return;
    const d = this.dateForOffset(off);
    const dk = Utils.dateKey(d);
    if(this.state.attendanceCache[dk]) return;
    const [data, approvedLeaves] = await Promise.all([
      DB.attendance.getForDate(dk).catch(()=>({})),
      DB.leaves.listApprovedForDate(dk).catch(()=>[]),
    ]);
    const alMap={};
    for(const l of approvedLeaves) alMap[l.personnel_id]={type:l.type,reason:l.reason||''};
    this.setState(s=>{
      const cache={...s.attendanceCache,[dk]:data};
      const keys=Object.keys(cache).sort();
      if(keys.length>30) keys.slice(0,keys.length-30).forEach(k=>delete cache[k]);
      return {attendanceCache:cache, approvedLeavesCache:{...s.approvedLeavesCache,[dk]:alMap}};
    });
  },

  // Returns the currently live batch, falling back to the first batch in the list.
  _liveBatch: function(batches) {
    const list = batches || this.state.batches;
    return list.find(b=>b.is_live) || list[0] || null;
  },

  // Resets the idle-logout countdown; warns after 18 min and logs out after 20 min of inactivity.
  _resetIdleTimer: function() {
    this._lastActiveAt = Date.now();
    if(this._idleWarnTimer) clearTimeout(this._idleWarnTimer);
    if(this._idleLogoutTimer) clearTimeout(this._idleLogoutTimer);
    if(this.state.idleWarning) this.setState({idleWarning:false});
    this._idleWarnTimer = setTimeout(()=>{ if(this.state.authed) this.setState({idleWarning:true}); }, 18*60*1000);
    this._idleLogoutTimer = setTimeout(()=>{ if(this.state.authed){ this._toast('Logged out due to inactivity.'); this.logout(); } }, 20*60*1000);
  },

  // Tears down all active Supabase realtime channels.
  _unsubscribeRealtime: function() {
    DB.realtime.unsubscribe(this.state.realtimeChannel);
    if(this._myPersonnelChannel){ DB.realtime.unsubscribe(this._myPersonnelChannel); this._myPersonnelChannel = null; }
    if(this._myLeaveChannel){ DB.realtime.unsubscribe(this._myLeaveChannel); this._myLeaveChannel = null; }
    if(this._myAttendanceChannel){ DB.realtime.unsubscribe(this._myAttendanceChannel); this._myAttendanceChannel = null; }
    if(this._adminRequestsChannel){ DB.realtime.unsubscribe(this._adminRequestsChannel); this._adminRequestsChannel = null; }
    if(this._personnelDeactivationChannel){ DB.realtime.unsubscribe(this._personnelDeactivationChannel); this._personnelDeactivationChannel = null; }
  },

};
