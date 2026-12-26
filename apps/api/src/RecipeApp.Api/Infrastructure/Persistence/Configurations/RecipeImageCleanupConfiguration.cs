using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace RecipeApp.Api.Infrastructure.Persistence.Configurations;

public sealed class RecipeImageCleanupConfiguration : IEntityTypeConfiguration<RecipeImageCleanupRecord>
{
    public void Configure(EntityTypeBuilder<RecipeImageCleanupRecord> record)
    {
        record.ToTable("RecipeImageCleanupRecords");
        record.HasKey(entity => entity.Id);
        record.Property(entity => entity.ObjectKey).IsRequired().HasMaxLength(1024);
        record.Property(entity => entity.StorageScope).HasMaxLength(1024);
        record.Property(entity => entity.Attempts).IsRequired();
        record.HasIndex(entity => entity.CreatedAtUtc);
        record.HasIndex(entity => new { entity.StorageScope, entity.ObjectKey }).IsUnique();
    }
}
