using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using System.Text.Json.Serialization;
using RecipeApp.Api.Auth;
using RecipeApp.Api.Auth.PasswordReset;
using RecipeApp.Api.Infrastructure.Email;
using RecipeApp.Api.Infrastructure.Persistence;
using RecipeApp.Api.Infrastructure.Security;
using RecipeApp.Api.Infrastructure.Storage;
using RecipeApp.Api.Ingredients;
using RecipeApp.Api.Lookups;
using RecipeApp.Api.Images;
using RecipeApp.Api.Recipes;
using RecipeApp.Api.Middleware;
using RecipeApp.Api.Grocery;
using RecipeApp.Api.Diary;
using RecipeApp.Api.MealPlanner;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();
builder.Services.AddControllers()
    .AddJsonOptions(options =>
        options.JsonSerializerOptions.Converters.Add(
            new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.Cookie.Name = "RecipeApp.Session";
        options.Cookie.HttpOnly = true;
        options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
        options.Cookie.SameSite = SameSiteMode.Lax;
        options.ExpireTimeSpan = SessionPolicy.IdleTimeout;
        options.SlidingExpiration = true;
        options.Events.OnRedirectToLogin = context =>
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
    });
builder.Services.AddAuthorization();
builder.Services.AddDbContextFactory<AppDbContext>(options =>
    options.UseNpgsql(DatabaseConnection.Get(builder.Configuration)));
builder.Services.AddPrivateObjectStorage(builder.Configuration);
builder.Services.AddScoped<IRecipeImageReadService, RecipeImageReadService>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, CurrentUser>();
builder.Services.AddScoped<ILookupService, LookupService>();
builder.Services.AddScoped<IIngredientReadService, IngredientReadService>();
builder.Services.AddScoped<IIngredientWriteService, IngredientWriteService>();
builder.Services.AddScoped<IRecipeReadService, RecipeReadService>();
builder.Services.AddScoped<IRecipeWriteService, RecipeWriteService>();
builder.Services.AddScoped<IRecipeImageWriteService, RecipeImageWriteService>();
builder.Services.AddScoped<IRecipePhotoAuthoringService, RecipePhotoAuthoringService>();
builder.Services.AddScoped<IRecipeImageCleanupProcessor, RecipeImageCleanupProcessor>();
builder.Services.AddHostedService<RecipeImageCleanupWorker>();
builder.Services.AddScoped<IRecipeNutritionSettingsService, RecipeNutritionSettingsService>();
builder.Services.AddScoped<IGroceryReadService, GroceryReadService>();
builder.Services.AddScoped<GroceryRecipePreviewService>();
builder.Services.AddScoped<GroceryRecipeAdditionService>();
builder.Services.AddScoped<GroceryRecipeRemovalService>();
builder.Services.AddScoped<GroceryManualEntryService>();
builder.Services.AddScoped<GrocerySavedItemService>();
builder.Services.AddScoped<GrocerySavedItemCreationService>();
builder.Services.AddScoped<GroceryCommonItemPromotionService>();
builder.Services.AddScoped<GroceryPendingItemPromotionService>();
builder.Services.AddScoped<GroceryItemMutationService>();
builder.Services.AddScoped<GroceryItemCancellationService>();
builder.Services.AddScoped<GroceryPurchaseService>();
builder.Services.AddScoped<GroceryPurchaseReversalService>();
builder.Services.AddScoped<IGroceryWriteService, GroceryWriteService>();
builder.Services.AddScoped<IDiaryService, DiaryService>();
builder.Services.AddScoped<IDiaryWeightService, DiaryWeightService>();
builder.Services.AddScoped<IDiaryGraphService, DiaryGraphService>();
builder.Services.AddScoped<IMealPlannerService, MealPlannerService>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<ITicketStore, PostgresTicketStore>();
builder.Services.AddOptions<CookieAuthenticationOptions>(CookieAuthenticationDefaults.AuthenticationScheme)
    .Configure<ITicketStore, TimeProvider>((options, ticketStore, timeProvider) =>
    {
        options.SessionStore = ticketStore;
        options.TimeProvider = timeProvider;
    });
builder.Services.AddScoped<IUserRepository, UserRepository>();
builder.Services.AddScoped<IPasswordHasher, BCryptPasswordHasher>();
builder.Services.AddScoped<AuthService>();
builder.Services.Configure<PasswordResetOptions>(builder.Configuration.GetSection(PasswordResetOptions.SectionName));
builder.Services.Configure<SmtpOptions>(builder.Configuration.GetSection(SmtpOptions.SectionName));
builder.Services.AddScoped<IPasswordResetTokenRepository, PasswordResetTokenRepository>();
builder.Services.AddScoped<PasswordResetService>();
// Without SMTP settings, development falls back to logging the email; other environments always use SMTP.
if (builder.Environment.IsDevelopment() && string.IsNullOrWhiteSpace(builder.Configuration["Smtp:Host"]))
{
    builder.Services.AddSingleton<IEmailSender, LoggingEmailSender>();
}
else
{
    builder.Services.AddSingleton<IEmailSender, SmtpEmailSender>();
}
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

var app = builder.Build();

// Configure the HTTP request pipeline.
app.UseExceptionHandler();
app.UseAuthentication();
app.UseAuthorization();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseHttpsRedirection();

app.MapControllers();

app.Run();

// Makes Program visible to the test project (top-level statements make it internal otherwise)
public partial class Program;