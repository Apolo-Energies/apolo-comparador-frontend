/** Avisos informativos de cambios en el contrato (no exigen volver a firmar). */

export type TermsNotificationStatus = 'Queued' | 'Sending' | 'Completed' | 'CompletedWithErrors';
export type TermsRecipientStatus = 'Pending' | 'Sent' | 'Failed';

export interface TermsNotification {
  id:                 string;
  contractTemplateId: string;
  templateCode:       string;
  templateVersion:    string;
  subject:            string;
  summary:            string;
  createdBy:          string | null;
  createdAt:          string;
  recipientCount:     number;
  sentCount:          number;
  failedCount:        number;
  status:             TermsNotificationStatus | string;
}

export interface TermsNotificationRecipient {
  id:         string;
  customerId: string;
  userId:     string | null;
  email:      string;
  fullName:   string;
  status:     TermsRecipientStatus | string;
  error:      string | null;
  sentAt:     string | null;
}

export interface TermsNotificationDetail extends TermsNotification {
  recipients: TermsNotificationRecipient[];
}

export interface TermsNotificationPage {
  items:      TermsNotification[];
  totalCount: number;
  page:       number;
  pageSize:   number;
  totalPages: number;
}

/** GET contract-templates/{id}/notify/preview */
export interface TermsNotificationPreview {
  subject:        string;
  html:           string;
  recipientCount: number;
}

/** POST contract-templates/{id}/notify */
export interface SendTermsNotificationRequest {
  subject?:       string;
  summary:        string;
  includePending: boolean;
}

export interface SendTermsNotificationResponse {
  notificationId: string;
  recipientCount: number;
}
