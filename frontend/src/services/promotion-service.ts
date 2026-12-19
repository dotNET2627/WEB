import { apiClient } from "@/lib/api-client";
import type { ApiResponse, PagedResponse } from "@/types/api";
import type {
  AvailablePromo,
  AvailablePromotionsParams,
  CreateDiscountPromoRequest,
  DiscountPromo,
  DiscountValidationResult,
  PromotionSearchParams,
  UpdateDiscountPromoRequest,
  ValidateDiscountPromoRequest
} from "@/types/promotion";

export const promotionService = {
  // Lấy danh sách ưu đãi có phân trang và bộ lọc
  getPromotions: async (params?: PromotionSearchParams): Promise<PagedResponse<DiscountPromo>> => {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.discountType !== undefined) query.set("discountType", String(params.discountType));
    if (params?.isActive !== undefined) query.set("isActive", String(params.isActive));
    if (params?.page) query.set("page", String(params.page));
    if (params?.pageSize) query.set("pageSize", String(params.pageSize));

    const qs = query.toString();
    const res = await apiClient.get<ApiResponse<PagedResponse<DiscountPromo>>>(
      `/api/v1/promotions${qs ? `?${qs}` : ""}`
    );
    return res.data;
  },

  // Lấy chi tiết 1 mã ưu đãi
  getPromotionById: async (id: string): Promise<DiscountPromo> => {
    const res = await apiClient.get<ApiResponse<DiscountPromo>>(`/api/v1/promotions/${id}`);
    return res.data;
  },

  // Tạo mới mã ưu đãi
  createPromotion: async (data: CreateDiscountPromoRequest): Promise<string> => {
    const res = await apiClient.post<ApiResponse<string>, CreateDiscountPromoRequest>(
      "/api/v1/promotions",
      data
    );
    return res.data;
  },

  // Cập nhật thông tin mã ưu đãi
  updatePromotion: async (id: string, data: UpdateDiscountPromoRequest): Promise<boolean> => {
    const res = await apiClient.put<ApiResponse<boolean>, UpdateDiscountPromoRequest>(
      `/api/v1/promotions/${id}`,
      data
    );
    return res.data;
  },

  // Bật/tắt trạng thái hoạt động của mã ưu đãi
  toggleStatus: async (id: string, isActive?: boolean): Promise<boolean> => {
    const res = await apiClient.patch<ApiResponse<boolean>, { isActive?: boolean }>(
      `/api/v1/promotions/${id}/status`,
      { isActive }
    );
    return res.data;
  },

  // Xóa mã ưu đãi
  deletePromotion: async (id: string): Promise<boolean> => {
    const res = await apiClient.delete<ApiResponse<boolean>>(`/api/v1/promotions/${id}`);
    return res.data;
  },

  // Kiểm tra điều kiện áp dụng mã ưu đãi cho đơn dịch vụ cụ thể
  validatePromotion: async (data: ValidateDiscountPromoRequest): Promise<DiscountValidationResult> => {
    const res = await apiClient.post<ApiResponse<DiscountValidationResult>, ValidateDiscountPromoRequest>(
      "/api/v1/promotions/validate",
      data
    );
    return res.data;
  },

  // Lấy danh sách mã giảm giá khả dụng cho bệnh nhân & đơn hàng
  getAvailablePromotions: async (params?: AvailablePromotionsParams): Promise<AvailablePromo[]> => {
    const query = new URLSearchParams();
    if (params?.patientId) query.set("patientId", params.patientId);
    if (params?.orderAmount !== undefined) query.set("orderAmount", String(params.orderAmount));
    if (params?.serviceIds?.length) query.set("serviceIds", params.serviceIds.join(","));
    if (params?.categoryIds?.length) query.set("categoryIds", params.categoryIds.join(","));
    if (params?.sourceType) query.set("sourceType", params.sourceType);
    if (params?.sourceId) query.set("sourceId", params.sourceId);

    const qs = query.toString();
    const res = await apiClient.get<ApiResponse<AvailablePromo[]>>(
      `/api/v1/promotions/available${qs ? `?${qs}` : ""}`
    );
    return res.data;
  }
};
