namespace DentalManagement.Domain.Inventory;

public enum StockDocumentKind { Receipt, Count, Transfer, Issue }

public enum StockDocumentStatus { Posted, InTransit, Received, Cancelled }

public enum StockIssuePurpose { Procedure, Disposal }

public sealed record Supplier(
    Guid Id, Guid ClinicId, string Name, string? Phone, string? Email, string? Address,
    string? Note, bool IsActive, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public sealed record StockDocumentLine(
    Guid ItemId, string ItemCode, string ItemName, string Unit, Guid BatchId, string BatchNumber,
    DateOnly ExpirationDate, int Quantity, decimal UnitCost, int? PreviousQuantity = null,
    Guid? DestinationItemId = null, Guid? DestinationBatchId = null);

public sealed record StockDocument(
    Guid Id, Guid ClinicId, string ClinicName, StockDocumentKind Kind, StockDocumentStatus Status,
    Guid? DestinationClinicId, string? DestinationClinicName, Guid? SupplierId, string? SupplierName,
    string? ExternalReference, string? Note, Guid CreatedBy, DateTimeOffset CreatedAt,
    Guid? ClosedBy, DateTimeOffset? ClosedAt, string? CloseReason, IReadOnlyList<StockDocumentLine> Lines,
    StockIssuePurpose? IssuePurpose = null)
{
    public string Number => $"K-{Id:N}".ToUpperInvariant();
}
