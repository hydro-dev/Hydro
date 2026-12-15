export interface UserDoc {
  _id: number;
  uname: string;
  displayName?: string;
  avatarUrl?: string;
  school?: string;
  teamMembers?: number[];
  [key: string]: any;
}

export interface Tdoc {
  _id: string;
  docId: string;
  domainId?: string;
  owner: number;
  maintainer?: number[];
  title: string;
  content?: string;
  rule: string;
  beginAt: string;
  endAt: string;
  duration?: number;
  pids: number[];
  attend?: number;
  rated?: boolean;
  assign?: string[];
  allowTeam?: boolean;
  allowPrint?: boolean;
  lockAt?: string;
  unlocked?: boolean;
  score?: Record<string, number>;
  penaltyRules?: Record<string, number>;
  [key: string]: any;
}

export interface Tsdoc {
  attend?: boolean;
  subscribe?: number;
  startAt?: string;
  endAt?: string;
  displayName?: string;
  members?: number[];
  score?: number;
  time?: number;
  [key: string]: any;
}

export interface HiddenStatus {
  attend?: boolean;
  startAt?: string;
  endAt?: string;
  [key: string]: any;
}

export interface ProblemAttachment {
  name: string;
  size?: number;
}

export interface Pdoc {
  additional_file?: ProblemAttachment[];
  docId: number;
  pid?: string;
  title: string;
  config?: any;
  nAccept?: number;
  nSubmit?: number;
  [key: string]: any;
}

export interface Rdoc {
  _id: string;
  uid?: number;
  pid?: number;
  status?: number;
  score?: number;
  time?: number;
  memory?: number;
  lang?: string;
  [key: string]: any;
}

export interface ScratchDoc {
  rid?: string;
  score?: number;
  status?: number;
  penaltyScore?: number;
  [key: string]: any;
}

export interface ContestHints {
  status: 'ready' | 'live' | 'done';
  isNotStarted: boolean;
  isOngoing: boolean;
  isDone: boolean;
  isLocked: boolean;
  isAttended: boolean;
  isLoggedIn: boolean;
  canAttend: boolean;
  canManage: boolean;
  canViewProblems: boolean;
  canViewScoreboard: boolean;
  canViewAllRecord: boolean;
  canViewSelfRecord: boolean;
  requiresCode: boolean;
  allowTeam: boolean;
  teamOptions: { _id: number, displayName: string }[];
}

export interface UiHints {
  canCreateContest?: boolean;
  contest?: ContestHints;
  isLoggedIn?: boolean;
  problem?: ProblemHints;
  record?: RecordHints;
  user?: UserHints;
  contestEdit?: ContestEditHints;
  solution?: SolutionHints;
  [key: string]: any;
}

export interface SolutionHints {
  canCreate: boolean;
  canVote: boolean;
  canReply: boolean;
  canEdit: boolean;
  canEditSelf: boolean;
  canDeleteSelf: boolean;
  canDelete: boolean;
}

export interface ContestEditHints {
  isCreate: boolean;
  canAutoHide: boolean;
  canDelete: boolean;
  invitationCode: string;
  files: { name: string, size?: number, url: string }[];
}

export interface UserHints {
  avatarUrl?: string;
  canViewPrivateInfo: boolean;
}

export interface RecordHints {
  canViewJudgeStatistics: boolean;
  canRejudge?: boolean;
  canHack?: boolean;
  isOwn?: boolean;
}

export interface ProblemHints {
  canCreate: boolean;
  canSubmit: boolean;
  canRejudge: boolean;
  canViewDiscussion: boolean;
  canViewSolution: boolean;
  canEdit: boolean;
  isContestMode: boolean;
  categories: [string, string[]][];
  banks?: string[];
  domainName?: string;
  namespaces?: string[];
  defaultLang?: string;
}

export interface ScoreboardColumn {
  type: string;
  value: any;
  raw?: any;
  hover?: string;
  style?: string;
  score?: number;
  [key: string]: any;
}

export type ScoreboardRow = ScoreboardColumn[];

export interface PjaxFragment {
  html: string;
}

/** A very small subset of the Nunjucks data passed to each page. */
export interface PageArgs {
  UserContext: UserDoc;
  UiContext: {
    domainId: string;
    domain?: Record<string, any>;
    [key: string]: any;
  };
  uiHints?: UiHints;
  [key: string]: any;
}
