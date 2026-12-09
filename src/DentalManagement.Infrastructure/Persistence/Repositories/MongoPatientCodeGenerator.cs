using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Domain.Patients;
using MongoDB.Bson;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoPatientCodeGenerator(MongoDatabaseContext context)
    : IPatientCodeGenerator
{
    public async Task<string> NextAsync(CancellationToken cancellationToken)
    {
        var counters = context.GetCollection<BsonDocument>(CollectionNames.Counters);
        var filter = Builders<BsonDocument>.Filter.Eq("_id", "patientCode");
        var update = Builders<BsonDocument>.Update.Inc("seq", 1);
        var options = new FindOneAndUpdateOptions<BsonDocument>
        {
            IsUpsert = true,
            ReturnDocument = ReturnDocument.After
        };

        BsonDocument? document = null;
        for (var attempt = 0; attempt < 2; attempt++)
        {
            try
            {
                document = await counters.FindOneAndUpdateAsync(
                    filter, update, options, cancellationToken);
                break;
            }
            catch (MongoCommandException exception)
                when (exception.Code == 11000 && attempt == 0)
            {
                // Hai instance upsert cùng lúc: lần sau đã có document.
            }
        }

        var sequence = document is not null && document.TryGetValue("seq", out var value)
            ? value.ToInt64()
            : throw new InvalidOperationException("Không sinh được mã bệnh nhân.");
        return PatientCode.Format(sequence);
    }
}
