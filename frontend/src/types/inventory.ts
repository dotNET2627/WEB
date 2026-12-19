export interface InventoryItem {
  id: string;
  clinicId: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  minimumStock: number;
  totalQuantityOnHand: number;
  isLowStock: boolean;
  description?: string | null;
  isActive: boolean;
  updatedAt: string;
  createdAt: string;
  company?: string | null;
}

export interface CreateInventoryItemRequest {
  company?: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  minimumStock: number;
  description?: string;
}

export interface UpdateInventoryItemRequest {
  company?: string;
  name: string;
  category: string;
  unit: string;
  minimumStock: number;
  description?: string;
  isActive: boolean;
}

export interface InventoryBatch {
  id: string;
  clinicId: string;
  inventoryItemId: string;
  batchNumber: string;
  expirationDate: string;
  quantityOnHand: number;
  unitCost: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
  createdAt: string;
}

export interface ReceiveInventoryBatchRequest {
  inventoryItemId: string;
  batchNumber: string;
  expirationDate: string;
  quantity: number;
  unitCost: number;
  referenceCode?: string;
  note?: string;
}

export type InventoryTransactionType =
  | "Import"
  | "ProcedureExport"
  | "Disposal"
  | "PrescriptionDispense"
  | "PrescriptionReturn"
  | "Adjustment"
  | "CountIncrease"
  | "CountDecrease"
  | "TransferOut"
  | "TransferIn"
  | "TransferReturn";

export interface ConsumeStockFefoRequest {
  inventoryItemId: string;
  quantity: number;
  transactionType?: InventoryTransactionType;
  referenceCode?: string;
  note?: string;
}

export interface BatchConsumptionResult {
  batchId: string;
  batchNumber: string;
  expirationDate: string;
  consumedQuantity: number;
  remainingInBatch: number;
}

export interface InventoryTransaction {
  id: string;
  clinicId: string;
  inventoryItemId: string;
  inventoryBatchId: string;
  batchNumber: string;
  type: InventoryTransactionType;
  quantity: number;
  unitCost: number;
  referenceCode?: string | null;
  note?: string | null;
  createdAt: string;
}

export interface LowStockItemAlert {
  itemId: string;
  code: string;
  name: string;
  unit: string;
  totalQuantityOnHand: number;
  minimumStock: number;
}

export interface ExpiringBatchAlert {
  batchId: string;
  inventoryItemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  batchNumber: string;
  expirationDate: string;
  quantityOnHand: number;
  unitCost: number;
  daysUntilExpiration: number;
  isExpired: boolean;
}

export interface InventoryAlerts {
  totalInventoryValuation: number;
  totalActiveItems: number;
  lowStockCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  lowStockItems: LowStockItemAlert[];
  expiringBatches: ExpiringBatchAlert[];
}

export interface AuditBatchStockRequest {
  inventoryBatchId: string;
  actualQuantity: number;
  reason?: string;
}

export interface AuditBatchStockResult {
  batchId: string;
  batchNumber: string;
  previousQuantity: number;
  actualQuantity: number;
  delta: number;
}

export interface InventoryImportError {
  row: number;
  code: string | null;
  message: string;
}

export interface InventoryImportResult {
  totalRows: number;
  imported: number;
  skipped: number;
  errors: InventoryImportError[];
}
