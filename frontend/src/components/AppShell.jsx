import { NavLink, useNavigate } from "react-router-dom";
import HomeIcon from "@mui/icons-material/GridViewRounded";
import HistoryIcon from "@mui/icons-material/HistoryRounded";
import LogoutIcon from "@mui/icons-material/LogoutRounded";
import ExpandIcon from "@mui/icons-material/KeyboardArrowDownRounded";
import { useAuth } from "../contexts/AuthContext";
import { Avatar, Brand } from "./ui";
import Menu, { MenuItem } from "./Menu";
import ThemeToggle from "./ThemeToggle";

/** Header and navigation for signed-in pages. */
export default function AppShell({ children }) {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const signOut = () => {
        navigate("/", { replace: true });
        logout();
    };

    return (
        <div className="app-shell">
            <header className="app-header">
                <div className="container app-header-inner">
                    <Brand to="/home" />
                    <nav className="app-nav" aria-label="Main">
                        <NavLink to="/home">
                            <HomeIcon fontSize="small" />
                            <span>Home</span>
                        </NavLink>
                        <NavLink to="/history">
                            <HistoryIcon fontSize="small" />
                            <span>History</span>
                        </NavLink>
                    </nav>
                    <ThemeToggle />
                    <Menu
                        trigger={(props) => (
                            <button type="button" className="user-chip" aria-label="Account menu" {...props}>
                                <Avatar name={user?.name} size="sm" />
                                <span className="user-chip-name">{user?.name}</span>
                                <ExpandIcon fontSize="small" />
                            </button>
                        )}
                    >
                        {() => (
                            <>
                                <div className="menu-profile">
                                    <strong>{user?.name}</strong>
                                    <span>@{user?.username}</span>
                                    {user?.email && <span>{user.email}</span>}
                                </div>
                                <MenuItem icon={<LogoutIcon fontSize="small" />} onClick={signOut}>
                                    Sign out
                                </MenuItem>
                            </>
                        )}
                    </Menu>
                </div>
            </header>
            <main className="container app-main page-enter">{children}</main>
        </div>
    );
}
