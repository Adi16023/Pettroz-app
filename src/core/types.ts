export type Role = "super_admin" | "owner" | "manager" | "staff" | "credit_customer" | "auditor" | "accounts_auditor" | "admin" | "hr" | "employee";
export type StaffType = "cashier" | "pump_boy" | "supervisor" | "air_boy" | "dsm" | "custom";
export interface User {
  id: string;
  name: string;
  role: Role;
  phone?: string | null;
  email?: string | null;
  designation?: string | null;
  staffType?: StaffType | null;
  outletIds: string[];
  permissionGrants: string[];
  permissionRevokes: string[];
  managerCanAssign?: boolean;
  dealerId?: string | null;
  businessType?: string | null;
  businessName?: string | null;
  officeAddress?: string | null;
}
export interface Outlet { id: string; name: string; code: string; brand?: string | null; city?: string | null }
export interface ApiRecord { [key: string]: unknown }
export interface DocumentLine {
  id?: string;
  productId?: string | null;
  productName?: string | null;
  equipmentId?: string | null;
  description?: string | null;
  qty: number;
  rate: number;
  amount: number;
  testQty?: number;
  stockCost?: number | null;
}
export interface Document {
  id: string; outletId: string; kind: string; status: string; docDate: string;
  docNo?: string | null; partyId?: string | null; partyName?: string | null;
  shiftId?: string | null; amount: number; net: number; tax?: number; charges?: number;
  mode?: string | null; category?: string | null; note?: string | null;
  reference?: string | null; vehicle?: string | null; lines: DocumentLine[];
}
export interface Party extends User {
  active?: boolean; designation?: string | null; outstanding?: number; overdue?: number;
  address?: string | null; creditLimit?: number | null; vehicle?: string | null;
  profile?: ApiRecord;
}
export interface Product {
  id: string; name: string; kind: string; active?: boolean; unit?: string;
  purchasePrice?: number | null; sellingPrice?: number | null; onHand?: number; minQty?: number;
  stockBatches?: ApiRecord[]; priceHistory?: ApiRecord[]; imageUrl?: string | null;
}
export interface Equipment {
  id: string; label: string; kind?: string; productId?: string; productName?: string;
  capacity?: number | null; liveQty?: number | null; meter?: number | null;
  parentId?: string | null; active?: boolean; dipChart?: { mm: number; litres: number }[];
}
export type ShiftStatus = "open" | "upcoming" | "closed";
export type ShiftDuty = {
  id?: string;
  partyId: string | null;
  nozzleId: string | null;
  windowStart: string;
  windowEnd: string;
  checkedOutAt: string | null;
  partyName?: string | null;
  nozzleLabel?: string | null;
};
export interface Shift {
  id: string; outletId: string; label: string; startsAt: string; endsAt: string;
  status: ShiftStatus; expectedCash: number; declaredCash: number | null;
  closedBy?: string | null; approvedBy?: string | null; entry: ApiRecord;
  type?: string | null;
  duties?: ShiftDuty[];
}
