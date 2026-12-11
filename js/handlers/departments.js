// ── Departments: Masters add, rename, archive, restore and delete ──────────
// Server functions come from scripts/sql/2026-12-11_13_departments.sql.
const DepartmentHandlers = {

  openDepartments: function() {
    this.setState({deptSheetOpen:true, deptRenaming:null, deptConfirmDelete:null, deptNewLabel:'', deptNewShort:'', deptNewKind:'ops_security'});
    this._loadDepartments();
  },
  closeDepartments: function() { if(!this.state.deptBusy) this.setState({deptSheetOpen:false, deptRenaming:null, deptConfirmDelete:null}); },

  onDeptNewLabel: function(e) { this.setState({deptNewLabel:e.target.value}); },
  onDeptNewShort: function(e) { this.setState({deptNewShort:e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)}); },
  setDeptNewKind: function(kind) { return () => this.setState({deptNewKind:kind}); },

  _deptError: function(e, fallback) {
    const m = (e && (e.message || e.details)) || '';
    this._toast(/does not exist|schema cache|404/i.test(m) ? 'Run the departments database update (2026-12-11_13) first.' : (m || fallback), 'error');
  },

  addDepartment: async function() {
    const label=(this.state.deptNewLabel||'').trim(), short=(this.state.deptNewShort||'').trim(), kind=this.state.deptNewKind||'ops_security';
    if(label.length<2){this._toast('Enter a department name.','error');return;}
    if(!/^[A-Z][A-Z0-9]{1,4}$/.test(short)){this._toast('Short code must be 2 to 5 letters or numbers, starting with a letter.','error');return;}
    this.setState({deptBusy:true});
    try{
      await DB.system.addDepartment(label, short, kind);
      await this._loadDepartments();
      this.setState({deptNewLabel:'', deptNewShort:'', deptNewKind:'ops_security'});
      this._toast(label+' added. Pick it in the Dept picker to add its first admin.');
      this._log('admin', 'department.added', { label, short, kind });
    }catch(e){ this._deptError(e, 'Could not add the department.'); }
    this.setState({deptBusy:false});
  },

  startRenameDept: function(slug) {
    return () => { const d=Utils.DEPARTMENTS[slug]||{}; this.setState({deptRenaming:slug, deptRenameLabel:d.label||'', deptRenameShort:d.short||'', deptConfirmDelete:null}); };
  },
  cancelRenameDept: function() { this.setState({deptRenaming:null}); },
  onDeptRenameLabel: function(e) { this.setState({deptRenameLabel:e.target.value}); },
  onDeptRenameShort: function(e) { this.setState({deptRenameShort:e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5)}); },

  saveRenameDept: async function() {
    const slug=this.state.deptRenaming; if(!slug) return;
    const label=(this.state.deptRenameLabel||'').trim(), short=(this.state.deptRenameShort||'').trim();
    if(label.length<2){this._toast('Enter a department name.','error');return;}
    if(!/^[A-Z][A-Z0-9]{1,4}$/.test(short)){this._toast('Short code must be 2 to 5 letters or numbers, starting with a letter.','error');return;}
    this.setState({deptBusy:true});
    try{
      await DB.system.renameDepartment(slug, label, short);
      await this._loadDepartments();
      this.setState({deptRenaming:null});
      this._toast('Department renamed.');
    }catch(e){ this._deptError(e, 'Could not rename the department.'); }
    this.setState({deptBusy:false});
  },

  toggleArchiveDept: function(slug, archive) {
    return async () => {
      this.setState({deptBusy:true, deptConfirmDelete:null, deptRenaming:null});
      try{
        await DB.system.setDepartmentArchived(slug, archive);
        await this._loadDepartments();
        this._toast(Utils.deptLabel(slug)+(archive?' archived. It no longer takes sign-ups.':' restored. It takes sign-ups again.'));
      }catch(e){ this._deptError(e, 'Could not update the department.'); }
      this.setState({deptBusy:false});
    };
  },

  askDeleteDept: function(slug) { return () => this.setState({deptConfirmDelete:slug, deptRenaming:null}); },
  cancelDeleteDept: function() { this.setState({deptConfirmDelete:null}); },

  confirmDeleteDept: async function() {
    const slug=this.state.deptConfirmDelete; if(!slug) return;
    const label=Utils.deptLabel(slug);
    this.setState({deptBusy:true});
    try{
      await DB.system.deleteDepartment(slug);
      await this._loadDepartments();
      if(this.state.adminDeptFilter===slug) this.setState({adminDeptFilter:Utils.openDeptOptions()[0]?.value||'ops_security'});
      this.setState({deptConfirmDelete:null});
      this._toast(label+' deleted.');
    }catch(e){ this._deptError(e, 'Could not delete the department.'); this.setState({deptConfirmDelete:null}); }
    this.setState({deptBusy:false});
  },

  // Props for the Departments sheet (Masters only)
  _buildDepartmentsProps: function(s) {
    const KIND={ops_security:'4 check-ins a day', cas:'2 check-ins a day', lnf:'4 check-ins a day, Mon to Sat'};
    const entries=Object.entries(Utils.DEPARTMENTS);
    const openCount=entries.filter(([,d])=>!d.archived).length;
    const kindBtn=on=>`flex:1;padding:0 10px;border-radius:var(--r-sm);cursor:pointer;-webkit-appearance:none;border:1px solid ${on?'var(--blue)':'#d4d9e2'};background:${on?'var(--blue)':'#fff'};color:${on?'#fff':'var(--ink-2)'};`;
    return {
      showDepartmentsCard:!!s.isMaster,
      departmentsSubtitle:openCount+(openCount===1?' department open':' departments open'),
      deptSheetOpen:!!s.deptSheetOpen, openDepartments:this.openDepartments, closeDepartments:this.closeDepartments,
      deptBusy:!!s.deptBusy, deptBusyOpacity:s.deptBusy?0.6:1,
      deptRows:entries.map(([slug,d])=>{
        const renaming=s.deptRenaming===slug, confirming=s.deptConfirmDelete===slug;
        return {
          slug, label:d.label, short:d.short, kindText:KIND[d.kind]||'',
          archived:!!d.archived, notArchived:!d.archived,
          showActions:!renaming&&!confirming, renaming, confirming,
          canDelete:!!d.archived,
          onRename:this.startRenameDept(slug), onArchive:this.toggleArchiveDept(slug,true), onRestore:this.toggleArchiveDept(slug,false),
          onDelete:this.askDeleteDept(slug),
          confirmText:'Delete '+d.label+'? This only works if nobody has ever been in it, and it can\'t be undone.',
        };
      }),
      deptRenameLabel:s.deptRenameLabel||'', deptRenameShort:s.deptRenameShort||'',
      onDeptRenameLabel:this.onDeptRenameLabel, onDeptRenameShort:this.onDeptRenameShort,
      saveRenameDept:this.saveRenameDept, cancelRenameDept:this.cancelRenameDept,
      confirmDeleteDept:this.confirmDeleteDept, cancelDeleteDept:this.cancelDeleteDept,
      deptNewLabel:s.deptNewLabel||'', deptNewShort:s.deptNewShort||'',
      onDeptNewLabel:this.onDeptNewLabel, onDeptNewShort:this.onDeptNewShort,
      deptKind4Style:kindBtn((s.deptNewKind||'ops_security')==='ops_security'), deptKind2Style:kindBtn(s.deptNewKind==='cas'),
      setDeptKind4:this.setDeptNewKind('ops_security'), setDeptKind2:this.setDeptNewKind('cas'),
      addDepartment:this.addDepartment,
    };
  },
};
