import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

/** Render the page only for signed-in users; otherwise go to sign in and come back. */
const withAuth = (WrappedComponent) => {
    const AuthComponent = (props) => {
        const { user } = useAuth();
        const location = useLocation();

        if (!user) {
            return <Navigate to="/auth" replace state={{ from: location.pathname }} />;
        }

        return <WrappedComponent {...props} />;
    };

    return AuthComponent;
};

export default withAuth;
