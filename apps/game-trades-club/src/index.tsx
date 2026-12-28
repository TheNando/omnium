import { render } from "preact";
import { LocationProvider, Router, Route } from "preact-iso";
import { configureAppwrite } from "@omnium/appwrite";
import { QueryClientProvider, createQueryClient } from "@omnium/query";

import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { AddListingPage } from "./features/listings/AddListingPage";
import { AdminPage } from "./features/admin/AdminPage";
import { RankImportsPage } from "./features/admin/RankImportsPage";
import { BggImportPage } from "./features/bgg/BggImportPage";
import { BrowsePage } from "./features/browse/BrowsePage";
import { HomePage } from "./features/home/HomePage";
import { InboxPage } from "./features/inbox/InboxPage";
import { ListingsPage } from "./features/listings/ListingsPage";
import { ShopsPage } from "./features/shops/ShopsPage";
import { SignInPage } from "./features/auth/SignInPage";
import { UsersPage } from "./features/users/UsersPage";
import { NotFoundPage } from "./features/NotFoundPage";
import { useHashScroll } from "./lib/useHashScroll";

// Self-hosted fonts: Bricolage Grotesque with opsz + wght axes, Inter with wght.
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource-variable/inter";
import "./style.css";

configureAppwrite({
  endpoint: import.meta.env["VITE_APPWRITE_ENDPOINT"],
  projectId: import.meta.env["VITE_APPWRITE_PROJECT_ID"],
});

function HashScroll() {
  useHashScroll();
  return null;
}

/** Renders the application's route hierarchy between the persistent header and footer. */
export function App() {
  return (
    <LocationProvider>
      <HashScroll />
      <div class="flex min-h-screen flex-col bg-paper text-ink">
        <Header />
        <main id="main" tabIndex={-1} class="flex-1 focus:outline-none">
          <Router>
            <Route path="/" component={HomePage} />
            <Route path="/browse" component={BrowsePage} />
            <Route path="/listings/:id" component={ListingsPage} />
            <Route path="/inbox" component={InboxPage} />
            <Route path="/inbox/:id" component={InboxPage} />
            <Route path="/users/:id/:tab?" component={UsersPage} />
            <Route path="/add-listing" component={AddListingPage} />
            <Route path="/import/bgg" component={BggImportPage} />
            <Route path="/shops" component={ShopsPage} />
            <Route path="/sign-in" component={SignInPage} />
            <Route path="/admin/shops" component={AdminPage} />
            <Route path="/admin/ranks" component={RankImportsPage} />
            <Route default component={NotFoundPage} />
          </Router>
        </main>
        <Footer />
      </div>
    </LocationProvider>
  );
}

render(
  <QueryClientProvider client={createQueryClient()}>
    <App />
  </QueryClientProvider>,
  document.getElementById("app")!,
);
