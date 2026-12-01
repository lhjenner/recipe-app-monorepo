using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RecipeApp.Api.Auth;

namespace RecipeApp.Api.Infrastructure.Persistence.Configurations;

public sealed class DiaryProfileConfiguration : IEntityTypeConfiguration<DiaryProfile>
{
    public void Configure(EntityTypeBuilder<DiaryProfile> profile)
    {
        profile.ToTable("DiaryProfiles", table => table.HasCheckConstraint(
            "CK_DiaryProfiles_DisplayName_NotBlank",
            "\"DisplayName\" ~ '[^[:space:]]'"));
        profile.HasKey(entity => entity.Id);
        profile.Property(entity => entity.Id).ValueGeneratedNever();
        profile.Property(entity => entity.DisplayName).IsRequired().HasMaxLength(200);
        profile.Property(entity => entity.NormalizedName).IsRequired().HasMaxLength(200);
        profile.Property(entity => entity.CreatedAtUtc).IsRequired();
        profile.Property(entity => entity.UpdatedAtUtc).IsRequired();
        profile.Property(entity => entity.Version).IsRowVersion();
        profile.HasAlternateKey(entity => new { entity.Id, entity.OwnerUserId })
            .HasName("AK_DiaryProfiles_Id_OwnerUserId");
        profile.HasIndex(entity => new { entity.OwnerUserId, entity.NormalizedName })
            .IsUnique()
            .HasDatabaseName("IX_DiaryProfiles_OwnerUserId_NormalizedName");
        profile.HasOne<User>()
            .WithMany()
            .HasForeignKey(entity => entity.OwnerUserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
