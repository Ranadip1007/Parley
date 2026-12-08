import { Component } from "react";

/** Show a recovery screen instead of a blank page if rendering fails. */
export default class ErrorBoundary extends Component {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error) {
        console.error(error);
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <div className="page-center" role="alert">
                <h1>Something went wrong</h1>
                <p className="muted">Reload the page to continue.</p>
                <button type="button" className="btn btn-primary btn-md" onClick={() => window.location.assign("/")}>
                    Reload
                </button>
            </div>
        );
    }
}
