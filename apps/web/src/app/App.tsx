import { useEffect, useState } from 'react';
import { createBrowserRouter, Route, RouterProvider, Routes } from 'react-router-dom';
import AppShell from './AppShell';
import { getCurrentUser, logout, type UserDto } from '../features/auth/services/authApi';
import LoginRoute from '../features/auth/routes/LoginRoute';
import ForgotPasswordPage from '../features/auth/pages/ForgotPasswordPage';
import ResetPasswordPage from '../features/auth/pages/ResetPasswordPage';
import RegistrationPage from '../features/auth/pages/RegistrationPage';
import HomePage from './pages/HomePage';
import NotFoundPage from './pages/NotFoundPage';
import RouteErrorPage from './pages/RouteErrorPage';
import { navigationItems } from './navigation';
import StubPage from './pages/StubPage';
import ProtectedRoute from './routes/ProtectedRoute';
import { SESSION_EXPIRED_EVENT } from '../shared/services/apiClient';
import IngredientMaintenancePage from '../features/ingredients/pages/IngredientMaintenancePage';
import IngredientEditorPage from '../features/ingredients/pages/IngredientEditorPage';
import RecipeListPage from '../features/recipes/pages/RecipeListPage';
import RecipeDetailPage from '../features/recipes/pages/RecipeDetailPage';
import RecipeEditorPage from '../features/recipes/pages/RecipeEditorPage';
import GroceryListPage from '../features/grocery-list/pages/GroceryListPage';
import GroceryHistoryPage from '../features/grocery-list/pages/GroceryHistoryPage';
import FoodDiaryPage from '../features/food-diary/pages/FoodDiaryPage';
import MealPlannerPage from '../features/meal-planner/pages/MealPlannerPage';
import ArchivedRecipesPage from '../features/recipes/pages/ArchivedRecipesPage';
import { useAppearance } from './useAppearance';

function App() {
  return <RouterProvider router={router} />;
}

const router = createBrowserRouter([{
  path: '*',
  element: <ApplicationRoutes />,
  errorElement: <RouteErrorPage />,
}]);

function ApplicationRoutes() {
  const appearance = useAppearance();
  const [user, setUser] = useState<UserDto | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [sessionNotice, setSessionNotice] = useState('');
  const [loggedOut, setLoggedOut] = useState(false);

  useEffect(() => {
    let isActive = true;

    async function checkSession() {
      try {
        const currentUser = await getCurrentUser();
        if (isActive) {
          setUser(currentUser);
          if (currentUser) {
            setSessionNotice('');
          }
        }
      } catch {
        if (isActive) {
          setUser(null);
          setSessionNotice('We could not check your current session. You can still log in.');
        }
      } finally {
        if (isActive) {
          setSessionChecked(true);
        }
      }
    }

    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        setSessionChecked(false);
        void checkSession();
      }
    }

    void checkSession();
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      isActive = false;
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      return;
    }

    function handleSessionExpired() {
      setUser(null);
      setSessionNotice('Your session has expired. Please log in again.');
    }

    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
  }, [user]);

  function handleLoginSuccess(currentUser: UserDto) {
    setUser(currentUser);
    setLoggedOut(false);
    setSessionNotice('');
  }

  async function handleLogout() {
    await logout();
    setLoggedOut(true);
    setUser(null);
    setSessionNotice('');
  }

  const [homeItem, ...stubItems] = navigationItems;

  return (
    <Routes>
      <Route
        path="/"
        element={
          <LoginRoute
            sessionChecked={sessionChecked}
            authenticated={Boolean(user)}
            sessionNotice={sessionNotice}
            onLoginSuccess={handleLoginSuccess}
          />
        }
      />
      <Route path="/register" element={<RegistrationPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route element={
        <ProtectedRoute sessionChecked={sessionChecked} authenticated={Boolean(user)} preserveDestination={!loggedOut}>
          <AppShell onLogout={handleLogout} appearance={appearance} />
        </ProtectedRoute>
      }>
        <Route path={homeItem.route} element={<HomePage pageTitle={homeItem.pageTitle} />} />
        <Route path="/ingredient-maintenance" element={<IngredientMaintenancePage />} />
        <Route path="/ingredient-maintenance/new" element={<IngredientEditorPage />} />
        <Route path="/ingredient-maintenance/:id" element={<IngredientEditorPage />} />
        <Route path="/recipes" element={<RecipeListPage />} />
        <Route path="/recipes/archived" element={<ArchivedRecipesPage />} />
        <Route path="/recipes/new" element={<RecipeEditorPage />} />
        <Route path="/recipes/:id/edit" element={<RecipeEditorPage />} />
        <Route path="/recipes/:id" element={<RecipeDetailPage />} />
        <Route path="/grocery-list" element={<GroceryListPage />} />
        <Route path="/grocery-list/history" element={<GroceryHistoryPage />} />
        <Route path="/food-diary" element={<FoodDiaryPage userId={user?.id ?? ''} />} />
        <Route path="/meal-planner" element={<MealPlannerPage />} />
        {stubItems.filter((item) => item.route !== '/ingredient-maintenance'
          && item.route !== '/recipes'
          && item.route !== '/recipes/archived'
          && item.route !== '/grocery-list'
          && item.route !== '/meal-planner'
          && item.route !== '/food-diary').map((item) => (
          <Route key={item.route} path={item.route} element={<StubPage pageTitle={item.pageTitle} />} />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default App
