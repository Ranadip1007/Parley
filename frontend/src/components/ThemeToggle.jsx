import LightIcon from "@mui/icons-material/LightModeRounded";
import DarkIcon from "@mui/icons-material/DarkModeRounded";
import { useTheme } from "../contexts/ThemeContext";
import { IconButton } from "./ui";

/** Sun / moon button that switches between the light and dark themes. */
export default function ThemeToggle({ className = "" }) {
    const { theme, toggleTheme } = useTheme();
    const label = theme === "dark" ? "Switch to light theme" : "Switch to dark theme";

    return (
        <IconButton label={label} className={`theme-toggle ${className}`} onClick={toggleTheme}>
            <LightIcon className="icon-sun" fontSize="small" />
            <DarkIcon className="icon-moon" fontSize="small" />
        </IconButton>
    );
}
