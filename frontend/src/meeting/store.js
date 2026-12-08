/** Minimal observable state that plugs into React's useSyncExternalStore. */
export class Store {
    constructor(initial) {
        this.state = initial;
        this.listeners = new Set();
    }

    subscribe = (listener) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    getSnapshot = () => this.state;

    set(patch) {
        const next = typeof patch === "function" ? patch(this.state) : patch;
        if (!next) return;
        this.state = { ...this.state, ...next };
        this.listeners.forEach((listener) => listener());
    }
}
