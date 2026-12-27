using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Auth;
using RecipeApp.Api.Auth.PasswordReset;

namespace RecipeApp.Api.Infrastructure.Persistence;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<AuthSession> AuthSessions => Set<AuthSession>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<SupermarketChain> SupermarketChains => Set<SupermarketChain>();
    public DbSet<Store> Stores => Set<Store>();
    public DbSet<Ingredient> Ingredients => Set<Ingredient>();
    public DbSet<IngredientStoreMapping> IngredientStoreMappings => Set<IngredientStoreMapping>();
    public DbSet<ProductLink> ProductLinks => Set<ProductLink>();
    public DbSet<Recipe> Recipes => Set<Recipe>();
    public DbSet<RecipeStep> RecipeSteps => Set<RecipeStep>();
    public DbSet<RecipeStepItem> RecipeStepItems => Set<RecipeStepItem>();
    public DbSet<RecipeNutritionSetting> RecipeNutritionSettings => Set<RecipeNutritionSetting>();
    public DbSet<RecipeNutritionResolution> RecipeNutritionResolutions => Set<RecipeNutritionResolution>();
    public DbSet<RecipeTag> RecipeTags => Set<RecipeTag>();
    public DbSet<RecipeImage> RecipeImages => Set<RecipeImage>();
    public DbSet<RecipeImageCleanupRecord> RecipeImageCleanupRecords => Set<RecipeImageCleanupRecord>();
    public DbSet<RecipeImportProvenance> RecipeImportProvenance => Set<RecipeImportProvenance>();
    public DbSet<GroceryList> GroceryLists => Set<GroceryList>();
    public DbSet<GroceryItem> GroceryItems => Set<GroceryItem>();
    public DbSet<GroceryContribution> GroceryContributions => Set<GroceryContribution>();
    public DbSet<GroceryRecipeAddition> GroceryRecipeAdditions => Set<GroceryRecipeAddition>();
    public DbSet<GroceryPurchaseEvent> GroceryPurchaseEvents => Set<GroceryPurchaseEvent>();
    public DbSet<GroceryCommandReceipt> GroceryCommandReceipts => Set<GroceryCommandReceipt>();
    public DbSet<GrocerySavedItem> GrocerySavedItems => Set<GrocerySavedItem>();
    public DbSet<GrocerySavedItemCommandReceipt> GrocerySavedItemCommandReceipts =>
        Set<GrocerySavedItemCommandReceipt>();
    public DbSet<DiaryProfile> DiaryProfiles => Set<DiaryProfile>();
    public DbSet<DiaryMeal> DiaryMeals => Set<DiaryMeal>();
    public DbSet<DiaryEntry> DiaryEntries => Set<DiaryEntry>();
    public DbSet<WeightRecord> WeightRecords => Set<WeightRecord>();
    public DbSet<DiaryCommandReceipt> DiaryCommandReceipts => Set<DiaryCommandReceipt>();
    public DbSet<SavedMeal> SavedMeals => Set<SavedMeal>();
    public DbSet<SavedMealItem> SavedMealItems => Set<SavedMealItem>();
    public DbSet<MealPlannerPreference> MealPlannerPreferences => Set<MealPlannerPreference>();
    public DbSet<MealPlanDay> MealPlanDays => Set<MealPlanDay>();
    public DbSet<MealPlanRecipeOccurrence> MealPlanRecipeOccurrences => Set<MealPlanRecipeOccurrence>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
    }
}
