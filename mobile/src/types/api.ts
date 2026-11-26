export type LedgerEntryType = 'DEBIT' | 'CREDIT';

export type LedgerCategory =
  | 'WALLET_INIT'
  | 'P2P'
  | 'SPLIT_PAY'
  | 'SPLIT_REFUND'
  | 'SPLIT_DELETE_REFUND';

export type SplitType = 'EQUAL' | 'CUSTOM';
export type SplitStatus = 'ACTIVE' | 'SETTLED' | 'DELETED';
export type ParticipantStatus =
  | 'PENDING'
  | 'PARTIAL_PENDING'
  | 'PAID'
  | 'REFUNDED'
  | 'CANCELLED';
export type RevisionAction = 'CREATE' | 'INCREASE' | 'REDUCE' | 'DELETE';

export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface UserProfile {
  id: string;
  name: string;
  phone: string;
  upiId: string;
  bankLabel: string;
  avatarColor: string;
  balance: number;
  createdAt: string;
}

export interface ContactUser {
  id: string;
  name: string;
  phone: string;
  upiId: string;
  avatarColor: string;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export type OtpPurpose = 'LOGIN' | 'REGISTER' | 'RESET_PIN';

export interface OtpRequestResponse {
  challengeId: string;
  phone: string;
  purpose: OtpPurpose;
  expiresInSeconds: number;
  deliveryChannel: string;
  demoOtp?: string | null;
}

export interface OtpSetupTokenResponse {
  setupToken: string;
  phone: string;
  name: string;
  expiresInSeconds: number;
}

export interface BalanceResponse {
  balance: number;
  bankLabel: string;
  upiId: string;
  checkedAt: string;
}

export interface LedgerEntry {
  id: string;
  txGroupId: string;
  userId: string;
  entryType: LedgerEntryType;
  category: LedgerCategory;
  amount: number;
  balanceAfter: number;
  counterpartyId: string | null;
  counterpartyName: string | null;
  note: string | null;
  referenceId: string | null;
  createdAt: string;
}

export interface SplitParticipant {
  id: string;
  userId: string;
  name: string;
  phone: string;
  upiId: string;
  avatarColor: string;
  isCreator: boolean;
  shareAmount: number;
  amountPaid: number;
  amountDue: number;
  status: ParticipantStatus;
  updatedAt: string;
}

export interface SplitRevision {
  id: string;
  version: number;
  previousTotal: number;
  newTotal: number;
  action: RevisionAction;
  summary: string | null;
  createdAt: string;
}

export interface SplitDetail {
  id: string;
  creatorId: string;
  creatorName: string;
  creatorUpiId: string;
  title: string;
  note: string | null;
  splitType: SplitType;
  includeCreator: boolean;
  totalAmount: number;
  version: number;
  status: SplitStatus;
  createdAt: string;
  updatedAt: string;
  participants: SplitParticipant[];
  revisions: SplitRevision[];
}

export interface RefundItem {
  userId: string;
  name: string;
  upiId: string;
  amountPaid: number;
  newShare: number;
  refundAmount: number;
}

export interface SolvencyPreview {
  splitId: string;
  action: 'REDUCE' | 'DELETE';
  currentTotal: number;
  proposedTotal: number;
  creatorBalance: number;
  totalRefundOwed: number;
  isSolvent: boolean;
  shortfall: number;
  refundItems: RefundItem[];
}

export interface NotificationItem {
  id: string;
  userId: string;
  splitId: string | null;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export type PaymentMethod = 'MANUAL' | 'SCAN_PAY';
export type TrustStatusValue = 'NONE' | 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED';

export interface TransferTrustStatusInfo {
  recipientId: string;
  recipientName: string;
  recipientUpiId: string;
  recipientPhone: string;
  trustStatus: TrustStatusValue;
  maxManualAmount: number | null;
  scanPayExempt: boolean;
}

export interface VerificationRequestItem {
  id: string;
  senderId: string;
  senderName: string;
  senderPhone: string;
  senderUpiId: string;
  senderAvatarColor: string;
  status: 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED';
  trialTxGroupId: string | null;
  createdAt: string;
  verifiedAt: string | null;
}

export interface RealtimeEvent {
  event:
    | 'wallet:updated'
    | 'notification:created'
    | 'trust:updated'
    | 'split:created'
    | 'split:updated'
    | 'split:deleted'
    | 'split:payment_received';
  payload: Record<string, unknown>;
}
