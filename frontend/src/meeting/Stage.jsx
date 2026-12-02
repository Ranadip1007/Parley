/** Arranges participant tiles as a grid, or as one spotlight with a filmstrip. */
import { useLayoutEffect, useRef, useState } from "react";
import MicOffIcon from "@mui/icons-material/MicOffRounded";
import PanToolIcon from "@mui/icons-material/PanToolRounded";
import PushPinIcon from "@mui/icons-material/PushPinRounded";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import PresentIcon from "@mui/icons-material/PresentToAllRounded";
import PersonAddIcon from "@mui/icons-material/PersonAddAlt1Rounded";
import { Avatar, Button, Spinner } from "../components/ui";
import { toneFor } from "../utils/meeting";
import { VideoView } from "./MediaViews";

const GAP = 12;

/** Largest tile size that fits `count` tiles into the container. */
export const fitTiles = (width, height, count) => {
    if (!width || !height || !count) return null;
    if (count === 1) return { width, height };

    const portrait = width < height;
    const ratios = portrait ? [4 / 3, 1, 3 / 4] : [16 / 9, 4 / 3];
    let best = null;

    for (let columns = 1; columns <= count; columns += 1) {
        const rows = Math.ceil(count / columns);
        const cellWidth = (width - GAP * (columns - 1)) / columns;
        const cellHeight = (height - GAP * (rows - 1)) / rows;
        for (const ratio of ratios) {
            const tileWidth = Math.min(cellWidth, cellHeight * ratio);
            const area = tileWidth * (tileWidth / ratio);
            if (!best || area > best.area) {
                best = { area, width: Math.floor(tileWidth), height: Math.floor(tileWidth / ratio) };
            }
        }
    }
    return { width: best.width, height: best.height };
};

const Tile = ({ tile, speaking, pinned, onPin, reactions, style, compact, onStopPresenting }) => {
    const presentingSelf = tile.isSelf && tile.media.screen;
    const showVideo = !presentingSelf && tile.track && (tile.media.video || tile.media.screen);
    const connecting = !tile.isSelf && tile.link !== "connected";
    const label = tile.isSelf ? `${tile.name} (You)` : tile.name;

    return (
        <figure
            className={[
                "tile",
                `tone-bg-${toneFor(tile.name)}`,
                speaking && tile.media.audio ? "is-speaking" : "",
                tile.media.screen ? "is-screen" : "",
                compact ? "is-compact" : ""
            ].join(" ")}
            style={style}
            aria-label={label}
        >
            {presentingSelf ? (
                <div className="tile-presenting">
                    <PresentIcon />
                    <p>You're presenting</p>
                    {!compact && (
                        <Button variant="danger" size="sm" onClick={onStopPresenting}>
                            Stop presenting
                        </Button>
                    )}
                </div>
            ) : showVideo ? (
                <VideoView track={tile.track} mirrored={tile.mirrored} contain={tile.media.screen} />
            ) : (
                <Avatar name={tile.name} size={compact ? "md" : "xl"} />
            )}

            {connecting && (
                <span className="tile-connecting">
                    <Spinner size="sm" />
                    {tile.link === "failed" || tile.link === "disconnected" ? "Reconnecting" : "Connecting"}
                </span>
            )}

            {tile.handRaisedAt && (
                <span className="tile-hand" title="Hand raised">
                    <PanToolIcon fontSize="small" />
                </span>
            )}

            <div className="tile-reactions" aria-hidden="true">
                {reactions.map((reaction) => (
                    <span key={reaction.key} style={{ left: `${reaction.offset}%` }}>
                        {reaction.emoji}
                    </span>
                ))}
            </div>

            <figcaption className="tile-label">
                {!tile.media.audio && <MicOffIcon className="tile-muted" titleAccess="Muted" />}
                <span>{label}</span>
            </figcaption>

            {onPin && (
                <button
                    type="button"
                    className={`tile-pin ${pinned ? "is-active" : ""}`}
                    aria-label={pinned ? `Unpin ${tile.name}` : `Pin ${tile.name}`}
                    title={pinned ? "Unpin" : "Pin"}
                    onClick={() => onPin(pinned ? null : tile.id)}
                >
                    {pinned ? <PushPinIcon fontSize="small" /> : <PushPinOutlinedIcon fontSize="small" />}
                </button>
            )}
        </figure>
    );
};

const useElementSize = () => {
    const ref = useRef(null);
    const [size, setSize] = useState({ width: 0, height: 0 });

    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) return undefined;
        const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
        measure();
        if (!window.ResizeObserver) {
            window.addEventListener("resize", measure);
            return () => window.removeEventListener("resize", measure);
        }
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    return [ref, size];
};

const Grid = ({ tiles, renderTile, children }) => {
    const [ref, size] = useElementSize();
    const fitted = fitTiles(size.width, size.height, tiles.length);

    return (
        <div className="stage-grid" ref={ref}>
            {fitted && tiles.map((tile) => renderTile(tile, { style: fitted }))}
            {children}
        </div>
    );
};

export default function Stage({ tiles, spotlightId, pinnedId, speaking, reactions, onPin, onInvite, onStopPresenting }) {
    const spotlight = tiles.find((tile) => tile.id === spotlightId);
    const others = spotlight ? tiles.filter((tile) => tile !== spotlight) : [];
    const alone = tiles.length === 1;

    const renderTile = (tile, extra = {}) => (
        <Tile
            key={tile.id}
            tile={tile}
            speaking={speaking.has(tile.id)}
            pinned={pinnedId === tile.id}
            onPin={alone ? null : onPin}
            reactions={reactions.filter((r) => r.id === tile.id)}
            onStopPresenting={onStopPresenting}
            {...extra}
        />
    );

    return (
        <div className="stage">
            {spotlight ? (
                <div className="stage-spotlight">
                    <div className="stage-focus">{renderTile(spotlight)}</div>
                    {others.length > 0 && (
                        <div className="stage-strip">{others.map((tile) => renderTile(tile, { compact: true }))}</div>
                    )}
                </div>
            ) : (
                <Grid tiles={tiles} renderTile={renderTile}>
                    {alone && (
                        <div className="stage-invite">
                            <span>You're the only one here</span>
                            <Button size="sm" icon={<PersonAddIcon fontSize="small" />} onClick={onInvite}>
                                Invite
                            </Button>
                        </div>
                    )}
                </Grid>
            )}
        </div>
    );
}
