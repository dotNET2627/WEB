import { apiClient } from "@/lib/api-client";
import type {
  AuditBatchStockRequest,
  AuditBatchStockResult,
  BatchConsumptionResult,
  ConsumeStockFefoRequest,
  CreateInventoryItemRequest,
  InventoryAlerts,
  InventoryBatch,
  InventoryImportResult,
  InventoryItem,
  InventoryTransaction,
  InventoryTransactionType,
  ReceiveInventoryBatchRequest,
  UpdateInventoryItemRequest
} from "@/types/inventory";

export const inventoryService = {
  async listItems(search?: string): Promise<InventoryItem[]> {
    const params = new URLSearchParams();
    if (search?.trim()) {
      params.set("search", search.trim());
    }
    return apiClient.get<InventoryItem[]>(`/api/v1/inventory/items${params.size ? `?${params}` : ""}`);
  },

  async createItem(payload: CreateInventoryItemRequest): Promise<{ id: string; message: string }> {
    return apiClient.post<{ id: string; message: string }, CreateInventoryItemRequest>(
      "/api/v1/inventory/items",
      payload
    );
  },

  async updateItem(id: string, payload: UpdateInventoryItemRequest): Promise<{ message: string }> {
    return apiClient.put<{ message: string }, UpdateInventoryItemRequest>(
      `/api/v1/inventory/items/${id}`,
      payload
    );
  },

  async listBatches(itemId: string): Promise<InventoryBatch[]> {
    return apiClient.get<InventoryBatch[]>(
      `/api/v1/inventory/items/${itemId}/batches`
    );
  },

  async receiveBatch(payload: ReceiveInventoryBatchRequest): Promise<{ id: string; message: string }> {
    return apiClient.post<{ id: string; message: string }, ReceiveInventoryBatchRequest>(
      "/api/v1/inventory/batches",
      payload
    );
  },

  async consumeFefo(
    payload: ConsumeStockFefoRequest
  ): Promise<{ message: string; consumedBatches: BatchConsumptionResult[] }> {
    return apiClient.post<
      { message: string; consumedBatches: BatchConsumptionResult[] },
      ConsumeStockFefoRequest
    >("/api/v1/inventory/consume", payload);
  },

  async listTransactions(
    itemId?: string,
    type?: InventoryTransactionType
  ): Promise<InventoryTransaction[]> {
    const params = new URLSearchParams();
    if (itemId) params.set("itemId", itemId);
    if (type) params.set("type", type);
    return apiClient.get<InventoryTransaction[]>(
      `/api/v1/inventory/transactions${params.size ? `?${params}` : ""}`
    );
  },

  async getAlerts(days: number = 30): Promise<InventoryAlerts> {
    return apiClient.get<InventoryAlerts>(`/api/v1/inventory/alerts?days=${days}`);
  },

  async auditBatch(payload: AuditBatchStockRequest): Promise<{ message: string; data: AuditBatchStockResult }> {
    return apiClient.post<{ message: string; data: AuditBatchStockResult }, AuditBatchStockRequest>(
      "/api/v1/inventory/audits",
      payload
    );
  },

  async downloadItemsTemplate(): Promise<Blob> {
    return apiClient.getBlob("/api/v1/inventory/items/template");
  },

  async exportItemsExcel(): Promise<Blob> {
    return apiClient.getBlob("/api/v1/inventory/items/export");
  },

  async importItemsExcel(file: File): Promise<InventoryImportResult> {
    const form = new FormData();
    form.append("file", file);
    return apiClient.post<InventoryImportResult, FormData>("/api/v1/inventory/items/import", form);
  }
};
