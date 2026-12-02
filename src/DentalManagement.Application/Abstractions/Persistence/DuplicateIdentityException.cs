namespace DentalManagement.Application.Abstractions.Persistence;

public sealed class DuplicateIdentityException(Exception cause) : Exception("Identity is already in use.", cause);
