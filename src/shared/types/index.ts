export interface PasswordEntry {
  id: string;
  title: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  category: string;
  created_at: number;
  updated_at: number;
  is_favorite: boolean;
  password_history: PasswordHistoryEntry[];
  custom_fields?: CustomField[];
}

export type CustomFieldType = 'Text' | 'Password' | 'Multiline';

export interface CustomField {
  id: string;
  label: string;
  value: string;
  field_type: CustomFieldType;
}

export interface PasswordHistoryEntry {
  old_password: string;
  changed_at: number;
}

export interface CloudBackupItem {
  id: string;
  name: string;
  size?: number;
  created_time: string;
}

export interface GDriveStatusResponse {
  is_connected: boolean;
  connected_at?: number;
  client_id?: string;
}

export interface UpdateInfo {
  current_version: string;
  version: string;
  body?: string | null;
}
