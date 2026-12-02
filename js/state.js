// ── Initial state factory ─────────────────────────────────────────────────
// Called once per component instance. Dynamic defaults (now, batchJumpDate,
// Sets, isOnline) are evaluated freshly each time so instances never share
// mutable references.
const makeInitialState = () => ({

  // ── Session and auth ────────────────────────────────────────────────────
  authed: false, role: null, authMode: 'login',
  currentUserId: null, me: null,
  authError: '', loading: false, accountDeleted: false,
  isMaster: false,
  realtimeChannel: null, realtimeLive: false,
  sessionExpiring: false, idleWarning: false,
  adminNotifGranted: false,

  // ── Auth forms ──────────────────────────────────────────────────────────
  loginContact: '', loginPassword: '', showLoginPw: false,
  suName: '', suContact: '', suPassword: '', suDepartment: '', showSuPw: false,
  forgotPasswordOpen: false,
  adminDeptFilter: 'ops_security',

  // ── Live data ───────────────────────────────────────────────────────────
  personnel: [], attendance: {}, attendanceCache: {}, approvedLeavesCache: {},
  batches: [], activeBatchIdx: 0,
  noReportDays: new Set(), noReportDaysCache: {},
  history: [],
  batchMembersCache: {}, deptLastBatchId: {},
  attendanceDate: null,

  // ── UI shell ────────────────────────────────────────────────────────────
  tab: 'checkin',
  now: new Date(), demo: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  offlinePending: false,
  isInAppBrowser: false, inAppBrowserName: '',
  toast: null,
  viewOffset: 0, selectedCalOffset: null,
  avatars: {}, noAvatarIds: new Set(),
  showA2hs: false, a2hsIsIos: false,
  helpOpen: false,

  // ── Check-in and GPS ────────────────────────────────────────────────────
  locStatus: 'idle', locDistance: null, locGpsMsg: '',
  locPhase: null, locSlow: false, locAccuracy: null, locPermErr: false, locRetryCount: 0,
  phaseSubmitting: false,
  showLateWarning: false,
  lateAlertDismissedCount: 0,

  // ── Roster and log ──────────────────────────────────────────────────────
  rosterSearch: '', rosterSort: 'name', rosterStatusFilter: 'all',
  rosterExpandedId: null,
  logSearch: '', logStatusFilter: 'all', logNoteSaving: false,
  markingAllAbsent: false, confirmMarkAllAbsent: false,
  markAllPresenting: false, confirmMarkAllPresent: false,
  editingNoteId: null, editingNoteText: '',
  logNoteId: null, logNoteText: '',
  timesEditId: null, timesEditP1: '', timesEditP2: '', timesEditP3: '', timesEditP4: '', timesEditSaving: false, timesEditErrField: null,
  waPreviewOpen: false, waPreviewText: '',

  // ── Batch and cycles ────────────────────────────────────────────────────
  newBatchDate: '',
  batchLoading: false, batchCreating: false,
  batchJumpDate: Utils.dateKey(new Date()),
  editingBatchLabel: false, batchLabelText: '',
  showArchivedBatches: false,
  cyclePickerOpen: false, cyclePickerYear: null, cyclePickerPage: 1,
  broadcastOpen: false, broadcastText: '', broadcastSaving: false,
  noReportBulkOpen: false, noReportBulkText: '',
  phaseTimingsOpen: false, phaseTimingsDraft: null, phaseTimingsSaving: false,
  ptOverrideEditId: null, ptOverrideDraft: null, ptOverrideSaving: false, ptOverrideSearch: '',

  // ── Personnel management ─────────────────────────────────────────────────
  peopleTab: 'roster',
  npName: '', npContact: '', npPassword: '', showNpPw: false,
  addPersonnelOpen: false, npReenrollRecord: null, npAddSearch: '', npDeactivatedPool: [],
  confirmDeactivateId: null,
  peopleStats: {}, peopleStatsLoaded: false,
  bulkAddOpen: false, bulkAddText: '', bulkAddParsed: [], bulkAddStep: 'input',
  bulkAddAdding: false, bulkAddPassword: '', showBulkAddPw: false,
  peopleRosterSearch: '',

  // ── Member search and history ────────────────────────────────────────────
  memberSearchOpen: false, memberSearchText: '', memberSearchList: [], memberSearchLoaded: false,
  memberSearchStatus: 'all', memberSearchCycle: 'all', memberSearchSelected: [], memberSearchPage: 1,
  confirmDeleteMemberId: null, deletingMember: false,
  confirmBulkDelete: false, bulkDeleting: false,
  personHistoryId: null, personHistoryRows: [], personHistoryLeaves: [], personHistoryLoading: false,
  personHistoryFilter: 'all', personHistoryPage: 1,
  confirmWipeHistoryId: null, wipingHistory: false,
  resetPwId: null, resetPwNew: '', resetPwSaving: false, showResetPw: false,

  // ── Signup requests ──────────────────────────────────────────────────────
  signupPending: false,
  pendingSignups: [], pendingSignupsLoaded: false,
  approvedSignups: [],
  rejectedSignups: [], rejectedSignupsLoaded: false,
  selectedSignupIds: [],
  signupSearch: '', signupTypeFilter: 'all', signupSearchOpen: false,
  rejectedSignupsHidden: true,
  signupContactToId: {},
  rejectSignupId: null, rejectSignupReason: '', rejectSignupSaving: false,
  moveSignupId: null, moveSignupDept: '', moveSignupSaving: false,

  // ── Declined applicant: "Apply Again" ────────────────────────────────────
  rejectedReq: null,
  pendingReq: null,

  // ── Forced password change (account created or reset by a supervisor) ────
  pwSetUser: null, setPwNew: '', setPwConfirm: '', showSetPw: false,

  // ── Leave requests ───────────────────────────────────────────────────────
  leaveOpen: false, leaveDate: '', leaveType: 'mc', leaveReason: '', leaveSubmitting: false,
  leaveHistFilter: 'all', cancelLeaveId: null,
  myPendingRequests: [],
  myLeaveHistory: [], myLeaveHistoryLoaded: false,
  pendingLeaves: [], pendingLeavesLoaded: false,
  leaveSearch: '', leaveTypeFilter: 'all', leaveSearchOpen: false,
  rejectLeaveId: null, rejectLeaveReason: '',
  approvingLeaveId: null, confirmingDecline: false,
  processedLeaves: [], processedLeavesLoaded: false, processedLeavesHidden: true,
  processedLeavesSearch: '', processedLeavesFilter: 'all', processedLeavesPage: 1,
  leaveSelectedIds: [], confirmBulkLeaveReject: false, bulkLeaveRejectReason: '', bulkApprovingLeaves: false,

  // ── Notes and welfare ────────────────────────────────────────────────────
  welfareNoteOpen: false, welfareNoteText: '', welfareNoteSaving: false,
  missedNoteOpen: false, missedNoteDateKey: null, missedNoteText: '',

  // ── History tab (reservist) ──────────────────────────────────────────────
  historyPage: 1, historyExpandedDates: [], historyLoaded: false,
  briefTab: 'info', mealHistory: [],

  // ── Avatar lightbox ──────────────────────────────────────────────────────
  avatarLightboxUrl: null,

  // ── Admin management ─────────────────────────────────────────────────────
  adminsList: [], adminsLoaded: false,
  npAdminName: '', npAdminContact: '', npAdminPassword: '', showNpAdminPw: false,
  addAdminOpen: false, confirmDeactivateAdminId: null, confirmRoleChange: null,
  systemStatus: null, systemStatusMissing: false, backupDownloading: false,
  deptSettings: {}, infoSettingsOpen: false, infoForm: {}, infoSaving: false, infoLocating: false,
  promoteAdminOpen: false,
  promoteAdminId: '', promoteAdminName: '', promoteAdminContact: '',
  confirmPromoteAdminId: null, promoteSearch: '',
  promoteShowAllCycles: false, promoteListPage: 1,

  // ── Account settings ─────────────────────────────────────────────────────
  accountOpen: false, confirmDelete: false, logoutConfirmOpen: false,
  changePwOpen: false, changeNameOpen: false,
  acctNameEdit: '',
  acctPwCurrent: '', acctPwNew: '', acctPwConfirm: '',
  acctPwError: '', acctPwSuccess: '', capsLock: false,
  acctNameError: '', acctNameSuccess: '',
  acctSaving: false, showAcctPw: false,

});
