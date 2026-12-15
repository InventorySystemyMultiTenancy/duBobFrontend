import InstallPrompt from "./components/InstallPrompt.jsx";
import TotemIdleGuard from "./components/TotemIdleGuard.jsx";
import TotemOfflineSync from "./components/TotemOfflineSync.jsx";
import UpdateAvailableBanner from "./components/UpdateAvailableBanner.jsx";
import AppRoutes from "./Routes.jsx";

function App() {
  return (
    <>
      <AppRoutes />
      <TotemIdleGuard />
      <TotemOfflineSync />
      <InstallPrompt />
      <UpdateAvailableBanner />
    </>
  );
}

export default App;
