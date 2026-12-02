// ── Admin People builder ───────────────────────────────────────────────────
const AdminPeople = {

  build: function(self, s, accent, ctx) {
    const {activeBatch,activeMembers,approvedByContact} = ctx;

    const _prSearch=(s.peopleRosterSearch||'').toLowerCase().trim();
    const _filteredActiveMembers=_prSearch?activeMembers.filter(p=>p.name.toLowerCase().includes(_prSearch)||(p.contact||'').toLowerCase().includes(_prSearch)):activeMembers;
    // Inline panels on a sign-up card: decline with reason, move department
    const _signupPanels=(r)=>({
      isRejecting:s.rejectSignupId===r.id,
      rejectReason:s.rejectSignupId===r.id?(s.rejectSignupReason||''):'',
      onRejectReason:self.onRejectSignupReason,onConfirmReject:self.confirmRejectSignup,onCancelReject:self.cancelRejectSignup,
      confirmRejectLabel:s.rejectSignupSaving?'Declining…':'Confirm decline',
      isMoving:s.moveSignupId===r.id,onOpenMove:self.openMoveSignup(r.id),
      moveDeptVal:s.moveSignupId===r.id?(s.moveSignupDept||''):'',
      moveDeptOptions:Object.entries(Utils.DEPARTMENTS).filter(([v])=>v!==r.department).map(([value,{label}])=>({value,label})),
      onMoveDept:self.onMoveSignupDept,onConfirmMove:self.confirmMoveSignup,onCancelMove:self.cancelMoveSignup,
      confirmMoveLabel:s.moveSignupSaving?'Moving…':'Move Request',
      moveBtnOpacity:(s.moveSignupId===r.id&&s.moveSignupDept&&!s.moveSignupSaving)?1:0.55,
    });
    return {
      personnelList:_filteredActiveMembers.map(p=>{
        const av=s.avatars[p.id]||'';
        const _addedBySignup=approvedByContact.get(p.contact)||'';
        const _addedByAdmin=p.created_by||'';
        const approvedBy=_addedByAdmin||_addedBySignup;
        const approvedByLabel=_addedByAdmin?'Added by':'Approved by';
        return {...p,
          initials:Utils.initials(p.name),
          onCopyContact:self.copyContact(p.contact||''),
          onEditNote:self.openNote(p.id,p.notes||''),
          isEditingNote:s.editingNoteId===p.id,
          onAskDeactivate:self.askDeactivatePerson(p.id),
          isConfirmingDeactivate:s.confirmDeactivateId===p.id,
          statPresent:s.peopleStats[p.id]?.present??0,
          statMc:s.peopleStats[p.id]?.mc??0,
          statAbsent:s.peopleStats[p.id]?.absent??0,
          statPct:s.peopleStats[p.id]?.pct!=null?(s.peopleStats[p.id].pct+'%'):'No records',
          statPctColor:(s.peopleStatsLoaded&&(s.peopleStats[p.id]?.pct??null)!==null&&s.peopleStats[p.id]?.pct<75)?PAL.amberText:PAL.ink2,
          showStats:s.peopleStatsLoaded,
          lowAttendance:s.peopleStatsLoaded&&(s.peopleStats[p.id]?.pct??null)!==null&&s.peopleStats[p.id].pct<75,
          avatarStyle:Utils.avatarStyle(av),
          avatarInitials:av?'':Utils.initials(p.name),
          avatarCursor:av?'cursor:pointer;':'',
          onViewAvatar:av?self.openAvatarLightbox(av):null,
          isExpanded:s.rosterExpandedId===p.id,
          onToggleExpand:self.toggleRosterCard(p.id),
          onViewHistory:self.openPersonHistory(p.id),
          approvedBy, approvedByLabel,
          showApprovedBy:!!approvedBy,
          onResetPw:self.openResetPw(p.id),
          canResetPw:true, resetPwBtnLabel:p.auth_id?'Reset Password':'Set Password',
        };
      }),
      personnelListEmpty:activeMembers.length===0,
      personnelSearchNoResults:activeMembers.length>0&&_filteredActiveMembers.length===0,
      peopleRosterSearch:s.peopleRosterSearch||'', hasPeopleRosterSearch:!!_prSearch,
      onPeopleRosterSearch:self.onPeopleRosterSearch, clearPeopleRosterSearch:self.clearPeopleRosterSearch,
      cancelDeactivatePerson:self.cancelDeactivatePerson,
      confirmDeactivatePerson:self.confirmDeactivatePerson,
      memberSearchOpen:s.memberSearchOpen, openMemberSearch:self.openMemberSearch, closeMemberSearch:self.closeMemberSearch,
      memberSelectedCount:s.memberSearchSelected.length, hasMemberSelection:s.memberSearchSelected.length>0,
      confirmBulkDeleteOpen:s.confirmBulkDelete, bulkDeleting:s.bulkDeleting,
      askBulkDelete:self.askBulkDelete, cancelBulkDelete:self.cancelBulkDelete, executeBulkDelete:self.executeBulkDelete, clearMemberSelect:self.clearMemberSelect,
      onMemberSearchText:self.onMemberSearchText, memberSearchText:s.memberSearchText||'',
      memberSearchLoaded:s.memberSearchLoaded, deletingMember:s.deletingMember,
      confirmDeleteMemberId:s.confirmDeleteMemberId,
      cancelDeleteMember:self.cancelDeleteMember, confirmDeleteMember:self.confirmDeleteMember,
      setMemberStatusAll:self.onMemberSearchStatus('all'), setMemberStatusActive:self.onMemberSearchStatus('current'), setMemberStatusInactive:self.onMemberSearchStatus('past'), setMemberStatusRemoved:self.onMemberSearchStatus('removed'),
      ...(()=>{
        const mf=s.memberSearchStatus||'all';
        const _msBtn=f=>Utils.chip(mf===f,accent);
        return {memberStatusAllStyle:_msBtn('all'),memberStatusActiveStyle:_msBtn('current'),memberStatusInactiveStyle:_msBtn('past'),memberStatusRemovedStyle:_msBtn('removed')};
      })(),
      onMemberSearchCycle:self.onMemberSearchCycle, memberSearchCycle:s.memberSearchCycle||'all',
      memberCycleOptions:(()=>{
        const seen=new Set();
        const opts=[{value:'all',label:'All Cycles'}];
        const liveBatchId=(s.batches||[]).find(b=>b.is_live)?.id||null;
        if(liveBatchId) opts.push({value:liveBatchId,label:'Current Cycle'});
        s.memberSearchList.forEach(p=>{
          if(p.batch_id&&p.batch_id!==liveBatchId&&!seen.has(p.batch_id)){
            seen.add(p.batch_id);
            const b=(s.batches||[]).find(x=>x.id===p.batch_id);
            if(b) opts.push({value:p.batch_id,label:b.label||Utils.dateKey(new Date(b.start_date)).slice(0,7)});
          }
        });
        return opts;
      })(),
      ...(()=>{
        const PAGE_SIZE=20;
        const liveBatchId=(s.batches||[]).find(b=>b.is_live)?.id||null;
        const _mMeta=p=>{
          if(!p.is_active) return {status:'removed',label:'Removed',color:PAL.muted,bg:'#f0f2f5'};
          if(p.batch_id===liveBatchId) return {status:'current',label:'Current',color:PAL.green,bg:'#e7f3ec'};
          return {status:'past',label:'Past',color:PAL.amberText,bg:'#fff8ec'};
        };
        const q=(s.memberSearchText||'').toLowerCase().trim();
        const mf=s.memberSearchStatus||'all';
        const mc=s.memberSearchCycle||'all';
        const _getBatchLabel=p=>{const b=(s.batches||[]).find(x=>x.id===p.batch_id);return b?(b.label||Utils.dateKey(new Date(b.start_date)).slice(0,7)):'No cycle';};
        let filtered=s.memberSearchList;
        if(q) filtered=filtered.filter(p=>{const bl=_getBatchLabel(p).toLowerCase();return p.name.toLowerCase().includes(q)||(p.contact||'').toLowerCase().includes(q)||bl.includes(q);});
        if(mf!=='all') filtered=filtered.filter(p=>_mMeta(p).status===mf);
        if(mc!=='all') filtered=filtered.filter(p=>p.batch_id===mc);
        const totalPages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
        const page=Math.min(Math.max(1,s.memberSearchPage||1),totalPages);
        const paged=filtered.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);
        return {
          memberSearchRows:paged.map(p=>{
            const batchLabel=_getBatchLabel(p);
            const isConfirming=s.confirmDeleteMemberId===p.id;
            const _isSel=s.memberSearchSelected.includes(p.id);
            const mm=_mMeta(p);
            const av=s.avatars[p.id]||'';
            return {
              id:p.id, name:p.name, contact:p.contact||'', initials:Utils.initials(p.name),
              avatarStyle:Utils.avatarStyle(av), avatarCursor:av?'cursor:pointer;':'',
              onViewAvatar:av?self.openAvatarLightbox(av):null,
              statusLabel:mm.label, statusColor:mm.color, statusBg:mm.bg,
              batchLabel,
              isConfirming, onAskDelete:self.askDeleteMember(p.id),
              isSelected:_isSel, onToggleSelect:self.toggleMemberSelect(p.id),
              checkBorder:_isSel?'#3b5bdb':'#c8cdd6', checkBg:_isSel?'#3b5bdb':'#fff',
            };
          }),
          memberSearchEmpty:s.memberSearchLoaded&&filtered.length===0,
          memberSearchPage:page, memberSearchTotalPages:totalPages,
          memberSearchTotal:filtered.length,
          memberSearchHasPrev:page>1, memberSearchHasNext:page<totalPages,
          memberSearchShowPagination:totalPages>1,
          memberSearchPrevOpacity:page>1?'1':'0.35', memberSearchNextOpacity:page<totalPages?'1':'0.35',
          memberSearchPagePrev:()=>self.setState({memberSearchPage:Math.max(1,page-1)}),
          memberSearchPageNext:()=>self.setState({memberSearchPage:Math.min(totalPages,page+1)}),
          memberSearchPageLabel:`${page} / ${totalPages}`,
        };
      })(),
      leaveSearch:s.leaveSearch||'', onLeaveSearch:self.onLeaveSearch, clearLeaveSearch:self.clearLeaveSearch, hasLeaveSearch:!!(s.leaveSearch||'').trim(),
      leaveSearchOpen:!!(s.leaveSearchOpen), toggleLeaveSearch:()=>self.setState({leaveSearchOpen:!s.leaveSearchOpen}),
      leaveTypeFilter:s.leaveTypeFilter||'all',
      setLeaveTypeAll:()=>self.setState({leaveTypeFilter:'all'}),
      setLeaveTypeMc:()=>self.setState({leaveTypeFilter:'mc'}),
      setLeaveTypePersonal:()=>self.setState({leaveTypeFilter:'personal'}),
      ...(()=>{
        const _lq=(s.leaveSearch||'').toLowerCase().trim();
        const _tf=s.leaveTypeFilter||'all';
        const _fPill=(active)=>Utils.chip(active,accent);
        const filterAllStyle=_fPill(_tf==='all'),filterMcStyle=_fPill(_tf==='mc'),filterPersonalStyle=_fPill(_tf==='personal');
        const leaveFilterActive=!!_lq||_tf!=='all';
        const leaveSearchIconStyle=s.leaveSearchOpen?'-webkit-appearance:none;background:#f0f2f7;border:1px solid #c8cdd6;border-radius:var(--r-sm);padding:5px 8px;cursor:pointer;display:flex;align-items:center;color:var(--ink);flex-shrink:0;':'-webkit-appearance:none;background:none;border:1px solid #e3e6ec;border-radius:var(--r-sm);padding:5px 8px;cursor:pointer;display:flex;align-items:center;color:var(--muted);flex-shrink:0;';
        const _lb=_lq?(s.pendingLeaves||[]).filter(l=>(l.personnel?.name||'').toLowerCase().includes(_lq)||(l.personnel?.contact||'').includes(_lq)):(s.pendingLeaves||[]);
        const _lbf=_tf==='all'?_lb:_lb.filter(l=>_tf==='personal'?l.type==='personal'||l.type==='other':l.type===_tf);
        const _sorted=[..._lbf].sort((a,b)=>{const aMs=a.created_at?Date.now()-new Date(a.created_at).getTime():0;const bMs=b.created_at?Date.now()-new Date(b.created_at).getTime():0;return bMs-aMs;});
        const _leaveAllIds=_sorted.map(l=>l.id);
        const _allLeavesSel=_leaveAllIds.length>0&&_leaveAllIds.every(id=>(s.leaveSelectedIds||[]).includes(id));
        const _nowMs=Date.now(),_2d=172800000;
        return {
          pendingLeaves:_sorted.map(l=>{const _ms=l.created_at?_nowMs-new Date(l.created_at).getTime():0,_d=Math.floor(_ms/86400000),isExpired=_ms>_2d,timeAgo=!l.created_at?'':Utils.hhmm(new Date(l.created_at)),_av=s.avatars[l.personnel_id]||'';return({
            id:l.id,reason:l.reason||'',
            personName:l.personnel?.name||'Unknown',
            personContact:l.personnel?.contact||'',
            initials:Utils.initials(l.personnel?.name||'?'),
            avatarStyle:Utils.avatarStyle(_av),
            avatarInitials:_av?'':Utils.initials(l.personnel?.name||'?'),
            hasAvatar:!!_av, avatarCursor:_av?'cursor:pointer;':'',
            onViewAvatar:_av?self.openAvatarLightbox(_av):null,
            onCopyContact:self.copyContact(l.personnel?.contact||''),
            typeLabel:l.type==='mc'?'MC':'Personal Leave',
            typeBg:'#fdf6e9',
            typeColor:PAL.amberText,
            typeBorder:'#f0e2c2',
            dateLabel:l.date?Utils.fmtMed(new Date(l.date+'T00:00:00')):'',
            isSelected:(s.leaveSelectedIds||[]).includes(l.id),onToggleSelect:self.toggleLeaveSelect(l.id),
            checkBorder:(s.leaveSelectedIds||[]).includes(l.id)?'#3b5bdb':'#c8cdd6',
            checkBg:(s.leaveSelectedIds||[]).includes(l.id)?'#3b5bdb':'#fff',
            expiredOpacity:isExpired?'0.65':'1',expiredTimeColor:isExpired?PAL.red:PAL.muted,
            onApprove:self.approveLeave(l.id),onReject:self.rejectLeave(l.id),
            isRejectOpen:s.rejectLeaveId===l.id,
            rejectLeaveReason:s.rejectLeaveId===l.id?s.rejectLeaveReason:'',
            onRejectLeaveReason:self.onRejectLeaveReason,
            confirmRejectLeave:self.confirmRejectLeave,
            cancelRejectLeave:self.cancelRejectLeave,
            timeAgo,isExpired,
            leaveBusyOpacity:(s.approvingLeaveId===l.id||(s.confirmingDecline&&s.rejectLeaveId===l.id))?'0.45':'1',
            leaveBusyPE:(s.approvingLeaveId===l.id||(s.confirmingDecline&&s.rejectLeaveId===l.id))?'none':'auto',
            declineBusyOpacity:(s.confirmingDecline&&s.rejectLeaveId===l.id)?'0.45':'1',
            declineBusyPE:(s.confirmingDecline&&s.rejectLeaveId===l.id)?'none':'auto',
          });
          }),
          filterAllStyle,filterMcStyle,filterPersonalStyle,leaveFilterActive,leaveSearchIconStyle,
          leaveSearchHasNoResults:(!!_lq||_tf!=='all')&&(s.pendingLeaves||[]).length>0&&_sorted.length===0,
          allLeavesSelected:_allLeavesSel,
          selectAllLeaves:self.selectAllLeaves,clearAllLeavesSelection:self.clearAllLeavesSelection,
          leaveSelectAllBorder:_allLeavesSel?'#3b5bdb':'#c8cdd6',leaveSelectAllBg:_allLeavesSel?'#3b5bdb':'#fff',
        };
      })(),
      ...(()=>{
        const _plq=(s.processedLeavesSearch||'').toLowerCase().trim();
        const _plf=s.processedLeavesFilter||'all';
        const _PL_PS=10;
        let _pll=s.processedLeaves||[];
        if(_plq) _pll=_pll.filter(l=>(l.personnel?.name||'').toLowerCase().includes(_plq)||(l.personnel?.contact||'').includes(_plq));
        if(_plf!=='all') _pll=_pll.filter(l=>_plf==='mc'?l.type==='mc':(l.type==='personal'||l.type==='other'));
        const _plTotal=_pll.length,_plTotalPages=Math.max(1,Math.ceil(_plTotal/_PL_PS));
        const _plPage=Math.min(Math.max(1,s.processedLeavesPage||1),_plTotalPages);
        const _plPaged=_pll.slice((_plPage-1)*_PL_PS,_plPage*_PL_PS);
        const _plPill=(active)=>Utils.chip(active,accent);
        return {
          processedLeavesItems:_plPaged.map(l=>{const _av=s.avatars[l.personnel_id]||'';return({
            id:l.id,
            personName:l.personnel?.name||'Unknown',
            avatarStyle:Utils.avatarStyle(_av),
            avatarInitials:_av?'':Utils.initials(l.personnel?.name||'?'),
            avatarCursor:_av?'cursor:pointer;':'',
            onViewAvatar:_av?self.openAvatarLightbox(_av):null,
            dateLabel:l.date?Utils.fmtMed(new Date(l.date+'T00:00:00')):'',
            typeLabel:l.type==='mc'?'MC':'Personal Leave',
            typeBg:'#fdf6e9',
            typeColor:PAL.amberText,
            typeBorder:'#f0e2c2',
            statusLabel:l.status==='approved'?'Approved':'Declined',
            statusColor:l.status==='approved'?PAL.green:PAL.red,
            statusBg:l.status==='approved'?'#e7f3ec':'#f7e4e1',
            statusBorder:l.status==='approved'?'#b8dfc9':'#f1d0cc',
            leftBar:l.status==='approved'?PAL.green:PAL.red,
            reason:l.reason||'',
            hasReason:!!(l.reason),
            reviewedBy:l.reviewed_by||'',
            rejectionReason:l.rejection_reason||'',
            hasRejectionReason:!!(l.rejection_reason&&l.status==='rejected'),
          });}),
          hasProcessedLeaves:(s.processedLeaves||[]).length>0,
          processedLeavesCount:(s.processedLeaves||[]).length,
          processedLeavesHidden:!!(s.processedLeavesHidden),
          toggleProcessedLeaves:()=>self.setState({processedLeavesHidden:!s.processedLeavesHidden}),
          processedLeavesSearch:s.processedLeavesSearch||'',
          onProcessedLeavesSearch:(e)=>self.setState({processedLeavesSearch:e.target.value,processedLeavesPage:1}),
          clearProcessedLeavesSearch:()=>self.setState({processedLeavesSearch:'',processedLeavesPage:1}),
          hasProcessedLeavesSearch:!!_plq,
          setPlFilterAll:()=>self.setState({processedLeavesFilter:'all',processedLeavesPage:1}),
          setPlFilterMc:()=>self.setState({processedLeavesFilter:'mc',processedLeavesPage:1}),
          setPlFilterPersonal:()=>self.setState({processedLeavesFilter:'personal',processedLeavesPage:1}),
          plFilterAllStyle:_plPill(_plf==='all'),
          plFilterMcStyle:_plPill(_plf==='mc'),
          plFilterPersonalStyle:_plPill(_plf==='personal'),
          processedLeavesFilterNoResults:(s.processedLeaves||[]).length>0&&_plTotal===0,
          processedLeavesShowPagination:_plTotalPages>1,
          processedLeavesPrevOpacity:_plPage>1?'1':'0.35',
          processedLeavesNextOpacity:_plPage<_plTotalPages?'1':'0.35',
          processedLeavesPageLabel:`${_plPage} / ${_plTotalPages}`,
          processedLeavesPagePrev:()=>self.setState({processedLeavesPage:Math.max(1,_plPage-1)}),
          processedLeavesPageNext:()=>self.setState({processedLeavesPage:Math.min(_plTotalPages,_plPage+1)}),
        };
      })(),
      pendingLeavesCount:(s.pendingLeaves||[]).length,
      hasPendingLeaves:(s.pendingLeaves||[]).length>0,
      pendingLeavesLoaded:s.pendingLeavesLoaded,
      leaveSelectedCount:(s.leaveSelectedIds||[]).length,
      hasLeaveSelection:(s.leaveSelectedIds||[]).length>0,
      clearLeaveSelect:self.clearLeaveSelect,
      bulkApproveLeaves:self.bulkApproveLeaves,
      bulkApproveBtnText:s.bulkApprovingLeaves?'Approving…':('Approve '+(s.leaveSelectedIds||[]).length),
      bulkApproveBtnOpacity:s.bulkApprovingLeaves?'0.55':'1',
      declineReqLabel:'Decline '+((s.leaveSelectedIds||[]).length)+' request'+(((s.leaveSelectedIds||[]).length)===1?'':'s')+'?',
      deleteMemberBtnText:s.deletingMember?'Deleting…':'Yes, delete',
      deleteMemberBtnOpacity:s.deletingMember?'0.55':'1',
      bulkDeleteBtnText:s.bulkDeleting?'Deleting…':'Yes, delete all',
      bulkDeleteBtnOpacity:s.bulkDeleting?'0.55':'1',
      askBulkLeaveReject:self.askBulkLeaveReject,
      confirmBulkLeaveReject:!!(s.confirmBulkLeaveReject),
      bulkLeaveRejectReason:s.bulkLeaveRejectReason||'',
      onBulkLeaveRejectReason:self.onBulkLeaveRejectReason,
      executeBulkLeaveReject:self.executeBulkLeaveReject,
      cancelBulkLeaveReject:self.cancelBulkLeaveReject,
      bulkApprovingLeaves:!!(s.bulkApprovingLeaves),
      isMaster:s.isMaster,
      addAdminOpen:s.addAdminOpen, toggleAddAdmin:self.toggleAddAdmin,
      promoteAdminOpen:s.promoteAdminOpen, togglePromoteAdmin:self.togglePromoteAdmin,
      ...(()=>{
        // App Health card (Masters): each row is ok or needs attention
        const st=s.systemStatus, now=Date.now(), day=86400000;
        const fmt=(iso)=>{ if(!iso) return ''; const d=new Date(iso); return Utils.fmtShort(d)+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); };
        const rows=[];
        if(st){
          const ping=st.last_ping?new Date(st.last_ping).getTime():0;
          rows.push({label:'Keep-alive', value:ping?fmt(st.last_ping):'Never', ok:ping&&now-ping<2.5*day, hint:'Runs daily from Vercel so the free database never pauses.'});
          const bk=st.last_backup?new Date(st.last_backup).getTime():0;
          rows.push({label:'Last backup', value:bk?fmt(st.last_backup)+' · '+(st.backups||0)+' kept':'None yet', ok:bk&&now-bk<8.5*day, hint:'Taken weekly; the newest 8 are kept.'});
          const hu=st.holidays_until?new Date(st.holidays_until+'T00:00:00').getTime():0;
          rows.push({label:'Holidays known until', value:hu?Utils.fmtShort(new Date(st.holidays_until+'T00:00:00'))+' '+st.holidays_until.slice(0,4):'None', ok:hu&&hu-now>180*day, hint:'Filled in automatically when admins use the app.'});
          const need=['auto-mark-absent','deactivate-expired-personnel','monthly-data-cleanup','weekly-backup'];
          const have=Array.isArray(st.jobs)?st.jobs:null;
          const missing=have?need.filter(j=>!have.includes(j)):[];
          rows.push({label:'Nightly jobs', value:have===null?'Unknown':(missing.length?missing.length+' missing':'All 4 running'), ok:have!==null&&!missing.length, hint:missing.length?'Missing: '+missing.join(', '):'Auto-absent, end-of-cycle, monthly clean-up, weekly backup.'});
          rows.push({label:'Masters', value:String(st.masters||0), ok:(st.masters||0)>=2, hint:'Keep at least 2 so admins can always be managed.'});
        }
        const health=rows.map(r=>({...r, dotColor:r.ok?PAL.green:PAL.amberSolid, valueColor:r.ok?PAL.ink:PAL.amberText}));
        return {
          showSystemHealth:!!s.isMaster&&(!!st||!!s.systemStatusMissing),
          systemHealthRows:health,
          systemHealthMissing:!!s.systemStatusMissing,
          systemHealthAllOk:health.length>0&&health.every(r=>r.ok),
          downloadBackup:self.downloadBackup,
          backupBtnLabel:s.backupDownloading?'Preparing…':'Download Backup',
        };
      })(),
      openInfoSettings:self.openInfoSettings, closeInfoSettings:self.closeInfoSettings,
      infoSettingsOpen:!!s.infoSettingsOpen, saveInfoSettings:self.saveInfoSettings,
      infoSaveLabel:s.infoSaving?'Saving…':'Save', infoSaving:!!s.infoSaving,
      infoUseMyLocation:self.infoUseMyLocation, infoLocateLabel:s.infoLocating?'Locating…':'Use My Location',
      infoDeptLabel:Utils.deptLabel(self._myDept()),
      ...(()=>{
        const f=s.infoForm||{};
        const mk=(key,label,hint,opts={})=>({key,label,hint,value:f[key]||'',onInput:self.onInfoField(key),multiline:!!opts.multiline,notMultiline:!opts.multiline,placeholder:opts.placeholder||'',inputmode:opts.inputmode||'text'});
        return {
          infoFieldsBrief:[
            mk('role_title','Role title','Shown at the top of the Info tab.',{placeholder:'Ops Security'}),
            mk('shift_window','Shift times','Leave blank to show the times from Phase Timings.',{placeholder:'0900 to 1800, Lunch 1200 to 1330'}),
            mk('report_location','Reporting location','',{placeholder:'Bedok DHQ Canteen'}),
            mk('report_days','Reporting days','',{placeholder:'Monday to Friday'}),
            mk('attire','Attire','',{placeholder:'Civilian'}),
            mk('transport','Transport','Optional. Shown under attire.',{placeholder:'e.g. 5 min walk from Bedok MRT Exit B'}),
            mk('group_chat_link','Group chat link','WhatsApp or Telegram invite link. Shows a Message Group Chat button.',{placeholder:'https://chat.whatsapp.com/…',inputmode:'url'}),
            mk('duties','Duties','One per line.',{multiline:true}),
            mk('dekit_steps','Dekit day steps','One per line.',{multiline:true}),
          ],
          infoFieldsHq:[
            mk('hq_name','HQ name','Used in check-in messages.',{placeholder:'Bedok DHQ'}),
            mk('hq_lat','Latitude','',{placeholder:'1.332572',inputmode:'decimal'}),
            mk('hq_lon','Longitude','',{placeholder:'103.937189',inputmode:'decimal'}),
            mk('hq_range_m','Check-in range (m)','How close reservists must be to check in. 50 to 2000.',{placeholder:'250',inputmode:'numeric'}),
          ],
        };
      })(),
      mastersCount:(s.adminsList||[]).filter(a=>a.role==='master').length,
      showSingleMasterNote:!!s.isMaster&&(s.adminsList||[]).filter(a=>a.role==='master').length<2,
      cancelRoleChange:self.cancelRoleChange, confirmRoleChange:self.confirmRoleChange,
      adminsList:(s.adminsList||[]).map(a=>{
        const av=s.avatars[a.id]||'';
        return {
          id:a.id, name:a.name, contact:a.contact||'',
          roleLabel:a.role==='master'?'Master':'Admin',
          roleColor:a.role==='master'?PAL.amberText:PAL.ink2,
          roleBadgeBg:a.role==='master'?'#fdf6e9':'#f0f2f5',
          roleBadgeColor:a.role==='master'?PAL.amberText:PAL.ink2,
          avatarRing:a.role==='master'?'box-shadow:0 0 0 2.5px #e8c77a;':'',
          isMaster:a.role==='master',
          initials:Utils.initials(a.name),
          avatarStyle:Utils.avatarStyle(av),
          hasAvatar:!!av,
          avatarCursor:av?'cursor:pointer;':'',
          onViewAvatar:av?self.openAvatarLightbox(av):null,
          onCopyContact:self.copyContact(a.contact||''),
          canDeactivate:s.isMaster&&a.id!==s.currentUserId&&a.role!=='master',
          canResetPw:s.isMaster&&a.id!==s.currentUserId,
          hasActions:!!s.isMaster&&a.id!==s.currentUserId,
          canMakeMaster:!!s.isMaster&&a.role==='admin',
          canRemoveMaster:!!s.isMaster&&a.role==='master'&&a.id!==s.currentUserId&&(s.adminsList||[]).filter(x=>x.role==='master').length>1,
          onMakeMaster:self.askRoleChange(a.id,'master'),
          onRemoveMaster:self.askRoleChange(a.id,'admin'),
          isConfirmingRole:!!(s.confirmRoleChange&&s.confirmRoleChange.id===a.id),
          roleConfirmText:s.confirmRoleChange&&s.confirmRoleChange.id===a.id?(s.confirmRoleChange.to==='master'?'Make '+a.name+' a Master? Masters can add and remove admins.':'Remove the Master role from '+a.name+'?'):'',
          roleConfirmLabel:s.confirmRoleChange&&s.confirmRoleChange.to==='master'?'Make Master':'Remove Master',
          onAskDeactivate:self.askDeactivateAdmin(a.id),
          onResetAdminPw:s.isMaster&&a.id!==s.currentUserId?self.openResetPw(a.id):null,
          isConfirming:s.confirmDeactivateAdminId===a.id,
          onConfirmDeactivate:self.confirmDeactivateAdmin,
          onCancelDeactivate:self.cancelDeactivateAdmin,
        };
      }),
      showAvatarLightbox:!!s.avatarLightboxUrl,
      avatarLightboxStyle:s.avatarLightboxUrl?`width:240px;height:240px;border-radius:50%;background-image:url("${(s.avatarLightboxUrl).replace(/"/g,'%22')}");background-size:cover;background-position:center;box-shadow:0 8px 40px rgba(0,0,0,0.5);flex-shrink:0;`:'',
      closeAvatarLightbox:self.closeAvatarLightbox,
      npAdminName:s.npAdminName, onNpAdminName:self.onNpAdminName,
      npAdminContact:s.npAdminContact, onNpAdminContact:self.onNpAdminContact,
      npAdminPassword:s.npAdminPassword, onNpAdminPassword:self.onNpAdminPassword,
      addAdmin:self.addAdmin,
      npPwType:s.showNpPw?'text':'password', showNpPw:!!s.showNpPw, hideNpPw:!s.showNpPw, toggleNpPw:self.toggleNpPw,
      npAdminPwType:s.showNpAdminPw?'text':'password', showNpAdminPw:!!s.showNpAdminPw, hideNpAdminPw:!s.showNpAdminPw, toggleNpAdminPw:self.toggleNpAdminPw,
      resetPwType:s.showResetPw?'text':'password', showResetPw:!!s.showResetPw, hideResetPw:!s.showResetPw, toggleResetPw:self.toggleResetPw,
      generateResetPw:self.generateResetPw,
      promoteAdminId:s.promoteAdminId, promoteSearch:s.promoteSearch,
      onPromoteSearch:self.onPromoteSearch, onPromoteSearchKeyDown:self.onPromoteSearchKeyDown,
      promoteShowAllCycles:s.promoteShowAllCycles,
      setPromoteCurrentCycle:self.setPromoteCurrentCycle, setPromoteAllCycles:self.setPromoteAllCycles,
      promoteAdminTargetName:s.promoteAdminId?(s.promoteAdminName||''):'',
      promoteAdminTargetContact:s.promoteAdminId?(s.promoteAdminContact||''):'',
      clearPromoteSelection:self.clearPromoteSelection,
      ...(()=>{
        const segActive='flex:1;padding:5px 8px;background:#fff;border:none;border-radius:var(--r-sm);font-size:var(--fs-small);font-weight:600;color:var(--ink);cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,.1);';
        const segInactive='flex:1;padding:5px 8px;background:transparent;border:none;border-radius:var(--r-sm);font-size:var(--fs-small);font-weight:500;color:var(--ink-2);cursor:pointer;';
        return {
          promoteFilterCurrentStyle:!s.promoteShowAllCycles?segActive:segInactive,
          promoteFilterAllStyle:s.promoteShowAllCycles?segActive:segInactive,
        };
      })(),
      promoteNextPage:self.promoteNextPage, promotePrevPage:self.promotePrevPage,
      ...((pab=>{
        const PROMOTE_PAGE_SIZE=4;
        const all=(s.personnel||[]).filter(p=>p.is_active!==false&&(p.role||'reservist')==='reservist');
        const base=s.promoteShowAllCycles?all:all.filter(p=>pab&&p.batch_id===pab.id);
        const q=(s.promoteSearch||'').toLowerCase().trim();
        const filtered=q?base.filter(p=>p.name.toLowerCase().includes(q)||(p.contact||'').includes(q)):base;
        const allRows=[...filtered].sort((a,b)=>a.name.localeCompare(b.name)).map(p=>{
          const b=(s.batches||[]).find(b=>b.id===p.batch_id);
          const av=(s.avatars||{})[p.id];
          return {id:p.id,name:p.name,contact:p.contact||'',batchLabel:b?b.label:'',contactBatchLine:(p.contact||'')+(b?' · '+b.label:''),initials:Utils.initials(p.name)||'?',avatarStyle:Utils.avatarStyle(av),
            onSelect:()=>self.setState({promoteAdminId:p.id,promoteAdminName:p.name,promoteAdminContact:p.contact||'',confirmPromoteAdminId:null,promoteSearch:''})};
        });
        const promoteTotalPages=Math.max(1,Math.ceil(allRows.length/PROMOTE_PAGE_SIZE));
        const safePage=Math.min(s.promoteListPage||1,promoteTotalPages);
        const promoteFilteredList=allRows.slice((safePage-1)*PROMOTE_PAGE_SIZE, safePage*PROMOTE_PAGE_SIZE);
        return {
          promoteFilteredList, promoteListEmpty:allRows.length===0,
          promoteListPage:safePage, promoteTotalPages,
          promoteHasPrev:safePage>1, promoteHasNext:safePage<promoteTotalPages,
          promoteHasPrevColor:safePage>1?PAL.ink:PAL.muted, promoteHasPrevCursor:safePage>1?'pointer':'default',
          promoteHasNextColor:safePage<promoteTotalPages?PAL.ink:PAL.muted, promoteHasNextCursor:safePage<promoteTotalPages?'pointer':'default',
          promoteShowPagination:promoteTotalPages>1,
          promotePageInfo:`${safePage} / ${promoteTotalPages}`,
        };
      })(self._liveBatch(s.batches))),
      confirmPromoteAdminId:s.confirmPromoteAdminId,
      askPromoteAdmin:self.askPromoteAdmin,
      cancelPromoteAdmin:self.cancelPromoteAdmin,
      confirmPromoteAdmin:self.confirmPromoteAdmin,
      signupSearch:s.signupSearch||'', onSignupSearch:self.onSignupSearch, clearSignupSearch:self.clearSignupSearch, hasSignupSearch:!!(s.signupSearch||'').trim(),
      signupSearchOpen:!!(s.signupSearchOpen), toggleSignupSearch:()=>self.setState({signupSearchOpen:!s.signupSearchOpen}),
      signupTypeFilter:s.signupTypeFilter||'all',
      setSignupTypeAll:()=>self.setState({signupTypeFilter:'all'}),
      setSignupTypeNew:()=>self.setState({signupTypeFilter:'new'}),
      setSignupTypeReturning:()=>self.setState({signupTypeFilter:'returning'}),
      ...(()=>{
        const _approvedContacts=new Set((s.approvedSignups||[]).map(a=>(a.contact||'').replace(/[\s-]/g,'')));
        const _prevDeptMap={};
        (s.approvedSignups||[]).forEach(a=>{const c=(a.contact||'').replace(/[\s-]/g,'');if(!_prevDeptMap[c])_prevDeptMap[c]=a.department;});
        const _sq=(s.signupSearch||'').toLowerCase().trim();
        const _stf=s.signupTypeFilter||'all';
        const _fSignupPill=(active)=>Utils.chip(active,accent);
        const signupFilterAllStyle=_fSignupPill(_stf==='all'),signupFilterNewStyle=_fSignupPill(_stf==='new'),signupFilterReturningStyle=_fSignupPill(_stf==='returning');
        const signupFilterActive=!!_sq||_stf!=='all';
        const signupSearchIconStyle=s.signupSearchOpen?'-webkit-appearance:none;background:#f0f2f7;border:1px solid #c8cdd6;border-radius:var(--r-sm);padding:5px 8px;cursor:pointer;display:flex;align-items:center;color:var(--ink);flex-shrink:0;':'-webkit-appearance:none;background:none;border:1px solid #e3e6ec;border-radius:var(--r-sm);padding:5px 8px;cursor:pointer;display:flex;align-items:center;color:var(--muted);flex-shrink:0;';
        const _base=_sq?s.pendingSignups.filter(r=>r.name.toLowerCase().includes(_sq)||(r.contact||'').includes(_sq)):s.pendingSignups;
        const _basef=_stf==='all'?_base:_base.filter(r=>{const isRet=_approvedContacts.has((r.contact||'').replace(/[\s-]/g,''));return _stf==='returning'?isRet:!isRet;});
        return {
          signupFilterAllStyle,signupFilterNewStyle,signupFilterReturningStyle,signupFilterActive,signupSearchIconStyle,
          pendingSignups:_basef.map(r=>{
            const b=(s.batches||[]).find(b=>b.id===r.batch_id);
            const _rc=(r.contact||'').replace(/[\s-]/g,'');
            const isReactivation=_approvedContacts.has(_rc);
            const prevDept=isReactivation?(_prevDeptMap[_rc]||null):null;
            const isCrossDept=isReactivation&&!!prevDept&&prevDept!==r.department;
            const _matchId=(s.signupContactToId||{})[_rc]||null;
            const _av=_matchId?(s.avatars[_matchId]||''):'';
            return {id:r.id,name:r.name,contact:r.contact,batchLabel:b?b.label:'',initials:Utils.initials(r.name)||'?',
              avatarStyle:Utils.avatarStyle(_av),avatarInitials:_av?'':Utils.initials(r.name)||'?',hasAvatar:!!_av,avatarCursor:_av?'cursor:pointer;':'',onViewAvatar:_av?self.openAvatarLightbox(_av):null,
              createdAt:r.created_at?(new Date(r.created_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})+' · '+Utils.hhmm(new Date(r.created_at))):'',
              deptLabel:Utils.deptLabel(r.department),
              isReactivation,isNew:!isReactivation,
              isCrossDept, prevDeptLabel:isCrossDept?('Previously: '+Utils.deptLabel(prevDept)):'',
              onCopyContact:self.copyContact(r.contact||''),
              onApprove:self.approveSignup(r.id),onReject:self.rejectSignup(r.id),
              ..._signupPanels(r)};
          }),
          signupSearchHasNoResults:(!!_sq||_stf!=='all')&&s.pendingSignups.length>0&&_basef.length===0,
        };
      })(),
      hasPendingSignups:s.pendingSignups.length>0,
      pendingSignupsLoaded:!!(s.pendingSignupsLoaded),
      pendingSignupCount:s.pendingSignups.length,
      rejectedSignups:(()=>{
        const _norm=c=>(c||'').replace(/[\s-]/g,'');
        const _skip=new Set([...(s.pendingSignups||[]).map(r=>_norm(r.contact)),...(s.personnel||[]).map(p=>_norm(p.contact))]);
        return (s.rejectedSignups||[]).filter(r=>!_skip.has(_norm(r.contact))).map(r=>{
          const b=(s.batches||[]).find(b=>b.id===r.batch_id);
          const reviewedAt=r.reviewed_at?new Date(r.reviewed_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'';
          const isSuperseded=!!r.superseded_by;
          return {id:r.id,name:r.name,contact:r.contact,batchLabel:b?b.label:'',initials:Utils.initials(r.name)||'?',reviewedAt,reviewedBy:r.reviewed_by||'',onReopen:self.reopenSignup(r.id),
            rejectionReason:r.rejection_reason||'',hasRejectionReason:!!r.rejection_reason,
            isSuperseded,canAct:!isSuperseded,
            ..._signupPanels(r)};
        });
      })(),
      hasRejectedSignups:(()=>{const _norm=c=>(c||'').replace(/[\s-]/g,'');const _skip=new Set([...(s.pendingSignups||[]).map(r=>_norm(r.contact)),...(s.personnel||[]).map(p=>_norm(p.contact))]);return (s.rejectedSignups||[]).some(r=>!_skip.has(_norm(r.contact)));})(),
      rejectedSignupsLoaded:!!(s.rejectedSignupsLoaded),
      rejectedSignupCount:(()=>{const _norm=c=>(c||'').replace(/[\s-]/g,'');const _skip=new Set([...(s.pendingSignups||[]).map(r=>_norm(r.contact)),...(s.personnel||[]).map(p=>_norm(p.contact))]);return (s.rejectedSignups||[]).filter(r=>!_skip.has(_norm(r.contact))).length;})(),
      rejectedSignupsHidden:!!(s.rejectedSignupsHidden),
      rejectedSignupsChevronRotate:s.rejectedSignupsHidden?'-90':'0',
      toggleRejectedSignups:()=>self.setState({rejectedSignupsHidden:!s.rejectedSignupsHidden}),
      // People sub-tabs
      ...(()=>{
        const tab=s.peopleTab||'roster';
        const pendingTotal=s.pendingSignups.length+(s.pendingLeaves||[]).length;
        const ptBtn=(active)=>active
          ?'flex:1;padding:8px 4px;white-space:nowrap;background:#fff;border:none;border-radius:var(--r-sm);font-size:13px;font-weight:600;color:var(--ink);cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,.1);'
          :'flex:1;padding:8px 4px;white-space:nowrap;background:transparent;border:none;font-size:13px;font-weight:500;color:var(--ink-2);cursor:pointer;';
        return {
          ptRequests:tab==='requests', ptRoster:tab==='roster', ptAdmins:tab==='admins',
          ptRequestsLoading:!(s.pendingSignupsLoaded&&s.pendingLeavesLoaded),
          setPeopleTabRequests:()=>self.setState({peopleTab:'requests'}),
          setPeopleTabRoster:()=>self.setState({peopleTab:'roster'}),
          setPeopleTabAdmins:()=>self.setState({peopleTab:'admins'}),
          ptRequestsStyle:ptBtn(tab==='requests'),
          ptRosterStyle:ptBtn(tab==='roster'),
          ptAdminsStyle:ptBtn(tab==='admins'),
          pendingTotalCount:pendingTotal,
          hasPendingRequests:pendingTotal>0,
        };
      })(),
    };
  },

};
