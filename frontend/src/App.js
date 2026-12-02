import { useEffect } from "react";
import { Route, BrowserRouter as Router, Routes, useLocation } from "react-router-dom";
import LandingPage from "./pages/landing";
import Authentication from "./pages/authentication";
import VideoMeetComponent from "./pages/VideoMeet";
import HomeComponent from "./pages/home";
import History from "./pages/history";
import NotFound from "./pages/notFound";
import ErrorBoundary from "./components/ErrorBoundary";
import { AuthProvider } from "./contexts/AuthContext";
import { ToastProvider } from "./contexts/ToastContext";
import { ThemeProvider } from "./contexts/ThemeContext";

const ScrollToTop = () => {
    const { pathname } = useLocation();
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [pathname]);
    return null;
};

function App() {
    return (
        <ThemeProvider>
            <ErrorBoundary>
                <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                    <AuthProvider>
                        <ToastProvider>
                            <ScrollToTop />
                            <Routes>
                                <Route path="/" element={<LandingPage />} />
                                <Route path="/auth" element={<Authentication />} />
                                <Route path="/home" element={<HomeComponent />} />
                                <Route path="/history" element={<History />} />
                                <Route path="/:url" element={<VideoMeetComponent />} />
                                <Route path="*" element={<NotFound />} />
                            </Routes>
                        </ToastProvider>
                    </AuthProvider>
                </Router>
            </ErrorBoundary>
        </ThemeProvider>
    );
}

export default App;
