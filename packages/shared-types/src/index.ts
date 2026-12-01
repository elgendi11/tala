export const DEFAULT_CURRENCY = 'EGP' as const;
export const DEFAULT_LANGUAGE = 'ar' as const;
export const DEFAULT_VAT_RATE = 0.14 as const;

export type SystemRoleCode =
  | 'SUPER_ADMIN'
  | 'OWNER'
  | 'STORE_MANAGER'
  | 'ACCOUNTANT'
  | 'INVENTORY_MANAGER'
  | 'CASHIER'
  | 'SALES_EMPLOYEE';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'approve'
  | 'cancel'
  | 'export'
  | 'manage';

export type ReturnDisposition = 'RESELLABLE' | 'DAMAGED' | 'QUARANTINED';

export type InvoiceStatus = 'COMPLETED' | 'PENDING' | 'CANCELLED' | 'RETURNED' | 'PARTIALLY_RETURNED';

export type PurchaseOrderStatus =
  | 'DRAFT'
  | 'APPROVED'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CANCELLED';

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
  };
}

