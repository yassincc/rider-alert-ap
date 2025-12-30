
export interface GeoLocation {
  lat: number;
  lng: number;
}

export enum AlertType {
  POLICE = 'حاجز شرطة',
  TRAFFIC = 'ازدحام مروري',
  DANGER = 'خطر/لصوص',
  INFO = 'ملاحظة عامة'
}

export interface RiderAlert {
  id: string;
  type: AlertType;
  message: string;
  location: GeoLocation;
  timestamp: number;
  expiresAt: number;
  reporterId: string;
}

export interface UserTrack {
  id: string;
  name: string;
  location: GeoLocation;
  lastActive: number;
  joinedAt: number; // تاريخ الانضمام
  isBlocked: boolean;
  reportCount: number; 
}

export interface AppState {
  alerts: RiderAlert[];
  users: UserTrack[];
  isSelectingPickMethod: boolean;
  isAddingAlert: boolean;
  selectedLocation: GeoLocation | null;
  focusedAlertId: string | null;
  isAdmin: boolean;
  isAppDisabled: boolean; 
  currentUserLocation: GeoLocation | null;
  isSelfBlocked: boolean; // حالة حظر المستخدم الحالي
  showAdminLogin: boolean; 
}
