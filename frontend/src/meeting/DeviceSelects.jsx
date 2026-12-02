const GROUPS = [
    { kind: "audioinput", label: "Microphone" },
    { kind: "videoinput", label: "Camera" },
    { kind: "audiooutput", label: "Speaker" }
];

const canChooseSpeaker = () =>
    typeof window.HTMLMediaElement !== "undefined" && "setSinkId" in window.HTMLMediaElement.prototype;

export default function DeviceSelects({ media, state }) {
    return (
        <div className="device-selects">
            {GROUPS.filter((g) => g.kind !== "audiooutput" || canChooseSpeaker()).map(({ kind, label }) => {
                const devices = state.devices[kind];
                const value = devices.some((d) => d.id === state.selected[kind]) ? state.selected[kind] : "";
                return (
                    <label key={kind} className="select-field">
                        <span>{label}</span>
                        <select
                            aria-label={label}
                            value={value || devices[0]?.id || ""}
                            disabled={!devices.length}
                            onChange={(event) => media.selectDevice(kind, event.target.value)}
                        >
                            {!devices.length && <option value="">{kind === "audiooutput" ? "System default" : "Not available"}</option>}
                            {devices.map((device) => (
                                <option key={device.id} value={device.id}>
                                    {device.label}
                                </option>
                            ))}
                        </select>
                    </label>
                );
            })}
        </div>
    );
}
