/**
 * One WebRTC connection to one other participant.
 *
 * The newcomer makes the offer with a fixed audio and video transceiver.
 * Camera, mute and screen changes use replaceTrack, so the connection never
 * needs renegotiating (except to restart ICE after a network failure).
 */
export default class Peer {
    constructor({ iceServers, initiator, tracks, sendSignal, onStream, onState }) {
        this.initiator = initiator;
        this.tracks = tracks;
        this.sendSignal = sendSignal;
        this.onStream = onStream;
        this.closed = false;
        this.pendingCandidates = [];
        this.senders = {};
        this.chain = Promise.resolve();

        this.pc = new RTCPeerConnection({ iceServers, bundlePolicy: "max-bundle" });

        this.pc.onicecandidate = ({ candidate }) => {
            if (candidate) this.sendSignal({ candidate: candidate.toJSON() });
        };

        this.pc.ontrack = () => {
            const remote = this.pc.getReceivers().map((receiver) => receiver.track).filter(Boolean);
            this.onStream(new MediaStream(remote));
        };

        this.pc.onconnectionstatechange = () => {
            if (this.closed) return;
            onState(this.pc.connectionState);
            if (this.pc.connectionState === "failed") this.restart();
        };

        if (initiator) {
            for (const kind of ["audio", "video"]) {
                this.senders[kind] = this.pc.addTransceiver(kind, { direction: "sendrecv" }).sender;
            }
            this.run(async () => {
                await this.applyTracks();
                await this.offer();
            });
        }
    }

    /** Process negotiation steps strictly one at a time. */
    run(task) {
        this.chain = this.chain
            .then(() => (this.closed ? undefined : task()))
            .catch((error) => {
                if (!this.closed) console.warn("WebRTC negotiation:", error);
            });
        return this.chain;
    }

    async offer(options) {
        await this.pc.setLocalDescription(await this.pc.createOffer(options));
        this.sendSignal({ description: this.pc.localDescription.toJSON() });
    }

    restart() {
        if (this.initiator) {
            this.run(() => (this.pc.signalingState === "stable" ? this.offer({ iceRestart: true }) : undefined));
        } else {
            this.sendSignal({ restart: true });
        }
    }

    handleSignal({ description, candidate, restart }) {
        return this.run(async () => {
            if (restart) {
                if (this.initiator && this.pc.signalingState === "stable") await this.offer({ iceRestart: true });
                return;
            }

            if (description) {
                await this.pc.setRemoteDescription(description);

                if (description.type === "offer") {
                    for (const transceiver of this.pc.getTransceivers()) {
                        transceiver.direction = "sendrecv";
                        this.senders[transceiver.receiver.track.kind] = transceiver.sender;
                    }
                    await this.applyTracks();
                    await this.pc.setLocalDescription(await this.pc.createAnswer());
                    this.sendSignal({ description: this.pc.localDescription.toJSON() });
                }

                for (const queued of this.pendingCandidates.splice(0)) {
                    await this.pc.addIceCandidate(queued).catch(() => {});
                }
                return;
            }

            if (candidate) {
                if (!this.pc.remoteDescription) this.pendingCandidates.push(candidate);
                else await this.pc.addIceCandidate(candidate).catch(() => {});
            }
        });
    }

    async applyTracks() {
        await Promise.all(
            Object.entries(this.senders).map(([kind, sender]) => {
                const track = this.tracks[kind] || null;
                return sender.track === track ? undefined : sender.replaceTrack(track);
            })
        );
    }

    setTracks(tracks) {
        this.tracks = tracks;
        this.run(() => this.applyTracks());
    }

    close() {
        this.closed = true;
        this.pc.onicecandidate = null;
        this.pc.ontrack = null;
        this.pc.onconnectionstatechange = null;
        this.pc.close();
    }
}
