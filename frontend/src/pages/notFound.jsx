import { Brand, Button } from "../components/ui";
import ThemeToggle from "../components/ThemeToggle";

export default function NotFound() {
    return (
        <div className="page-center page-enter">
            <ThemeToggle className="corner-toggle" />
            <Brand />
            <p className="not-found-code gradient-text">404</p>
            <h1>That page doesn't exist</h1>
            <p className="muted">Check the link or meeting code and try again.</p>
            <Button to="/">Back to home</Button>
        </div>
    );
}
